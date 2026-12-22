// Showpieces: films invented and drawn for one day (SHOWPIECE.md). The daily run writes
// runs/<date>/script.json, film.py and sound.json; this makes the music, the film and the checks.
//   node src/showpiece.mjs music --run runs/x [--music file.mp3]    music.mp3 + grid.json (the beats)
//   node src/showpiece.mjs make  --run runs/x                       final.mp4, props.json, produce.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { args, log, readJson, writeJson, ROOT } from './util.mjs';
import { originality, MADE } from './ideas.mjs';
import { compose, ledger, MUSIC_CREDITS_PER_SECOND } from './eleven.mjs';
import { budgetState } from './budget.mjs';
import { normalise } from './produce.mjs';

const CONFIG = readJson(path.join(ROOT, 'config.json'));
const py = (argv, cwd) => { const r = spawnSync('python3', argv, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 }); if (r.status) throw new Error((r.stderr || r.stdout || 'python failed').split('\n').filter((l) => !/Fontconfig/.test(l)).slice(-12).join('\n')); return r.stdout; };
/** Can this machine draw them? (film/install-kit.sh installs film/requirements.txt, setup.sh starts it) */
export const canFilm = () => spawnSync('python3', ['-c', 'import skia, cv2, numpy, scipy.signal'], { stdio: 'ignore' }).status === 0;

const KIT_STATE = '/tmp/toki-kit.state';
/** 'ready', 'installing' or 'missing' (never started, or it gave up). */
function kitState() {
  if (canFilm()) return 'ready';
  const [what, pid] = (fs.existsSync(KIT_STATE) ? fs.readFileSync(KIT_STATE, 'utf8') : '').trim().split(' ');
  try { if (what === 'installing') { process.kill(+pid, 0); return 'installing'; } } catch { /* that process is gone */ }
  return 'missing';
}
const startKit = () => { spawn('bash', [path.join(ROOT, 'film', 'install-kit.sh')], { detached: true, stdio: 'ignore' }).unref(); spawnSync('sleep', ['2']); };

/**
 * Waits for the drawing kit: about 100 MB, which can take many minutes on a slow line. An install that
 * stopped is started again once. True when the kit is there.
 */
export function waitForKit(seconds = 540, { state = kitState, start = startKit, sleep = (s) => spawnSync('sleep', [String(s)]), say = log } = {}) {
  let restarted = false, told = false;
  for (let waited = 0; ; waited += 5) {
    const now = state();
    if (now === 'ready') return true;
    if (now === 'missing') { if (restarted) return false; restarted = true; start(); }
    if (waited >= seconds) return false;
    if (!told) { told = true; say(`waiting for the drawing kit (up to ${Math.round(seconds / 60)} min)`); }
    sleep(5);
  }
}
const MUSIC_SECONDS = 24; // longer than the film, so it can be cut to the story (sound.json -> music)

