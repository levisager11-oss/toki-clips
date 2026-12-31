// Checks a finished video: format, length, black or frozen picture, loudness, voice clearly
// above the music, what is actually said, and frame sheets (with the safe zones drawn in)
// that the daily run looks at with its own eyes.
//   node src/qa.mjs --run runs/2026-12-01
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { args, log, readJson, writeJson } from './util.mjs';
import { transcribe } from './eleven.mjs';
import { before, textChecks, flashes } from './showpiece.mjs';
import { motion } from './shoot.mjs';
import { CALM, liveliness } from './opening.mjs';
import { levelsOfFile, quietAt } from './voice.mjs';

const ff = (argv) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...argv], { encoding: 'utf8', maxBuffer: 64 << 20 }).stderr ?? '';
const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());

/** Loudness (LUFS) of an audio file, or of a part of it. */
function loudness(file, from = 0, to = null, filter = '') {
  const out = ff(['-ss', String(from), ...(to ? ['-to', String(to)] : []), '-i', file, '-vn', '-af', `${filter ? filter + ',' : ''}ebur128=peak=true`, '-f', 'null', '-']);
  const I = out.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.match(/-?[\d.]+/)?.[0];
  const tp = out.match(/Peak:\s+(-?[\d.]+) dBFS/g)?.pop()?.match(/-?[\d.]+/)?.[0];
  return { lufs: I != null ? +I : null, truePeak: tp != null ? +tp : null };
}

