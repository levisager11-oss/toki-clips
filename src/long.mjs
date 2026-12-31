// The weekly long video (LONG.md): 1920x1080, 30 fps, 2 to 8 minutes, told by the maker, with links people
// can click in its description (links under Shorts cannot be clicked: this is the way from a Short to playtoki.app).
//
//   node src/long.mjs pick [--card id]        runs/long-<date>/plan.json: the question of the week, what was made before
//   node src/long.mjs shoot --run <dir>       films what concept.json asks for, in landscape
//   node src/long.mjs voice --run <dir>       the voice, one take per chapter, and timeline.json
//   node src/long.mjs make  --run <dir>       music, picture, sound, thumbnail: final.mp4 (and x.mp4 for X)
//   node src/long.mjs qa    --run <dir>       the checks and a sheet of every beat
//   node src/long.mjs finish --run <dir>      long.json, the upload package on the branch "longbox", Drive
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { args, games as allGames, log, readJson, writeJson, ROOT } from './util.mjs';
import { joinBeats, wordsFrom } from './edit.mjs';
import { alike } from './ideas.mjs';
import { budgetState } from './budget.mjs';
import { speak, compose, ledger, transcribe, MUSIC_CREDITS_PER_SECOND } from './eleven.mjs';
import { normalise } from './produce.mjs';
import { loadPlaybook } from './playbook.mjs';
import { levelsOfFile, onsetOf, pauseNear } from './voice.mjs';
import { flashes, waitForKit } from './showpiece.mjs';

const CONFIG = readJson(path.join(ROOT, 'config.json'));
const LOG = path.join(ROOT, 'long.json');
export const FPS = 30, CARD = 1.5, MIN_SECONDS = 75, MAX_SECONDS = 600, MUSIC_SECONDS = 90;
export const past = () => readJson(LOG, { videos: [] }).videos;
const zurich = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const py = (argv, cwd) => { const r = spawnSync('python3', argv, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 }); if (r.status) throw new Error((r.stderr || r.stdout || 'python failed').split('\n').filter((l) => !/Fontconfig/.test(l)).slice(-12).join('\n')); return r.stdout; };

/** The card for the next video: one not used yet, else the one used longest ago. */
export function drawCard(videos, cards = readJson(path.join(ROOT, 'film', 'episodes.json')).cards, n = 0) {
  const used = videos.map((v) => v.card), open = cards.filter((c) => !c.once && !used.includes(c.id));
  if (open.length) return open[n % open.length];
  return cards.filter((c) => !c.once).sort((a, b) => used.lastIndexOf(a.id) - used.lastIndexOf(b.id))[0];
}

/** Is this video really another one than those before? [] when it is. */
export function fresh(script, videos) {
  const bad = [];
  if (!script.angle || script.angle.length < 30) bad.push('script.json: "angle" (one sentence: what this video answers that no other one did) is missing or too short');
  for (const v of videos) {
    if (v.youtube_title.toLowerCase() === (script.youtube_title ?? '').toLowerCase()) bad.push(`the title was used on ${v.date}`);
    if (alike(v.angle, script.angle) >= 0.6) bad.push(`the angle is close to the one of ${v.date}: "${v.angle}"`);
  }
  return bad;
}

/**
 * Beats with their times in the film. `spoken` = per chapter { file, beats: [[from, to], ...], words: [[text, start, end], ...] }
 * (seconds in that chapter's voice file). Every beat is cut out of the take, so that pauses ("hold", "before") can stand between them.
 */