export async function music(runDir, file = null) {
  const script = readJson(path.join(runDir, 'script.json'), {});
  const problems = []; let src = file, prompt = null;
  if (!src) {
    const budget = await budgetState(Math.ceil(MUSIC_SECONDS * MUSIC_CREDITS_PER_SECOND)).catch((e) => ({ paid: false, why: e.message }));
    if (budget.paid) { try { src = (await compose(script.music_prompt, MUSIC_SECONDS * 1000)).file; prompt = script.music_prompt; } catch (e) { problems.push('music failed, used the library: ' + e.message.slice(0, 200)); } }
    else problems.push('free fallback: ' + budget.why);
  }
  src ??= path.join(ROOT, 'assets', 'music', `${script.music_mood ?? 'upbeat'}.mp3`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-ar', '48000', '-b:a', '256k', path.join(runDir, 'music.mp3')]);
  console.log(py([path.join(ROOT, 'film', 'sound.py'), 'grid', 'music.mp3', String(script.bpm ?? 128)], runDir));
  const credits = ledger.credits;
  writeJson(path.join(runDir, 'music.json'), { prompt, file: path.basename(src), credits, paid: !!prompt, problems });
}

/** Problems in what the run wrote, before any rendering. */
export function before(runDir) {
  const plan = readJson(path.join(runDir, 'plan.json')), script = readJson(path.join(runDir, 'script.json'));
  if (!script) return ['script.json is missing'];
  const film = path.join(runDir, 'film.py');
  if (!fs.existsSync(film)) return ['film.py is missing'];
  const bad = originality(script.idea, script.lines, { source: fs.readFileSync(film, 'utf8'), date: plan.date });
  for (const k of ['youtube_title', 'description', 'pinned_comment']) if (!script[k]) bad.push(`script.json has no ${k}`);
  if (/(?<!\.)\brandom\.\w+\(|np\.random\.(?!RandomState\(\d|default_rng\(\d)|time\.time|datetime/.test(fs.readFileSync(film, 'utf8'))) bad.push('film.py uses unseeded random numbers or the clock: use K.rnd() or np.random.default_rng(1), every frame must depend on f alone');
  return bad;
}

export async function make(runDir) {
  const bad = before(runDir);
  if (bad.length) throw new Error('not yet:\n- ' + bad.join('\n- '));
  const plan = readJson(path.join(runDir, 'plan.json')), script = readJson(path.join(runDir, 'script.json')), m = readJson(path.join(runDir, 'music.json'), { credits: 0, problems: ['no music.json'] });
  const info = JSON.parse(py(['film.py', 'info'], runDir));
  const sound = readJson(path.join(runDir, 'sound.json'), {});
  log(`"${script.idea.name}": ${info.seconds.toFixed(1)} s, ${info.frames} frames`);
  py([path.join(ROOT, 'film', 'sound.py'), 'mix'], runDir);

  // Two workers are enough for the memory of a cloud session (each holds its own footage).
  const n = Math.min(2, os.cpus().length), t0 = Date.now(), parts = [];
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => {
    const out = `part${i}.mp4`; parts[i] = out;
    const p = spawn('python3', ['film.py', 'render', out, String(Math.floor((info.frames * i) / n)), String(Math.floor((info.frames * (i + 1)) / n))], { cwd: runDir, stdio: ['ignore', 'inherit', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err += d; });
    p.on('close', (c) => (c ? no(new Error('film.py: ' + err.split('\n').filter((l) => !/Fontconfig/.test(l)).slice(-12).join('\n'))) : ok()));
  })));
  fs.writeFileSync(path.join(runDir, 'parts.txt'), parts.map((p) => `file ${p}`).join('\n'));
  const texts = {};
  for (const p of parts) for (const [t, at] of Object.entries(readJson(path.join(runDir, p + '.texts.json'), {}))) (texts[t] ??= []).push(...at);
  writeJson(path.join(runDir, 'texts.json'), texts);
  const pre = normalise(path.join(runDir, 'mix.wav'), null, CONFIG.video.lufs);
  const final = path.join(runDir, 'final.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(runDir, 'parts.txt'), '-i', path.join(runDir, 'mix.wav'), '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'medium', '-b:v', CONFIG.video.bitrate, '-maxrate', '24M', '-bufsize', '36M', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-af', `loudnorm=I=${CONFIG.video.lufs}:TP=-1.5:LRA=11:measured_I=${pre.input_i}:measured_TP=${pre.input_tp}:measured_LRA=${pre.input_lra}:measured_thresh=${pre.input_thresh}:offset=${pre.target_offset}:linear=true`,
    '-ar', '48000', '-c:a', 'aac', '-b:a', CONFIG.video.audioBitrate, '-movflags', '+faststart', final]);
  for (const p of parts) { fs.rmSync(path.join(runDir, p)); fs.rmSync(path.join(runDir, p + '.texts.json'), { force: true }); }
  log(`rendered in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  writeJson(path.join(runDir, 'props.json'), { duration: info.seconds, sound });
  writeJson(path.join(runDir, 'produce.json'), { format: plan.format, game: plan.games.map((g) => g.slug).join(', '), paid: !!m.paid, credits: m.credits, usd: +(m.credits * (CONFIG.budget.planUsd / CONFIG.budget.planCredits)).toFixed(4), duration: info.seconds, voice: null, voiceover: null, music_prompt: m.prompt, music: m.file, problems: m.problems ?? [] });
  // Kept in git, so the next film can be compared with it.
  fs.mkdirSync(MADE, { recursive: true });
  if (!/^2099/.test(plan.date)) fs.copyFileSync(path.join(runDir, 'film.py'), path.join(MADE, `${plan.date}${plan.slot > 1 ? '-' + plan.slot : ''}.py`));
  log(`done: ${path.relative(ROOT, final)}`);
}

/** The checks only a showpiece needs: [name, ok, detail]. `texts` = { line: [[frame, x, y, w, h], ...] } */
export function textChecks(texts, lines, seconds, fps = 60) {
  const out = [], frames = Math.round(seconds * fps), key = (s) => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').replace(/[. ]+$/, '').trim();
  const runs = Object.entries(texts).map(([t, at]) => {
    const s = [...at].sort((a, b) => a[0] - b[0]); let best = 0, start = s[0][0], prev = s[0][0];
    for (const [f] of s) { if (f - prev > 2) start = f; best = Math.max(best, f - start + 1); prev = f; }
    return { t, at: s, first: s[0][0], last: prev, longest: best / fps, lastStart: start };
  });
  const unsafe = runs.filter((r) => r.at.some(([, x, y, w, h]) => x < 30 || x + w > 1050 || y < 180 || y + h > 1505 || (y + h > 760 && x + w > 925)));
  out.push(['text inside the safe zones', !unsafe.length, unsafe.map((r) => `"${r.t}"`).join(', ') || `${runs.length} lines`]);
  const need = (t) => Math.max(0.45, 0.2 + 0.19 * t.split(/\s+/).length), quick = runs.filter((r) => r.longest < need(r.t));
  out.push(['every line can be read', !quick.length, quick.map((r) => `"${r.t}" only ${r.longest.toFixed(2)} s, needs ${need(r.t).toFixed(2)}`).join('; ') || 'yes']);
  const first = Math.min(...runs.map((r) => r.first)) / fps;
  out.push(['words within the first 2 s', first <= 2, `first line at ${first.toFixed(2)} s`]);
  const url = runs.find((r) => key(r.t) === 'playtoki.app');
  out.push(['playtoki.app stands at the end for 1.3 s', !!url && url.last >= frames - 2 && (url.last - url.lastStart) / fps >= 1.3, url ? `${((url.last - url.lastStart) / fps).toFixed(2)} s` : 'never shown']);
  const shown = new Set(runs.map((r) => key(r.t))), said = new Set((lines ?? []).map(key));
  const missing = [...said].filter((l) => !shown.has(l)), extra = [...shown].filter((l) => !said.has(l) && !['playtoki.app', 'toki', 'free browser games'].includes(l));
  out.push(['script.json lists exactly the lines on screen', !missing.length && !extra.length, [missing.length && 'not shown: ' + missing.join(' / '), extra.length && 'not in the script: ' + extra.join(' / ')].filter(Boolean).join('; ') || 'yes']);
  return out;
}

/** Strong brightness reversals of a large part of the picture: more than 3 in a second can hurt people. */
export function flashes(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'fps=30,scale=16:28,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 256 << 20 });
  const N = 16 * 28, n = raw.length / N, at = []; let dir = 0, from = 0;
  // A change counts when a quarter of the picture gets 10 % brighter or darker within 3 frames.
  for (let i = 3; i < n; i++) {
    let up = 0, down = 0;
    for (let k = 0; k < N; k++) { const d = raw[i * N + k] - raw[(i - 3) * N + k]; if (d > 26) up++; else if (d < -26) down++; }
    const now = up > N / 4 && up > 2 * down ? 1 : down > N / 4 && down > 2 * up ? -1 : 0;
    if (now && now !== dir) { if (dir) at.push(i / 30); dir = now; from = i; } else if (!now && i - from > 15) dir = 0;
  }
  let worst = 0; for (const t of at) worst = Math.max(worst, at.filter((x) => x >= t && x < t + 1).length);
  return { reversals: at.length, worst: Math.ceil(worst / 2) };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'showpiece.mjs') {
  const a = args(), run = path.resolve(a.run ?? '.');
  const job = a._[0] === 'music' ? music(run, typeof a.music === 'string' ? path.resolve(a.music) : null) : a._[0] === 'make' ? make(run) : Promise.reject(new Error('music or make?'));
  job.then(() => process.exit(0), (e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