/** Short-term loudness of `file` in the windows where `mask` says the voice speaks. */
function levelOver(file, spans, gainDb = 0) {
  // Mean power over the spans, in dB.
  let sum = 0, n = 0;
  for (const [a, b] of spans) {
    if (b - a < 0.25) continue;
    const out = ff(['-ss', String(a), '-to', String(b), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
    const m = out.match(/mean_volume: (-?[\d.]+) dB/);
    if (m) { sum += Math.pow(10, (+m[1] + gainDb) / 10) * (b - a); n += b - a; }
  }
  return n ? +(10 * Math.log10(sum / n)).toFixed(1) : null;
}

function sheet(file, times, out, overlay) {
  // One frame per time, side by side, with the time and the safe zones drawn on.
  const parts = times.map((t, i) => `[0:v]trim=start=${t.toFixed(3)}:duration=0.05,setpts=PTS-STARTPTS,select=eq(n\\,0)${overlay ? ',' + overlay : ''},scale=270:-2,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='${t.toFixed(1)}s':x=6:y=6:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.7[f${i}]`);
  const cols = Math.min(6, times.length), rows = Math.ceil(times.length / cols);
  const pads = rows * cols - times.length;
  const ins = times.map((_, i) => `[f${i}]`).join('');
  const filler = pads ? `;color=black:s=270x480:d=0.05[pad];[pad]split=${pads}${Array.from({ length: pads }, (_, k) => `[p${k}]`).join('')}` : '';
  const all = ins + Array.from({ length: pads }, (_, k) => `[p${k}]`).join('');
  const graph = `${parts.join(';')}${filler};${all}xstack=inputs=${times.length + pads}:layout=${layout(cols, rows)}:fill=black[o]`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-filter_complex', graph, '-map', '[o]', '-frames:v', '1', out]);
  return out;
}
function layout(cols, rows) {
  const l = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) l.push(`${c ? Array.from({ length: c }, () => 'w0').join('+') : '0'}_${r ? Array.from({ length: r }, () => 'h0').join('+') : '0'}`);
  return l.join('|');
}

// Where the YouTube Shorts and Instagram Reels interface covers the picture (1080x1920):
// top bar, the action buttons on the right, title / account / caption at the bottom.
export const UNSAFE = [
  { name: 'top', x: 0, y: 0, w: 1080, h: 180 },
  { name: 'right buttons', x: 920, y: 760, w: 160, h: 1160 },
  { name: 'bottom', x: 0, y: 1500, w: 1080, h: 420 },
];
const SAFE_OVERLAY = UNSAFE.map((z) => `drawbox=x=${z.x}:y=${z.y}:w=${z.w}:h=${z.h}:color=red@0.28:t=fill`).join(',');

/** Showpieces (SHOWPIECE.md) are drawn freely: they are checked for what a viewer must be able to see. */
async function qaShowpiece(runDir) {
  const file = path.join(runDir, 'final.mp4'), script = readJson(path.join(runDir, 'script.json'), {}), checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); };
  const p = probe(file), v = p.streams.find((s) => s.codec_type === 'video'), a = p.streams.find((s) => s.codec_type === 'audio'), dur = +p.format.duration;
  check('format 1080x1920 H.264, 60 fps, AAC', v?.width === 1080 && v.height === 1920 && v.codec_name === 'h264' && v.r_frame_rate === '60/1' && a?.codec_name === 'aac', `${v?.width}x${v?.height} ${v?.codec_name} ${v?.r_frame_rate}`);
  check('length 15-25 s', dur >= 14.9 && dur <= 25.2, `${dur.toFixed(2)} s`);
  const bad = before(runDir);
  check('a new idea, all texts written', !bad.length, bad.join('; ') || `"${script.idea.name}"`);
  for (const [n, ok, d] of textChecks(readJson(path.join(runDir, 'texts.json'), {}), script.lines, dur)) check(n, ok, d);
  const fl = flashes(file);
  check('no strobing (3 flashes a second at most)', fl.worst <= 3, `${fl.reversals} strong changes of brightness, at most ${fl.worst} flashes in a second`);
  const blacks = [...ff(['-i', file, '-vf', 'blackdetect=d=0.3:pix_th=0.06', '-an', '-f', 'null', '-']).matchAll(/black_start:([\d.]+)/g)].map((m) => +m[1]);
  check('no black stretches', !blacks.length, blacks.join(', ') || 'none');
  const frozen = [...ff(['-i', file, '-vf', 'freezedetect=n=0.0005:d=1.0', '-an', '-f', 'null', '-']).matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]).filter((t) => t < dur - 2.6);
  check('something always moves (the last 2.6 s may rest)', !frozen.length, frozen.length ? `still from ${frozen.join(', ')} s` : 'yes');
  const L = loudness(file);
  check('loudness about -14 LUFS, no clipping', L.lufs != null && Math.abs(L.lufs + 14) <= 1.5 && L.truePeak <= -0.5, `${L.lufs} LUFS, true peak ${L.truePeak} dBFS`);
  fs.mkdirSync(path.join(runDir, 'qa'), { recursive: true });
  const times = Array.from({ length: 24 }, (_, i) => (i * (dur - 0.1)) / 23);
  const sheets = [sheet(file, times, path.join(runDir, 'qa', 'frames.jpg')), sheet(file, times.filter((_, i) => i % 4 === 3), path.join(runDir, 'qa', 'safe-zones.jpg'), SAFE_OVERLAY)];
  const ok = checks.every((c) => c.ok);
  writeJson(path.join(runDir, 'qa.json'), { ok, checks, heard: null, sheets: sheets.map((s) => path.relative(runDir, s)) });
  for (const c of checks) log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail ?? ''}`);
  log(ok ? 'all checks passed' : `${checks.filter((c) => !c.ok).length} checks failed`);
  return { ok, checks };
}

export async function qa(runDir, { stt = true } = {}) {
  if (readJson(path.join(runDir, 'plan.json'), {}).format === 'showpiece') return qaShowpiece(runDir);
  const file = path.join(runDir, 'final.mp4');
  const props = readJson(path.join(runDir, 'props.json'));
  const produced = readJson(path.join(runDir, 'produce.json'), {});
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); };
  // Advice: worth a retry, but it never keeps a finished video off YouTube (qa.ok false does).
  const advise = (name, ok, detail) => { checks.push({ name, ok: !!ok, advice: true, detail }); };

  const p = probe(file);
  const v = p.streams.find((s) => s.codec_type === 'video'), a = p.streams.find((s) => s.codec_type === 'audio');
  const dur = +p.format.duration;
  const fps = v ? eval(v.avg_frame_rate) : 0;
  check('format 1080x1920 H.264', v && v.width === 1080 && v.height === 1920 && v.codec_name === 'h264', v && `${v.width}x${v.height} ${v.codec_name} ${v.pix_fmt}`);
  check('frame rate 60 (or 30)', Math.abs(fps - 60) < 0.5 || Math.abs(fps - 30) < 0.5, `${fps.toFixed(2)} fps`);
  check('length 15-25 s', dur >= 14.9 && dur <= 25.2, `${dur.toFixed(2)} s`);
  check('AAC audio', a && a.codec_name === 'aac', a && `${a.codec_name} ${a.sample_rate} Hz ${Math.round(a.bit_rate / 1000)} kbps`);
  check('video bitrate >= 8 Mbps', +p.format.bit_rate > 8e6, `${(p.format.bit_rate / 1e6).toFixed(1)} Mbps total`);

  // Black or frozen picture during the gameplay.
  const bd = ff(['-i', file, '-vf', 'blackdetect=d=0.3:pix_th=0.06', '-an', '-f', 'null', '-']);
  const blacks = [...bd.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  check('no black stretches', !blacks.length, blacks.length ? JSON.stringify(blacks) : 'none');
  // To the last frame: the gameplay keeps running under the call to action.
  const fz = ff(['-i', file, '-vf', 'freezedetect=n=0.002:d=1.2', '-an', '-f', 'null', '-']);
  const frozen = [...fz.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
  check('no frozen gameplay (>1.2 s)', !frozen.length, frozen.length ? `frozen at ${frozen.join(', ')} s` : 'none');

  // Loudness and voice over music.
  const L = loudness(file);
  check('loudness about -14 LUFS', L.lufs != null && Math.abs(L.lufs + 14) <= 1.5, `${L.lufs} LUFS, true peak ${L.truePeak} dBFS`);
  check('no clipping', L.truePeak != null && L.truePeak <= -0.5, `${L.truePeak} dBFS`);
  const musicFile = path.join(runDir, 'music.mp3'), voFile = path.join(runDir, 'vo.mp3');
  if (props.audio.voPieces?.length && fs.existsSync(voFile) && fs.existsSync(musicFile)) {
    // The two stems as they sit in the mix: voice at full level, music at its ducked level under it.
    const spans = props._words.map((w) => [w.start, w.end]).reduce((acc, s) => { const l = acc.at(-1); if (l && s[0] - l[1] < 0.3) l[1] = s[1]; else acc.push([...s]); return acc; }, []);
    const toVo = (t) => { for (const pc of props.audio.voPieces) if (t >= pc.at && t < pc.at + (pc.to - pc.from)) return t - pc.at + pc.from; return null; };
    const voSpans = spans.map(([s, e]) => [toVo(s), toVo(e)]).filter(([s, e]) => s != null && e != null);
    const voDb = levelOver(voFile, voSpans);
    const musicDb = levelOver(musicFile, spans, 20 * Math.log10(props.audio.duckVol));
    const gap = voDb != null && musicDb != null ? +(voDb - musicDb).toFixed(1) : null;
    check('voice at least 10 dB above the music', gap != null && gap >= 10, `voice ${voDb} dB, ducked music ${musicDb} dB, gap ${gap} dB`);
    // The voice is cut in two before the call to action: both sides of the cut have to be quiet, or a word is torn apart.
    const pcs = props.audio.voPieces, lv = levelsOfFile(voFile);
    if (pcs.length > 1) { const b = quietAt(lv, pcs[0].to, 'before'), f = quietAt(lv, pcs[1].from, 'after'); advise('the voice is cut in a pause', b >= 18 && f >= 18, `${b} dB and ${f} dB below the voice at the cut (18 or more)`); }
    // The music between lines should not be silent either.
    const musicAlone = levelOver(musicFile, [[0, props.duration]], 20 * Math.log10(props.audio.musicVol));
    check('music audible', musicAlone == null || musicAlone > -40, `${musicAlone} dB without voice`);
  } else check('voice at least 10 dB above the music', !props.audio.voPieces?.length, 'no voice in this video');

  // What is said, compared with the script.
  let heard = null;
  if (stt && props.audio.voPieces?.length) {
    const wav = path.join(runDir, 'qa-audio.mp3');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-b:a', '96k', wav]);
    try {
      heard = await transcribe(wav);
      const norm = (s) => s.toLowerCase().replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
      const want = norm(produced.voiceover ?? ''), got = new Set(norm(heard));
      const hit = want.filter((w) => got.has(w)).length / Math.max(1, want.length);
      check('voiceover heard as written (>= 80% of words)', hit >= 0.8, `${Math.round(hit * 100)}%: "${heard.slice(0, 300)}"`);
    } catch (e) { check('voiceover heard as written (>= 80% of words)', false, 'could not transcribe: ' + e.message.slice(0, 200)); }
  }

  // Captions and other text inside the safe zones (from the layout in Clip.tsx).
  const textBoxes = [{ name: 'call to action panel', x: 60, y: 1075, w: 840, h: 360 }, { name: 'captions', x: 90, y: 1250, w: 820, h: 170 }, { name: 'hook', x: 70, y: 1090, w: 840, h: 330 }, { name: 'hook, high', x: 70, y: 300, w: 840, h: 330 }, { name: 'watermark', x: 44, y: 196, w: 360, h: 80 }, { name: 'reason cards, question, game name', x: 44, y: 300, w: 876, h: 330 }];
  const hits = textBoxes.filter((b) => UNSAFE.some((z) => b.x < z.x + z.w && b.x + b.w > z.x && b.y < z.y + z.h && b.y + b.h > z.y));
  check('text boxes inside the safe zones', !hits.length, hits.length ? hits.map((h) => h.name).join(', ') : 'captions 1250-1420 px, hook 1090-1420 px, panel 1075-1435 px, cards 300-630 px, watermark top left at 196 px');
  check('hook in the first 2 s', props.hook ? props.hook.start < 0.2 && props.hook.end <= 2.7 : props.caps[0]?.start < 1.5, props.hook ? `"${props.hook.text}" 0-${props.hook.end}s` : 'no hook text');
  if (props.hook) {
    const h = props.hook.text.split('\n').map((l) => l.trim()).filter(Boolean).join(' ');
    check('hook short (26 letters or fewer)', h.length <= 26, `"${h}" (${h.length})`);
  }
  // The first second on the finished picture, and whether it was a choice (src/opening.mjs).
  const lively = liveliness(motion(file), 0), op = props._opening;
  advise('the first second is alive', lively >= CALM || op?.ok, `moves ${lively} (near-still under ${CALM})${op?.at != null ? `, footage from ${op.at} s: ${op.motion}, the lively parts: ${op.best}` : ''}`);
  advise('three openings compared', readJson(path.join(runDir, 'openings.json'), []).length >= 3, 'node src/opening.mjs, then look/openings.jpg');
  check('first shot starts sharp (no transition)', !props.segs[0]?.trans || props.segs[0].trans === 'cut', `first shot: ${props.segs[0]?.trans ?? 'cut'} from ${props.segs[0]?.from}s`);
  // A transition may never show the background: only these keep the picture on its edges.
  const odd = props.segs.filter((s) => s.trans && !['cut', 'zoom', 'flash'].includes(s.trans));
  check('transitions keep the picture full-frame', !odd.length, odd.length ? odd.map((s) => `${s.trans} at ${s.start}s`).join(', ') : `${props.segs.filter((s) => s.trans && s.trans !== 'cut').length} accents, the rest sharp cuts`);
  // The script says where each line's picture is; a line left to chance may show something else.
  const takes = props._takes ?? [];
  const guessed = takes.filter((t) => !t.placed && t.beat > 0 && takes.find((x) => x.beat < t.beat && x.src === t.src) == null);
  check('every beat names its footage ("at")', !guessed.length || /fast-forward/.test(produced.format ?? ''), guessed.length ? `beats ${guessed.map((t) => t.beat + 1).join(', ')} have no "at": their picture was chosen by motion, not by what is said` : `${takes.filter((t) => t.placed).length} of ${takes.length} takes placed by the script`);
  check('question for the comments on screen', !!props.ask && props.ask.text.length <= 40, props.ask ? `"${props.ask.text}" from ${props.ask.start}s` : 'script.json has no "question"');
  check('call to action 2.4 s or longer', props.duration - props.end.start >= 2.4, `panel over gameplay ${props.end.start.toFixed(2)}-${props.duration.toFixed(2)} s`);
  if (props.end.qr) {
    // Scan the QR code off the last frame, as a phone pointed at the screen would.
    const at = Math.max(props.end.start + 1, dur - 0.3);
    const rgba = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64 << 20 });
    const { default: jsQR } = await import('jsqr');
    const code = jsQR(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), 1080, 1920);
    check('QR code scans to the game', code?.data === props.end.qr.url, code ? `"${code.data}" at ${at.toFixed(2)} s` : `no QR found at ${at.toFixed(2)} s`);
  }
  check('shots 4 or more', props.segs.length >= 4 || props.segs.length >= 1 && /fast-forward/.test(produced.format ?? ''), `${props.segs.length} shots`);

  // Frame sheets to look at.
  fs.mkdirSync(path.join(runDir, 'qa'), { recursive: true });
  // The first frame, the hook, a frame a moment into every shot and every spoken line (so each
  // caption can be held against its picture), the call to action and the last frame.
  const times = [0, 1.0, ...(props.hook ? [props.hook.end + 0.3] : []), ...props.segs.slice(1).map((s) => s.start + Math.min(0.5, s.dur / 2)), ...(props._beats ?? []).slice(1, -1).map((b) => b.start + 0.45), props.end.start + 0.9, props.duration - 0.1]
    .sort((a, b) => a - b).filter((t, i, all) => t < dur - 0.05 && all.findIndex((x) => Math.abs(x - t) < 0.4) === i).slice(0, 18);
  const sheets = [sheet(file, times, path.join(runDir, 'qa', 'frames.jpg')), sheet(file, times.filter((_, i) => i % 2 === 0).slice(0, 6), path.join(runDir, 'qa', 'safe-zones.jpg'), SAFE_OVERLAY)];
  // Audio picture: the waveform of the mix.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-filter_complex', 'showwavespic=s=1200x200:split_channels=0:colors=white', '-frames:v', '1', path.join(runDir, 'qa', 'wave.png')]);

  const ok = checks.every((c) => c.ok || c.advice);
  const report = { ok, checks, heard, sheets: sheets.map((s) => path.relative(runDir, s)), wave: 'qa/wave.png' };
  writeJson(path.join(runDir, 'qa.json'), report);
  for (const c of checks) log(`${c.ok ? 'ok  ' : c.advice ? 'WEAK' : 'FAIL'} ${c.name}: ${c.detail ?? ''}`);
  log(ok ? 'all checks passed' : `${checks.filter((c) => !c.ok && !c.advice).length} checks failed`);
  return report;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'qa.mjs') {
  const a = args();
  qa(path.resolve(a.run), { stt: !a['no-stt'] }).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
