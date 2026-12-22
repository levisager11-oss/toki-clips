// The opening second. "Stayed to watch" is what goes with reach, and it is decided there, so every
// video compares three openings before anything is paid for.
//   node src/opening.mjs --run runs/<date>     look/openings.jpg (three openings as a viewer sees them,
//                                              with the hook drawn where it will sit) and openings.json
//
// The openings come from script.json -> "openings": [{ "scene" or "game", "at" }, ...]; missing ones are
// filled with the liveliest seconds of the footage. The run looks at the picture, chooses one, and writes
// it where the edit reads it: the first beat's "scene" / "at", or "opening" for a fast-forward.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { args, log, readJson, writeJson, ROOT } from './util.mjs';
import { FORMATS } from './formats.mjs';

/** Below this mean picture change (src/shoot.mjs -> motion) the first second looks like a still. */
export const CALM = 6;
/** Where the hook can sit (remotion/Clip.tsx): low over the captions, or high where the question comes later. */
export const HOOK_BOX = { low: { x: 70, y: 1090, w: 840, h: 330 }, high: { x: 70, y: 300, w: 840, h: 330 } };

/** Mean picture change of the second that starts at `at`. */
export function liveliness(motion = [], at = 0, seconds = 1) {
  const from = Math.max(1, Math.round(at * 10) + 1), xs = motion.slice(from, from + Math.round(seconds * 10));
  return xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : 0;
}

const starts = (clip) => { const out = []; for (let t = 0.4; t <= clip.seconds - 1.2; t += 0.2) out.push(+t.toFixed(1)); return out; };

/** The liveliest seconds, big moments first, at least 3 s apart in one clip and at most two from each. */
export function suggest(clips, n = 3) {
  const all = clips.flatMap((clip) => starts(clip).map((at) => ({ clip, at, motion: liveliness(clip.motion, at), score: liveliness(clip.motion, at) + ((clip.moments ?? []).some((m) => m.t >= at && m.t <= at + 0.9) ? 6 : 0) }))).sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of all) {
    const same = out.filter((o) => o.clip === c.clip);
    if (same.length >= 2 && clips.length > 1) continue;
    if (same.some((o) => Math.abs(o.at - c.at) < 3)) continue;
    out.push(c);
    if (out.length === n) break;
  }
  return out;
}

/** Is this opening alive enough? A calm one only passes when the footage has nothing clearly livelier. */
export function judge(clip, at, clips) {
  const motion = liveliness(clip.motion, at);
  const seconds = clips.flatMap((c) => starts(c).map((t) => liveliness(c.motion, t))).sort((a, b) => a - b);
  const best = seconds[Math.floor(0.9 * (seconds.length - 1))] ?? 0; // the 90th percentile: one hard cut in the footage does not count
  return { motion, best, ok: motion >= CALM || motion * 1.5 >= best };
}

const clipFor = (o, clips) => (o?.game != null ? clips.find((c) => c.game === o.game && (o.scene == null || c.scene === o.scene)) : o?.scene != null ? clips.find((c) => c.scene === o.scene) : null) ?? clips[0];

/** The opening the script chose: { clip, at } (at is null when the edit chooses it by motion). */
export function chosen(script, clips, format) {
  if (FORMATS[format]?.continuous) {
    const o = script.opening;
    return typeof o?.at === 'number' ? { clip: clipFor(script.beats?.[0], clips), at: o.at } : { clip: clipFor(script.beats?.[0], clips), at: 0.2 };
  }
  const b = script.beats?.[0] ?? {};
  return { clip: clipFor(b, clips), at: typeof b.at === 'number' ? b.at : null };
}

/** Throws when the video would open on a near-still second although the footage has better ones. */
export function checkOpening(script, clips, format) {
  const { clip, at } = chosen(script, clips, format);
  if (at == null) return { scene: clip.scene, at: null, motion: null, best: null, ok: true };
  const j = judge(clip, at, clips);
  if (!j.ok && !script.opening_ok) {
    const better = suggest(clips).map((s) => `${s.clip.game} scene ${s.clip.scene} at ${s.at} s (${s.motion})`).join(', ');
    throw new Error(`the opening is nearly still: ${clip.game} scene ${clip.scene} at ${at} s moves ${j.motion}, the lively parts of the footage ${j.best}. Livelier: ${better}. Choose one of them (node src/opening.mjs shows them), or, if this one is clearly stronger to look at, write why in script.json -> "opening_ok"`);
  }
  return { scene: clip.scene, at, motion: j.motion, best: j.best, ok: j.ok };
}

// ---------------------------------------------------------------- the picture to choose from

