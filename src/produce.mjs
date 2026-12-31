// Makes the finished video of a run: voice, edit, music, render, loudness.
//   node src/produce.mjs --run runs/2026-12-01 [--free]
// Reads plan.json (from pick + shoot) and script.json (written by the daily run), writes
// final.mp4, props.json and produce.json into the run folder.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { args, log, readJson, writeJson, ROOT } from './util.mjs';
import { speak, compose, subscription, ledger, MUSIC_CREDITS_PER_SECOND } from './eleven.mjs';
import { beatTimes, buildTimeline, joinBeats, wordsFrom } from './edit.mjs';
import { levelsOfFile, pauseNear } from './voice.mjs';
import { FORMATS } from './formats.mjs';
import { budgetState } from './budget.mjs';
import { loadPlaybook } from './playbook.mjs';
import { checkOpening } from './opening.mjs';

const CONFIG = readJson(path.join(ROOT, 'config.json'));
// The optimizer may switch the voice to another of config.json → voiceCandidates (playbook.json → voice).
const PB_VOICE = loadPlaybook().voice;
if (PB_VOICE?.id) CONFIG.voice = { ...CONFIG.voice, ...CONFIG.voiceCandidates.find((v) => v.id === PB_VOICE.id), ...PB_VOICE };

/** Loudness-normalises an audio stream (two passes, so it is exact). With dst null it only measures. */
export function normalise(src, dst, target, tp = -1.5, extra = []) {
  const run = (filter, out) => {
    try { return execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-y', '-i', src, '-vn', '-af', filter, ...out], { stdio: ['ignore', 'pipe', 'pipe'] }).toString() + ''; }
    catch (e) { return String(e.stderr ?? e); }
  };
  const r = ffmpegStderr(['-hide_banner', '-nostats', '-i', src, '-vn', '-af', `loudnorm=I=${target}:TP=${tp}:LRA=11:print_format=json`, '-f', 'null', '-']);
  const j = JSON.parse(r.slice(r.lastIndexOf('{'), r.lastIndexOf('}') + 1));
  if (dst) run(`loudnorm=I=${target}:TP=${tp}:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`, [...extra, dst]);
  return j;
}

/** Runs ffmpeg and returns what it printed on stderr (where loudnorm and ebur128 report). */
export function ffmpegStderr(argv) {
  const r = spawnSync('ffmpeg', argv, { encoding: 'utf8', maxBuffer: 64 << 20 });
  return r.stderr ?? '';
}

let bundled = null;
export async function render(runDir, props, out) {
  const { bundle } = await import('@remotion/bundler');
  const { renderMedia, selectComposition } = await import('@remotion/renderer');
  bundled ??= await bundle({ entryPoint: path.join(ROOT, 'remotion', 'index.ts'), publicDir: runDir, onProgress: () => {} });
  const browserExecutable = ['/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'].find((p) => fs.existsSync(p)) ?? null;
  const composition = await selectComposition({ serveUrl: bundled, id: 'Clip', inputProps: props, browserExecutable });
  let lastPct = -10;
  await renderMedia({
    composition, serveUrl: bundled, codec: 'h264', outputLocation: out, inputProps: props, browserExecutable,
    videoBitrate: CONFIG.video.bitrate, audioBitrate: CONFIG.video.audioBitrate, x264Preset: 'medium', pixelFormat: 'yuv420p',
    concurrency: Math.min(4, Math.max(1, (await import('node:os')).cpus().length)), chromiumOptions: { gl: 'swiftshader' },
    // Decoded frames of the footage are cached; unbounded, that cache can take several GB.
    offthreadVideoCacheSizeInBytes: 1024 * 1024 * 1024, offthreadVideoThreads: 2,
    onProgress: ({ progress }) => { const pct = Math.floor(progress * 100); if (pct >= lastPct + 10) { lastPct = pct; log(`  render ${pct}%`); } },
  });
}

export async function produce(runDir, { free = false } = {}) {
  const plan = readJson(path.join(runDir, 'plan.json'));
  const script = readJson(path.join(runDir, 'script.json'));
  if (!script) throw new Error('script.json missing: write it first (see DAILY.md)');
  const F = FORMATS[plan.format];
  const problems = [];
  const { text, spans } = joinBeats(script.beats);

  // Footage.
  const clips = plan.clips.filter((c) => c.ok).map((c) => {
    const info = readJson(path.join(runDir, c.src.replace(/\.mp4$/, '.json')));
    const g = (plan.games ?? []).find((x) => x.slug === c.game) ?? {};
    return { src: c.src, scene: c.scene, seconds: info.seconds, moments: info.moments, motion: info.motion, game: c.game, title: g.title ?? c.game, fit: c.fit ?? g.fit ?? 'cover', focusX: c.focusX ?? 0.5, captionBox: !!g.video?.captionBox };
  });
  if (!clips.length) throw new Error('no usable footage');
  // The script may put the clips in a better order (best first).
  if (script.clipOrder) clips.sort((a, b) => (script.clipOrder.indexOf(a.src) + 1 || 99) - (script.clipOrder.indexOf(b.src) + 1 || 99));
  // Before anything is paid for: a video that opens on a near-still second is not made.
  const opening = checkOpening(script, clips, plan.format);

  // Paid voice and music only while the month's budget allows it.
  const estimate = Math.ceil(text.length * 0.45) + Math.ceil(25 * MUSIC_CREDITS_PER_SECOND) + 20;
  const budget = await budgetState(estimate).catch((e) => ({ paid: false, why: 'could not read the ElevenLabs account: ' + e.message }));
  const paid = !free && budget.paid;
  if (!paid) problems.push(`free fallback: ${free ? 'asked for' : budget.why}`);
  log(paid ? `paid APIs ok (${budget.why})` : `using free fallback (${problems.at(-1)})`);

  // Voice.
  let voice = null;
  if (paid) {
    const v = await speak(text, CONFIG.voice.id, CONFIG.voice.model, CONFIG.voice.settings);
    const dst = path.join(runDir, 'vo.mp3');
    normalise(v.file, dst, -16, -1.5, ['-ar', '44100', '-b:a', '192k']);
    voice = { src: 'vo.mp3', alignment: v.alignment, duration: v.duration };
    // Where the call to action is cut off the rest: in the pause that is heard, not at the time the alignment gives.
    const [prev, next] = beatTimes(wordsFrom(v.alignment), spans).slice(-2);
    if (prev && next) { voice.split = pauseNear(levelsOfFile(dst), prev.end, next.start); log(`pause before the call to action ${voice.split.start}-${voice.split.end}s (timings: ${prev.end.toFixed(2)}-${next.start.toFixed(2)}s)`); }
    log(`voice ${v.duration.toFixed(1)}s, ${v.credits} credits`);
  }

  const game = plan.format === 'montage' ? null : plan.games[0];
  const props = buildTimeline({ format: plan.format, clips, script, voice, game, seed: plan.seed, fps: CONFIG.video.fps, timescale: plan.timescale, cta: plan.cta });
  props._opening = { ...opening, hook_at: props.hook?.pos ?? 'low' };
  log(`timeline ${props.duration.toFixed(2)}s, ${props.segs.length} shots, call to action at ${props.end.start.toFixed(2)}s`);

  // Music: exactly as long as the video.
  const ms = Math.round(props.duration * 1000);
  let musicFile;
  if (paid && script.music_prompt) {
    try {
      const m = await compose(script.music_prompt, ms);
      musicFile = m.file;
      log(`music ${ms} ms, ~${m.credits} credits`);
    } catch (e) { problems.push('music failed, used the library: ' + e.message.slice(0, 200)); }
  }
  if (!musicFile) {
    // Free fallback: a track from the library, cut to length with a fade.
    const lib = path.join(ROOT, 'assets', 'music');
    const tracks = fs.existsSync(lib) ? fs.readdirSync(lib).filter((f) => f.endsWith('.mp3')).sort() : [];
    const want = (script.music_mood ?? '').toLowerCase();
    const pick = tracks.find((t) => want && t.includes(want)) ?? tracks[(plan.seed ?? 0) % Math.max(1, tracks.length)];
    if (pick) musicFile = path.join(lib, pick); else problems.push('no music');
  }
  if (musicFile) {
    normalise(musicFile, path.join(runDir, 'music.mp3'), -16, -1.5, ['-ar', '44100', '-b:a', '256k', '-t', String(props.duration + 0.2)]);
    props.audio.music = 'music.mp3';
  }
  // Sound effects are part of the repository.
  fs.mkdirSync(path.join(runDir, 'sfx'), { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'assets', 'sfx'))) fs.copyFileSync(path.join(ROOT, 'assets', 'sfx', f), path.join(runDir, 'sfx', f));

  writeJson(path.join(runDir, 'props.json'), props);
  const raw = path.join(runDir, 'render.mp4');
  log('rendering');
  const t0 = Date.now();
  await render(runDir, props, raw);
  log(`rendered in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

  // Final loudness for Shorts / Reels: -14 LUFS, peaks under -1.5 dBTP. The picture is copied.
  const final = path.join(runDir, 'final.mp4');
  const pre = normalise(raw, null, CONFIG.video.lufs);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-c:v', 'copy', '-af',
    `loudnorm=I=${CONFIG.video.lufs}:TP=-1.5:LRA=11:measured_I=${pre.input_i}:measured_TP=${pre.input_tp}:measured_LRA=${pre.input_lra}:measured_thresh=${pre.input_thresh}:offset=${pre.target_offset}:linear=true`,
    '-ar', '48000', '-c:a', 'aac', '-b:a', CONFIG.video.audioBitrate, '-movflags', '+faststart', final]);

  const credits = ledger.credits;
  const report = {
    format: plan.format, game: plan.games?.map((g) => g.slug).join(', '), paid, credits, usd: +(credits * (CONFIG.budget.planUsd / CONFIG.budget.planCredits)).toFixed(4), ledger: ledger.items,
    duration: props.duration, shots: props.segs.length, voice: paid ? CONFIG.voice.name : null, voiceover: text,
    music_prompt: paid ? script.music_prompt : null, music: musicFile ? path.basename(musicFile) : null, problems, budget,
  };
  writeJson(path.join(runDir, 'produce.json'), report);
  log(`done: ${path.relative(ROOT, final)} (${props.duration.toFixed(1)}s, ${credits} credits)`);
  return report;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'produce.mjs') {
  const a = args();
  produce(path.resolve(a.run), { free: !!a.free }).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
