// Chooses the next of today's videos and writes runs/<date>[-<slot>]/plan.json.
//   node src/pick.mjs [--date 2026-12-01] [--game blocktown] [--format best-moments] [--skip slug,slug]
//
// playbook.json -> videosPerDay videos a day (slot 1, 2, ...). Each run makes the next one; the
// rules below count today's earlier videos too, so the videos of one day differ.
// Rules:
//  - Sundays (Swiss time): the day's first video is a montage of 4-5 games (playbook
//    formats.montageSunday).
//  - Other days: one game, chosen by weight x days since it was last shown (playbook games.weights:
//    the optimizer gives games that perform well a higher weight). A game shown in the last
//    games.cooldownDays days waits if there is another choice; a game not shown for
//    games.maxGapDays days comes first, so every game keeps its turn. A new game starts with
//    games.newGameWeight.
//  - Never the same game + scene + format within 60 days.
//  - A showpiece (SHOWPIECE.md) comes at most every formats.showpiece.minDays days, brings a few other
//    games as supporting cast and a starting card that rested the longest. --no-showpiece leaves it out.
//  - Never the same format as the video before. Formats are chosen by playbook formats.weights
//    (0 = switched off) and how often this game already had them.
//  - The video gets its arms of the running experiments, its publish time and the playbook's
//    script rules in plan.json (src/playbook.mjs).
//  - A game whose recording mode fails is skipped for the day (--skip) and noted in history.json.
//  - A game whose repository is not next to this folder is left out (a private one this session cannot
//    reach), so no time is lost on it.
//  - The video is claimed (src/claim.mjs) before the work starts: another run that starts meanwhile
//    makes the next one, with another game and format. A showpiece only starts until SHOWPIECE_UNTIL,
//    so that it is ready for the upload at 15:58.
import fs from 'node:fs';
import path from 'node:path';
import { args, games as allGames, log, readJson, writeJson, ROOT } from './util.mjs';
import { FORMATS } from './formats.mjs';
import { loadPlaybook, assignArms, publishTime } from './playbook.mjs';
import { drawCard } from './ideas.mjs';
import { canFilm, waitForKit } from './showpiece.mjs';
import { active, claim, myClaim, readClaims } from './claim.mjs';

const DAY = 86400000;
export const SHOWPIECE_UNTIL = '14:20';
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const hashOf = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const byOrder = (a, b) => a.date.localeCompare(b.date) || (a.slot ?? 1) - (b.slot ?? 1);
const daysBetween = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);