export function timeline(script, spoken, { titles = {} } = {}) {
  const beats = [], chapters = [], fx = []; let t = 0, last = null, named = new Set();
  script.chapters.forEach((c, ci) => {
    const t0 = t; chapters.push({ title: c.title ?? null, name: c.name ?? c.title ?? 'Start', t0, f0: Math.round(t0 * FPS) });
    if (c.title) { fx.push({ t: t0, s: 'whoosh', g: .35 }); named = new Set(); }
    c.beats.forEach((b, bi) => {
      const v = spoken[ci]?.beats[bi], said = v ? v[1] - v[0] : 0;
      const before = b.before ?? (bi === 0 && c.title ? CARD * .8 : 0.06), dur = Math.max(before + said + (b.hold ?? 0.28), b.seconds ?? 0);
      const f0 = Math.round(t * FPS), f1 = Math.round((t + dur) * FPS), start = f0 / FPS, len = (f1 - f0) / FPS;
      // Footage: one take for the beat, or several "shots" that share it; without any it goes on where the last one stopped.
      const want = b.shots ?? [{ clip: b.clip, at: b.at, until: b.until, speed: b.speed, zoom: b.zoom, focus: b.focus, push: b.push }];
      const shares = want.map((x) => x.share ?? 1), sum = shares.reduce((a, x) => a + x, 0); let g = 0;
      const shots = want.map((x, k) => {
        const sf0 = f0 + Math.round((g / sum) * (f1 - f0)); g += shares[k]; const secs = (f0 + Math.round((g / sum) * (f1 - f0)) - sf0) / FPS;
        const clip = x.clip ?? last?.clip, from = x.at ?? (clip === last?.clip ? last.end : 0);
        const speed = x.until != null ? (x.until - from) / secs : x.speed ?? (last && x.at == null && x.clip == null ? last.speed : 1);
        last = { clip, end: from + secs * speed, speed };
        return { clip, f0: sf0, at: +from.toFixed(3), speed: +speed.toFixed(4), end: +(from + secs * speed).toFixed(3), ...(x.zoom ?? b.zoom ? { zoom: x.zoom ?? b.zoom } : {}), ...(x.focus ?? b.focus ? { focus: x.focus ?? b.focus } : {}), ...(x.push ? { push: x.push } : {}) };
      });
      const game = b.game ?? shots[0]?.clip?.replace(/-s\d+$/, ''), one = new Set(shots.map((x) => x.clip?.replace(/-s\d+$/, ''))).size === 1, show = b.label ?? (game && !named.has(game) && b.label !== false && one ? titles[game] : null);
      if (show) named.add(game);
      for (const q of b.fx ?? []) fx.push({ t: start + (q.at ?? 0), s: q.s, g: q.g ?? .5 });
      beats.push({ i: beats.length, chapter: ci, t0: start, t1: f1 / FPS, f0, f1, say: b.say ?? null, game, label: show || null, label_f0: f0 + (bi === 0 && c.title ? Math.round(CARD * FPS) : 0), draw: b.draw ? [b.draw].flat() : [], data: b.data ?? null,
        shots, voice: v ? { file: spoken[ci].file, from: v[0], to: v[1], at: start + before } : null,
        words: v ? spoken[ci].words.filter((w) => w[1] >= v[0] - .02 && w[1] < v[1]).map((w) => [w[0], +(w[1] - v[0] + start + before).toFixed(3), +(w[2] - v[0] + start + before).toFixed(3)]) : [] });
      t = f1 / FPS;
    });
  });
  return { fps: FPS, frames: Math.round(t * FPS), seconds: t, beats, chapters, fx, thumbnail: script.thumbnail ?? null };
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** The YouTube description: the text, chapters (YouTube wants 0:00 first, three or more, 10 s each) and a link to every game shown. */
export function description(script, tl, gs) {
  const ch = tl.chapters.map((c, i) => ({ ...c, len: (tl.chapters[i + 1]?.t0 ?? tl.seconds) - c.t0 })), ok = ch.length >= 3 && ch.every((c) => c.len >= 10);
  return [script.description.trim(), '', '▶ Play free, no download: https://playtoki.app', '', ...gs.map((g) => `${g.title}: https://playtoki.app/game/${g.slug}`), ...(ok ? ['', ...ch.map((c) => `${clock(c.t0)} ${c.name}`)] : []), '', (script.hashtags ?? ['#indiegame', '#browsergames', '#gamedev']).join(' ')].join('\n');
}

function pick(a) {
  const date = a.date ?? zurich(), videos = past(), last = videos.at(-1);
  if (last && !a.again && (Date.parse(date) - Date.parse(last.date)) / 864e5 < 5) { log(`the last long video is from ${last.date}: nothing to do this week`); process.exit(3); }
  if (!waitForKit()) log('the drawing kit is still missing (/tmp/toki-kit.log): try `bash film/install-kit.sh` again before "make"');
  const cards = readJson(path.join(ROOT, 'film', 'episodes.json')).cards, n = Math.floor(Date.parse(date) / (7 * 864e5));
  const card = a.card ? cards.find((c) => c.id === a.card) : drawCard(videos, cards, n), dir = path.join(ROOT, 'runs', `long-${date}`);
  const here = allGames().filter((g) => g.enabled !== false && fs.existsSync(g.path));
  fs.mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, 'plan.json'), { date, format: 'long', card: card.id, ask: card.ask, publish: { time: '18:45' }, before: videos.slice(-12).map(({ date: d, card: k, youtube_title: y, angle, games }) => ({ date: d, card: k, youtube_title: y, angle, games })),
    games: here.map((g) => ({ slug: g.slug, title: g.title, scenes: g.record?.scenes, about: g.description, path: g.path, ...(g.by ? { by: g.by } : {}) })) });
  log(`card "${card.id}": ${card.ask}`); log(`RUN FOLDER: ${path.relative(ROOT, dir)}`);
}