const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const esc = (s) => s.replace(/\\/g, '').replace(/[:%]/g, ' ').replace(/'/g, '’').replace(/,/g, '\\,');

/** The hook as Clip.tsx sets it: two lines of about the same length in a yellow card. */
function hookFilter(text, at) {
  if (!text) return [];
  const words = text.toUpperCase().replace(/\s+/g, ' ').trim().split(' ');
  let lines = [words.join(' ')];
  if (lines[0].length > 14) for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')]; if (Math.max(...l.map((x) => x.length)) < Math.max(...lines.map((x) => x.length))) lines = l; }
  const longest = Math.max(...lines.map((l) => l.length)), size = Math.max(48, Math.min(100, Math.floor(770 / (0.7 * longest))));
  const w = Math.min(840, Math.round(0.7 * size * longest + 68)), h = Math.round(size * 1.08 * lines.length + 44);
  const B = HOOK_BOX[at], other = HOOK_BOX[at === 'low' ? 'high' : 'low'], x = Math.round(B.x + (B.w - w) / 2), y = Math.round(B.y + (B.h - h) / 2);
  return [
    `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=0xffd23f:t=fill`,
    ...lines.map((l, i) => `drawtext=fontfile=${FONT}:text='${esc(l)}':fontsize=${Math.round(size * 0.86)}:fontcolor=0x101317:x=${x}+(${w}-text_w)/2:y=${Math.round(y + 26 + i * size * 1.08)}`),
    `drawbox=x=${Math.round(other.x + (other.w - w) / 2)}:y=${Math.round(other.y + (other.h - h) / 2)}:w=${w}:h=${h}:color=0xffd23f@0.9:t=5`,
  ];
}

const TIMES = [0, 0.3, 0.6, 1];

export function openings(runDir) {
  const plan = readJson(path.join(runDir, 'plan.json')), script = readJson(path.join(runDir, 'script.json'), {});
  const clips = plan.clips.filter((c) => c.ok).map((c) => {
    const info = readJson(path.join(runDir, c.src.replace(/\.mp4$/, '.json'))), g = (plan.games ?? []).find((x) => x.slug === c.game) ?? {};
    return { src: c.src, scene: c.scene, game: c.game, seconds: info.seconds, motion: info.motion, moments: info.moments, fit: c.fit ?? g.fit ?? 'cover', focusX: c.focusX ?? 0.5 };
  });
  if (!clips.length) throw new Error('no usable footage');
  const list = (script.openings ?? []).slice(0, 3).map((o) => { const clip = clipFor(o, clips); return { clip, at: +o.at, motion: liveliness(clip.motion, +o.at), from: 'script' }; });
  for (const s of suggest(clips, 6)) if (list.length < 3 && !list.some((l) => l.clip === s.clip && Math.abs(l.at - s.at) < 1.5)) list.push({ ...s, from: 'liveliest' });
  const place = script.hook_at === 'high' ? 'high' : 'low', tmp = [];
  fs.mkdirSync(path.join(runDir, 'look'), { recursive: true });
  list.forEach((o, i) => TIMES.forEach((dt, k) => {
    const out = path.join(runDir, 'look', `.opening-${i}-${k}.jpg`); tmp.push(out);
    const fit = o.clip.fit === 'blur' ? 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:0x101317' : `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)*${o.clip.focusX}:(ih-1920)/2`;
    const label = `drawtext=fontfile=${FONT}:text='${i + 1}${k ? '' : `  s${o.clip.scene} at ${o.at}s`}':fontsize=64:fontcolor=white:box=1:boxcolor=black@0.75:boxborderw=14:x=24:y=24`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.min(o.clip.seconds - 0.1, o.at + dt)), '-i', path.join(runDir, o.clip.src), '-frames:v', '1', '-vf', [fit, ...hookFilter(script.hook, place), label, 'scale=250:-2'].join(','), out]);
  }));
  const sheet = path.join(runDir, 'look', 'openings.jpg');
  const inputs = tmp.flatMap((f) => ['-i', f]);
  const layout = tmp.map((_, n) => `${n % TIMES.length ? Array(n % TIMES.length).fill('w0').join('+') : 0}_${Math.floor(n / TIMES.length) ? Array(Math.floor(n / TIMES.length)).fill('h0').join('+') : 0}`).join('|');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `xstack=inputs=${tmp.length}:layout=${layout}`, '-frames:v', '1', sheet]);
  for (const f of tmp) fs.rmSync(f, { force: true });
  const report = list.map((o, i) => ({ n: i + 1, game: o.clip.game, scene: o.clip.scene, at: o.at, ...judge(o.clip, o.at, clips), from: o.from }));
  writeJson(path.join(runDir, 'openings.json'), report);
  for (const r of report) log(`${r.n}. ${r.game} scene ${r.scene} at ${r.at} s: moves ${r.motion}${r.ok ? '' : `, nearly still (the lively parts: ${r.best})`}${r.from === 'script' ? '' : ' (suggested by motion)'}`);
  log(`look at ${path.relative(ROOT, sheet)}: each row is one opening at ${TIMES.join(' / ')} s; the filled card is the hook, the outline its other place ("hook_at": "${place === 'low' ? 'high' : 'low'}")`);
  return report;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'opening.mjs') {
  try { openings(path.resolve(args().run)); } catch (e) { console.error(e.message); process.exit(1); }
}