export function pick({ date = today(), game: forceGame, format: forceFormat, skip = [], showpiece = true, claims = [], playbook = loadPlaybook(), history = readJson(path.join(ROOT, 'history.json'), { videos: [], skipped: [] }) } = {}) {
  const pb = playbook;
  // Every video up to now, today's earlier ones included, in the order they were made.
  // A video another run is making right now (claims) counts like one that is finished.
  const making = claims.map((c) => ({ date, slot: c.slot, format: c.format, game: c.format === 'montage' ? null : c.games[0], games: c.games, shots: [] }));
  const videos = [...history.videos.filter((v) => v.date <= date), ...making].sort(byOrder);
  // The first free number: a run that died leaves a gap, the next run fills it.
  const taken = new Set(videos.filter((v) => v.date === date).map((v, i) => v.slot ?? i + 1));
  let slot = 1; while (taken.has(slot)) slot++;
  const enabled = allGames().filter((g) => g.enabled !== false && !skip.includes(g.slug));
  if (!enabled.length) throw new Error('no game can be recorded today');
  const yesterday = videos.at(-1); // the video before this one (today's earlier one, if any)
  const sunday = pb.formats.montageSunday !== false && new Date(date + 'T12:00:00Z').getUTCDay() === 0 && !videos.some((v) => v.date === date && v.format === 'montage');
  const seed = hashOf(slot > 1 ? `${date}-${slot}` : date) % 100000 + 1;
  const recent = (g, scene, format) => videos.some((v) => v.format === format && daysBetween(date, v.date) < 60 && (v.shots ?? []).some((s) => s.game === g && s.scene === scene && s.primary));
  const sceneCount = (g) => g.record?.scenes ?? 3;
  const lastScene = (g) => {
    const used = videos.flatMap((v) => (v.shots ?? []).filter((s) => s.game === g.slug).map((s) => ({ s: s.scene, d: v.date })));
    return (scene) => used.filter((u) => u.s === scene).map((u) => u.d).sort().at(-1) ?? '0000';
  };

  if ((sunday && !forceGame) || forceFormat === 'montage') {
    // The games least recently featured, one scene each.
    const lastFeatured = (g) => videos.filter((v) => (v.games ?? []).includes(g.slug) || v.game === g.slug || (v.shots ?? []).some((s) => s.game === g.slug)).map((v) => v.date).at(-1) ?? '0000';
    const chosen = [...enabled].sort((a, b) => lastFeatured(a).localeCompare(lastFeatured(b)) || (hashOf(a.slug + date) - hashOf(b.slug + date))).slice(0, 5);
    if (chosen.length < 2) throw new Error('a montage needs at least 2 games');
    const shoot = chosen.map((g, i) => {
      const last = lastScene(g);
      // Four seconds need a scene that is spectacular at once: not the slow build-ups made for
      // fast-forward (unless a game has nothing else), the one shown longest ago, then by date.
      const all = [...Array(sceneCount(g)).keys()];
      const quick = g.record?.montage ?? all.filter((s) => !(g.record?.fastForward ?? []).includes(s));
      const scene = (quick.length ? quick : all).sort((a, b) => last(a).localeCompare(last(b)) || (hashOf(date + g.slug + a) - hashOf(date + g.slug + b)))[0];
      return { game: g.slug, scene, seed: seed + i, seconds: FORMATS.montage.clipSeconds, primary: true };
    });
    return finish({ pb, history, date, slot, format: 'montage', seed, games: chosen, shoot, round: null, why: 'Sunday: montage of the games least recently shown' });
  }

  // The game: weight x days since it was last shown, with a cooldown and a longest gap.
  const singles = videos.filter((v) => v.format !== 'montage' && v.game);
  const lastShown = (g) => singles.filter((v) => v.game === g.slug).map((v) => v.date).at(-1) ?? null;
  const G = pb.games;
  const since = (g) => (lastShown(g) ? daysBetween(date, lastShown(g)) : G.maxGapDays);
  const weight = (g) => G.weights[g.slug] ?? (singles.some((v) => v.game === g.slug) ? 1 : G.newGameWeight);
  // A game already in today's videos waits for another day if there is any other choice.
  const inToday = new Set(videos.filter((v) => v.date === date).flatMap((v) => v.games ?? [v.game]));
  let pool = enabled.filter((g) => !inToday.has(g.slug));
  if (!pool.length) pool = enabled;
  const overdue = pool.filter((g) => since(g) >= G.maxGapDays);
  const rested = pool.filter((g) => since(g) >= G.cooldownDays);
  const choice = overdue.length ? overdue : rested.length ? rested : pool;
  const prio = (g) => (overdue.length ? since(g) : weight(g) * since(g));
  const order = [...choice].sort((a, b) => prio(b) - prio(a) || (hashOf(a.slug + date) - hashOf(b.slug + date)));
  const g = forceGame ? enabled.find((x) => x.slug === forceGame) ?? (() => { throw new Error(`unknown game ${forceGame}`); })() : order[0];
  const thisRound = null;

  // Format: not yesterday's, not montage, the one this game had least, with a scene still free.
  const fw = (f) => pb.formats.weights[f] ?? 1;
  const tooSoon = (f) => FORMATS[f].minDays && videos.some((v) => v.format === f && daysBetween(date, v.date) < FORMATS[f].minDays);
  const formats = Object.keys(FORMATS).filter((f) => f !== 'montage' && fw(f) > 0 && (f !== 'showpiece' || showpiece) && !tooSoon(f) && (g.formats ?? Object.keys(FORMATS)).includes(f));
  const used = (f) => singles.filter((v) => v.game === g.slug && v.format === f).length;
  const last = lastScene(g);
  const options = [];
  for (const f of forceFormat ? [forceFormat] : formats) {
    if (!forceFormat && yesterday && yesterday.format === f) continue;
    const scenes = [...Array(sceneCount(g)).keys()].filter((s) => !recent(g.slug, s, f) && (f !== 'fast-forward' || (g.record?.fastForward ?? [0]).includes(s)));
    if (scenes.length) options.push({ f, scenes });
  }
  if (!options.length) throw new Error(`no format + scene left for ${g.slug} within the 60-day rule`);
  // The best-weighted format, a little less likely each time this game already had it.
  const fprio = (f) => fw(f) / (1 + 0.5 * used(f));
  options.sort((a, b) => fprio(b.f) - fprio(a.f) || (hashOf(a.f + date) % 97) - (hashOf(b.f + date) % 97));
  const { f, scenes } = options[0];
  const F = FORMATS[f];
  // The primary scene (the hook) is the one used longest ago; then others for variety.
  const byAge = [...scenes].sort((a, b) => last(a).localeCompare(last(b)) || a - b);
  const rest = [...Array(sceneCount(g)).keys()].filter((s) => s !== byAge[0]).sort((a, b) => last(a).localeCompare(last(b)) || a - b);
  const sceneList = [byAge[0], ...rest].slice(0, Math.min(F.scenes, sceneCount(g)));
  const shoot = sceneList.map((s, i) => ({ game: g.slug, scene: s, seed: seed + i, seconds: F.clipSeconds, timescale: F.timescale ?? 1, primary: i === 0 }));
  const cast = [];
  if (F.cast) {
    // Supporting games: the ones shown longest ago, one quick scene each. The film may use them or not.
    const seen = (x) => videos.filter((v) => (v.games ?? [v.game]).includes(x.slug)).map((v) => v.date).at(-1) ?? '0000';
    cast.push(...enabled.filter((x) => x.slug !== g.slug).sort((a, b) => seen(a).localeCompare(seen(b)) || (hashOf(a.slug + date) - hashOf(b.slug + date))).slice(0, F.cast));
    for (const [i, x] of cast.entries()) {
      const all = [...Array(sceneCount(x)).keys()], quick = x.record?.montage ?? all.filter((s) => !(x.record?.fastForward ?? []).includes(s)), old = lastScene(x);
      const s = (quick.length ? quick : all).sort((a, b) => old(a).localeCompare(old(b)) || (hashOf(date + x.slug + a) - hashOf(date + x.slug + b)))[0];
      shoot.push({ game: x.slug, scene: s, seed: seed + 10 + i, seconds: F.clipSeconds, timescale: 1, primary: false });
    }
  }
  if (F.fps) for (const s of shoot) s.fps = F.fps;
  const idea = f === 'showpiece' ? drawCard(history, seed) : undefined;
  return finish({ pb, history, date, slot, format: f, seed, idea, games: [g, ...cast], shoot, round: thisRound, timescale: F.timescale, why: `${g.title} (weight ${weight(g).toFixed(2)}, shown ${lastShown(g) ? 'last on ' + lastShown(g) : 'never'}${overdue.some((x) => x.slug === g.slug) ? ', overdue' : ''}), format ${f} (weight ${fw(f)}, video before: ${yesterday?.format ?? 'none'})` });
}