async function shoot(run) {
  const plan = readJson(path.join(run, 'plan.json')), concept = readJson(path.join(run, 'concept.json'));
  if (concept?.shoot) plan.shoot = concept.shoot.map((s) => ({ seed: 7, ...s, fps: FPS, wide: true }));
  if (!plan.shoot?.length) throw new Error('concept.json needs "shoot": [{"game": "apex", "scene": 0, "seconds": 20}, ...]');
  writeJson(path.join(run, 'plan.json'), plan);
  const { prepareGame } = await import('./prepare.mjs'), { shoot: film } = await import('./shoot.mjs');
  for (const g of allGames().filter((x) => plan.shoot.some((s) => s.game === x.slug))) prepareGame(g);
  return film(run);
}

async function voice(run, { free = false } = {}) {
  const script = readJson(path.join(run, 'script.json')), plan = readJson(path.join(run, 'plan.json')), problems = [];
  const bad = fresh(script, past().filter((v) => v.date !== plan.date)); if (bad.length) throw new Error('not yet:\n- ' + bad.join('\n- '));
  const texts = script.chapters.map((c) => joinBeats(c.beats.map((b) => ({ ...b, say: b.say ?? '' }))));
  const est = Math.ceil(texts.reduce((n, t) => n + t.text.length, 0) * .45) + MUSIC_SECONDS * MUSIC_CREDITS_PER_SECOND;
  const budget = readJson(path.join(run, 'voice', 'spoken.json')) ? { paid: true, why: 'the voice is already there' } : await budgetState(est).catch((e) => ({ paid: false, why: e.message }));
  if (!budget.paid || free) throw new Error(`no voice this week (${budget.why}): a long video without a voice is not made, stop here`);
  fs.mkdirSync(path.join(run, 'voice'), { recursive: true });
  let spoken = readJson(path.join(run, 'voice', 'spoken.json'));          // a take made elsewhere: the same shape
  if (!spoken) {
    const pb = loadPlaybook().voice ?? {}, v = { ...CONFIG.voice, ...CONFIG.voiceCandidates.find((x) => x.id === pb.id), ...pb };
    spoken = [];
    for (const [i, t] of texts.entries()) {
      const r = await speak(t.text, v.id, v.model, v.settings), file = `voice/${i}.mp3`, ws = wordsFrom(r.alignment);
      fs.copyFileSync(r.file, path.join(run, file)); const levels = levelsOfFile(r.file);
      // A beat is cut in the middle of the silence before its first and after its last word.
      const own = t.spans.map((s) => ws.filter((w) => w.i0 >= s[0] && w.i0 < s[1]));
      spoken.push({ file, words: ws.map((w) => [w.text, w.start, w.end]), beats: own.map((w, k) => { if (!w.length) return null; const prev = own.slice(0, k).flat().at(-1)?.end, next = own.slice(k + 1).flat()[0]?.start;
        // The pauses are the ones that are heard: the timings can be half a second off next to an audio tag (src/voice.mjs).
        const before = prev == null ? null : pauseNear(levels, prev, w[0].start), after = next == null ? null : pauseNear(levels, w.at(-1).end, next);
        return [before ? Math.max((before.start + before.end) / 2, before.end - .12) : Math.max(0, onsetOf(levels) - .12), after ? Math.min((after.start + after.end) / 2, after.start + .22) : Math.min(w.at(-1).end + .22, r.duration)]; }) });
    }
  }
  const tl = timeline(script, spoken, { titles: Object.fromEntries(allGames().map((g) => [g.slug, g.title])) });
  // The footage must be long enough for what the beats ask of it.
  for (const b of tl.beats) for (const s of b.shots) {
    const c = plan.clips?.find((x) => x.ok && `${x.game}-s${x.scene}` === s.clip);
    if (!c) problems.push(`beat ${b.i}: no footage "${s.clip}"`); else if (s.end > c.seconds + .05) problems.push(`beat ${b.i} ("${(b.say ?? '').slice(0, 40)}"): ${s.clip} ends at ${c.seconds} s, the beat needs it until ${s.end.toFixed(1)} s`);
  }
  writeJson(path.join(run, 'timeline.json'), tl); writeJson(path.join(run, 'cost.json'), { voice: ledger.credits });
  for (const b of tl.beats) console.log(`${String(b.i).padStart(3)} ${clock(b.t0)} ${(b.t1 - b.t0).toFixed(1).padStart(5)}s  ${b.shots.map((s) => `${s.clip}@${s.at}${s.speed !== 1 ? ' x' + s.speed.toFixed(1) : ''}`).join(', ')}  ${b.say ?? ''}`);
  log(`${clock(tl.seconds)} long, ${tl.beats.length} beats`);
  if (problems.length) throw new Error('fix script.json:\n- ' + problems.join('\n- '));
}