/** Is there a long video with this game's link in its description? (The upload task links the Short to it.) */
export const hasLongVideo = (slug, long = readJson(path.join(ROOT, 'long.json'), { videos: [] })) => long.videos.some((v) => (v.games ?? []).includes(slug));

function finish(p) {
  const experiments = assignArms(p.pb, { date: p.date, slot: p.slot, format: p.format, history: p.history })
    .filter((e) => !FORMATS[p.format].knobs || FORMATS[p.format].knobs.includes(e.knob))
    // "Tap the video below" is only true when that video has this game's link.
    .filter((e) => e.params?.cta !== 'link' || p.format === 'montage' || hasLongVideo(p.games[0].slug));
  const lengthArm = experiments.find((e) => e.params?.seconds);
  const plan = {
    date: p.date, slot: p.slot, format: p.format, seed: p.seed, round: p.round, timescale: p.timescale, why: p.why,
    brief: FORMATS[p.format].brief, words: FORMATS[p.format].words,
    // From the playbook (the optimizer): follow these when writing the script (DAILY.md step 4).
    playbook: {
      version: p.pb.version,
      seconds: lengthArm?.params.seconds ?? p.pb.length.seconds,
      rules: p.pb.script.rules,
      music: p.pb.music.rules,
    },
    experiments,
    ...(p.idea ? { idea: p.idea } : {}),
    publish: publishTime(p.pb, p.slot, experiments),
    cta: experiments.find((e) => e.params?.cta)?.params.cta ?? 'site',
    games: p.games.map((g) => ({ slug: g.slug, title: g.title, url: `https://playtoki.app/game/${g.slug}`, description: g.description, mood: g.mood, music: g.music, fit: g.record?.fit, video: g.video, ...(g.by ? { by: g.by } : {}) })),
    shoot: p.shoot,
  };
  return plan;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'pick.mjs') {
  const a = args();
  // playbook.json -> videosPerDay a day: when today's are all done, there is nothing to do (unless --again).
  const date = a.date ?? today();
  const perDay = loadPlaybook().videosPerDay ?? readJson(path.join(ROOT, 'config.json')).videosPerDay ?? 1;
  const history = readJson(path.join(ROOT, 'history.json'), { videos: [] });
  const done = history.videos.filter((v) => v.date === date && /^drive/.test(v.uploaded ?? ''));
  if (done.length >= perDay && !a.again) { log(`today's ${perDay} video(s) are already done (${done.map((v) => `${v.title}, ${v.format}`).join('; ')}): nothing to do`); process.exit(3); }
  const skip = a.skip ? String(a.skip).split(',') : [];
  const on = allGames().filter((g) => g.enabled !== false), gone = on.filter((g) => !fs.existsSync(g.path));
  if (gone.length && gone.length < on.length) { log(`left out, their repository is not here: ${gone.map((g) => g.slug).join(', ')}`); skip.push(...gone.map((g) => g.slug)); }
  const clock = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Zurich' }).slice(0, 5);
  const live = date === today() && !a.again && !a['no-claim']; // only a real run claims its video
  const late = live && clock > SHOWPIECE_UNTIL;
  let plan;
  for (let i = 0; i < 5; i++) {
    const read = live ? readClaims() : { claims: [], ok: false };
    const others = active(read.claims, { date, history, mine: myClaim() });
    if (done.length + others.length >= perDay && !a.again) { log(`nothing to do: ${done.length} of ${perDay} done, being made by another run right now: ${others.map((c) => `video ${c.slot} (${c.games[0]}, ${c.format}, since ${c.at.slice(11, 16)} UTC)`).join('; ')}`); process.exit(3); }
    // A showpiece needs the drawing kit, which setup.sh installs in the background: wait for it only when one is due.
    if (live && !a['no-showpiece'] && !late && !canFilm()) {
      let due = a.format === 'showpiece';
      try { due ||= !a.format && pick({ date, game: a.game, skip, claims: others, history, showpiece: true }).format === 'showpiece'; } catch { /* no showpiece possible */ }
      if (due) waitForKit();
    }
    const off = a['no-showpiece'] ? '--no-showpiece' : late ? `after ${SHOWPIECE_UNTIL}` : !canFilm() ? 'drawing kit missing (film/requirements.txt)' : null;
    plan = pick({ date, game: a.game, format: a.format, skip, claims: others, history, showpiece: !off });
    // When the rules would have made a showpiece, say why this one is not (history.json keeps it).
    if (off && !a.format) {
      try { if (pick({ date, game: a.game, skip, claims: others, history, showpiece: true }).format === 'showpiece') { plan.showpiece_off = off; log(`a showpiece was due, left out: ${off}`); } } catch { /* no showpiece possible */ }
    }
    if (!live || claim(plan, read)) break;
    log('another run was faster: choosing again');
  }
  const dir = path.join(ROOT, 'runs', plan.slot > 1 ? `${plan.date}-${plan.slot}` : plan.date);
  fs.mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, 'plan.json'), plan);
  log(`video ${plan.slot} of ${perDay} today. ${plan.why}`);
  log(`wrote ${path.relative(ROOT, dir)}/plan.json: ${plan.shoot.map((s) => `${s.game} scene ${s.scene}`).join(', ')}`);
  log(`RUN FOLDER: ${path.relative(ROOT, dir)}`);
}