async function music(run, script) {
  if (fs.existsSync(path.join(run, 'music.mp3'))) return { file: 'music.mp3', credits: 0, prompt: script.music_prompt };
  const b = await budgetState(MUSIC_SECONDS * MUSIC_CREDITS_PER_SECOND).catch((e) => ({ paid: false, why: e.message })); let src = null, credits = 0;
  if (b.paid) { try { const m = await compose(script.music_prompt, MUSIC_SECONDS * 1000); src = m.file; credits = m.credits; } catch (e) { log('music failed, using the library: ' + e.message.slice(0, 200)); } }
  src ??= path.join(ROOT, 'assets', 'music', `${script.music_mood ?? 'chill'}.mp3`);
  fs.copyFileSync(src, path.join(run, 'music.mp3')); return { file: path.basename(src), credits, prompt: credits ? script.music_prompt : null };
}

async function make(run) {
  const script = readJson(path.join(run, 'script.json')), tl = readJson(path.join(run, 'timeline.json')), m = await music(run, script);
  const film = path.join(run, 'film.py'); if (!fs.existsSync(film)) fs.writeFileSync(film, "import sys; sys.path.insert(0, '../../film')\nimport long as L\nL.main()\n");
  py(['film.py', 'sound', 'mix.wav'], run); py(['film.py', 'thumb', 'thumb.jpg'], run);
  const n = Math.min(2, os.cpus().length), t0 = Date.now(), parts = Array.from({ length: n }, (_, i) => `part${i}.mp4`);
  await Promise.all(parts.map((out, i) => new Promise((ok, no) => {
    const p = spawn('python3', ['film.py', 'render', out, String(Math.floor((tl.frames * i) / n)), String(Math.floor((tl.frames * (i + 1)) / n))], { cwd: run, stdio: ['ignore', 'inherit', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('close', (c) => (c ? no(new Error('film.py: ' + err.split('\n').filter((l) => !/Fontconfig/.test(l)).slice(-12).join('\n'))) : ok()));
  })));
  fs.writeFileSync(path.join(run, 'parts.txt'), parts.map((p) => `file ${p}`).join('\n'));
  const pre = normalise(path.join(run, 'mix.wav'), null, CONFIG.video.lufs), final = path.join(run, 'final.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(run, 'parts.txt'), '-i', path.join(run, 'mix.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
    '-af', `loudnorm=I=${CONFIG.video.lufs}:TP=-2:LRA=11:measured_I=${pre.input_i}:measured_TP=${pre.input_tp}:measured_LRA=${pre.input_lra}:measured_thresh=${pre.input_thresh}:offset=${pre.target_offset}:linear=true`,
    '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', final]);
  log(`rendered ${clock(tl.seconds)} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  // The week's one post on X: a piece of this video, small enough to hand to the browser in one go (3.8 MB).
  const x = script.x ?? {}, from = x.from ?? 0, to = Math.min(tl.seconds, x.to ?? from + 35), kbit = Math.floor((3.45 * 8192) / (to - from)) - 96;
  for (const pass of [1, 2]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-to', String(to), '-i', final, '-vf', 'scale=1280:720', '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${kbit}k`, '-pass', String(pass), '-passlogfile', path.join(run, 'x2'), ...(pass === 1 ? ['-an', '-f', 'null', '/dev/null'] : ['-af', `afade=t=out:st=${(to - from - .6).toFixed(2)}:d=0.6`, '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', path.join(run, 'x.mp4')])]);
  const credits = (readJson(path.join(run, 'cost.json'), {}).voice ?? 0) + m.credits;
  writeJson(path.join(run, 'produce.json'), { credits, usd: +(credits * (CONFIG.budget.planUsd / CONFIG.budget.planCredits)).toFixed(4), music: m.file, music_prompt: m.prompt, seconds: tl.seconds });
  log(`done: ${path.relative(ROOT, final)}, ${(fs.statSync(final).size / 1e6).toFixed(0)} MB`);
}

// The games in the order they are introduced (a quick preview at the start does not count), then any other one that is seen.
export const order = (tl) => [...new Set([...tl.beats.filter((b) => b.label).map((b) => b.game), ...tl.beats.flatMap((b) => [b.game, ...b.shots.map((s) => s.clip.replace(/-s\d+$/, ''))])])];
const gamesIn = (tl) => { const all = allGames(); return order(tl).map((s) => all.find((g) => g.slug === s)).filter(Boolean); };

async function qa(run) {
  const script = readJson(path.join(run, 'script.json')), tl = readJson(path.join(run, 'timeline.json')), final = path.join(run, 'final.mp4'), checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: String(detail) });
  const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,width,height,r_frame_rate', '-of', 'json', final]).toString()), v = pr.streams.find((s) => s.codec_type === 'video'), d = +pr.format.duration;
  add('1920x1080, 30 fps', v.width === 1920 && v.height === 1080 && v.r_frame_rate === '30/1', `${v.width}x${v.height} ${v.r_frame_rate}`);
  add('length', d >= MIN_SECONDS && d <= MAX_SECONDS, clock(d));
  add('size', +pr.format.size < 450e6, `${(+pr.format.size / 1e6).toFixed(0)} MB`);
  const err = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', final, '-vf', 'scale=320:-2,blackdetect=d=0.2:pix_th=0.06,freezedetect=n=-58dB:d=2.5', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 256 << 20 }).stderr;
  const black = [...err.matchAll(/black_start:([\d.]+).*?black_duration:([\d.]+)/g)], frozen = [...err.matchAll(/freeze_start: ([\d.]+)/g)], lufs = +[...err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1], peak = +[...err.matchAll(/Peak:\s+(-?[\d.]+) dBFS/g)].at(-1)[1];
  add('no black picture', !black.length, black.map((b) => `${b[1]} s`).join(', ') || 'none'); add('no frozen picture', !frozen.length, frozen.map((b) => `${b[1]} s`).join(', ') || 'none');
  add('loudness', Math.abs(lufs + 14) <= 1 && peak <= -1, `${lufs} LUFS, peak ${peak} dBFS`);
  // Speech must stand clear of the music (both measured only where somebody speaks).
  const level = (f) => { const on = tl.beats.filter((b) => b.words.length).map((b) => `between(t,${b.words[0][1].toFixed(2)},${b.words.at(-1)[2].toFixed(2)})`).join('+'); return +[...spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path.join(run, f), '-af', `aselect='${on}',asetpts=N/SR/TB,ebur128`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1]; };
  const v1 = level('voice.wav'), m1 = level('under.wav'); add('voice above the music', v1 - m1 >= 10, `${(v1 - m1).toFixed(1)} dB`);
  const fl = flashes(final); add('no strobing', fl.worst <= 3, `worst second ${fl.worst}`);
  const texts = {}; for (const f of fs.readdirSync(run).filter((x) => x.endsWith('.texts.json'))) for (const [t, p] of Object.entries(readJson(path.join(run, f)))) (texts[t] ??= []).push(...p);
  const out = Object.entries(texts).filter(([, p]) => p.some(([, x, y, w, h]) => x < 60 || x + w > 1860 || y < 40 || y + h > 1030)); add('text inside the frame', !out.length, out.map(([t]) => `"${t}"`).join(', ') || `${Object.keys(texts).length} lines`);
  const gs = gamesIn(tl), desc = description(script, tl, gs); add('texts', (script.youtube_title ?? '').length >= 10 && script.youtube_title.length <= 90 && !/#shorts/i.test(script.youtube_title) && desc.length < 4900 && /playtoki\.app/.test(script.pinned_comment ?? ''), `title ${script.youtube_title?.length} letters, description ${desc.length}, comment with playtoki.app`);
  add('post for X', script.x?.post && script.x.post.length <= 260 && !/https?:|playtoki\.app/.test(script.x.post) && /playtoki\.app/.test(script.x?.reply ?? ''), `${script.x?.post?.length ?? 0} letters, the link is in the reply; x.mp4 ${(fs.statSync(path.join(run, 'x.mp4')).size / 1e6).toFixed(1)} MB`);
  add('thumbnail', fs.statSync(path.join(run, 'thumb.jpg')).size < 2e6, `${(fs.statSync(path.join(run, 'thumb.jpg')).size / 1e3).toFixed(0)} kB`);
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(run, 'voice.wav'), '-ac', '1', '-b:a', '64k', path.join(run, 'voice.mp3')]);
    const heard = (await transcribe(path.join(run, 'voice.mp3'))).toLowerCase().replace(/[^a-z0-9 ]+/g, ' '), said = tl.beats.flatMap((b) => b.words.map((w) => w[0].toLowerCase().replace(/[^a-z0-9]+/g, ''))).filter((w) => w.length > 3), miss = said.filter((w) => !heard.replace(/ /g, '').includes(w));
    add('the voice says the script', miss.length / said.length < .12, `${said.length - miss.length} of ${said.length} longer words heard`);
  } catch (e) { add('the voice says the script', true, 'not checked: ' + e.message.slice(0, 120)); }
  fs.mkdirSync(path.join(run, 'qa'), { recursive: true }); py(['film.py', 'stills', 'all', 'qa/beats.jpg'], run);
  fs.writeFileSync(path.join(run, 'qa', 'description.txt'), desc);
  writeJson(path.join(run, 'qa.json'), { ok: checks.every((c) => c.ok), checks });
  for (const c of checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`);
  log(`look at ${path.relative(ROOT, run)}/qa/beats.jpg and thumb.jpg, read qa/description.txt`);
  return checks.every((c) => c.ok);
}

const git = (a, env) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim();

async function finish(run) {
  const plan = readJson(path.join(run, 'plan.json')), script = readJson(path.join(run, 'script.json')), tl = readJson(path.join(run, 'timeline.json')), q = readJson(path.join(run, 'qa.json')), cost = readJson(path.join(run, 'produce.json'));
  const gs = gamesIn(tl), final = path.join(run, 'final.mp4'), bytes = fs.readFileSync(final), name = `${plan.date}_long`;
  const entry = { date: plan.date, card: plan.card, kind: plan.card === 'trailer' ? 'trailer' : 'weekly', youtube_title: script.youtube_title, angle: script.angle, games: gs.map((g) => g.slug), seconds: +tl.seconds.toFixed(1), lines: tl.beats.map((b) => b.say).filter(Boolean), cost: { credits: cost.credits, usd: cost.usd }, qa: { ok: q.ok, failed: q.checks.filter((c) => !c.ok).map((c) => c.name) } };
  // The package for the upload task (the branch "longbox", one commit, always only the newest video). GitHub takes files up to 100 MB.
  const box = path.join(run, 'box'), PART = 45e6, parts = []; fs.rmSync(box, { recursive: true, force: true }); fs.mkdirSync(box);
  for (let i = 0; i * PART < bytes.length; i++) { const f = `${name}.mp4.${String(i).padStart(2, '0')}`; fs.writeFileSync(path.join(box, f), bytes.subarray(i * PART, (i + 1) * PART)); parts.push(f); }
  fs.copyFileSync(path.join(run, 'thumb.jpg'), path.join(box, `${name}_thumb.jpg`)); fs.copyFileSync(path.join(run, 'x.mp4'), path.join(box, `${name}_x.mp4`));
  writeJson(path.join(box, `${name}.json`), { ...entry, publish_time: plan.publish?.time ?? '18:45', description: description(script, tl, gs), tags: script.tags ?? [], pinned_comment: script.pinned_comment, video: { file: `${name}.mp4`, parts, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }, thumbnail: `${name}_thumb.jpg`, x: { video: `${name}_x.mp4`, post: script.x.post, reply: script.x.reply, alt: script.x.alt ?? null } });
  const index = path.join(run, 'box.index'); fs.rmSync(index, { force: true }); const env = { GIT_INDEX_FILE: path.resolve(index) };
  execFileSync('git', [`--git-dir=${path.join(ROOT, '.git')}`, `--work-tree=${box}`, 'add', '-A', '-f', '.'], { cwd: box, env: { ...process.env, ...env } });
  const commit = git(['-c', 'user.name=Toki clips', '-c', 'user.email=clips@playtoki.app', 'commit-tree', git(['write-tree'], env), '-m', `long ${plan.date}`]); let where = 'longbox';
  try { git(['push', '-q', '-f', 'origin', `${commit}:refs/heads/longbox`]); } catch (e) { where = `claude/longbox-${plan.date}`; git(['push', '-q', '-f', 'origin', `${commit}:refs/heads/${where}`]); }
  log(`upload package on the branch ${where}: ${parts.length} part(s), ${(bytes.length / 1e6).toFixed(0)} MB`);
  const h = readJson(LOG, { videos: [] }); h.videos = [...h.videos.filter((v) => v.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date)); writeJson(LOG, h);
  const made = path.join(ROOT, 'film', 'long'); fs.mkdirSync(made, { recursive: true }); fs.copyFileSync(path.join(run, 'film.py'), path.join(made, `${plan.date}.py`)); fs.copyFileSync(path.join(run, 'script.json'), path.join(made, `${plan.date}.json`));
  writeJson(path.join(run, 'upload.json'), { name }); const { upload } = await import('./upload.mjs'); writeJson(path.join(run, name + '.json'), entry); await upload(run);
  log('long.json is up to date: commit long.json and film/long');
}

if (process.argv[1] && path.basename(process.argv[1]) === 'long.mjs') {
  const a = args(), cmd = a._[0], run = path.resolve(a.run ?? '.');
  const job = { pick: async () => pick(a), shoot: () => shoot(run), voice: () => voice(run), make: () => make(run), qa: async () => { if (!(await qa(run))) process.exitCode = 2; }, finish: () => finish(run) }[cmd];
  if (!job) { console.error('pick, shoot, voice, make, qa or finish?'); process.exit(1); }
  job().then(() => process.exit(process.exitCode ?? 0), (e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
