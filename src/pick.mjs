// Chooses today's video by the rotation rules and writes runs/<date>/plan.json.
//   node src/pick.mjs [--date 2026-12-01] [--game blocktown] [--format best-moments] [--skip slug,slug]
//
// Rules:
//  - Sundays (Swiss time): a montage of 4-5 games.
//  - Other days: one game. Every enabled game gets a video once before any game repeats (a
//    "round"; a game added later joins the running round).
//  - Never the same game + scene + format within 60 days.
//  - Never the same format as the day before.
//  - Among the formats a game has had equally often, the choice leans towards the ones whose
//    Shorts get more views (stats.json, from src/stats.mjs), without ever dropping one for good.
//  - A game whose recording mode fails is skipped for the day (--skip) and noted in history.json.
import fs from 'node:fs';
import path from 'node:path';
import { args, games as allGames, log, readJson, writeJson, ROOT } from './util.mjs';
import { FORMATS } from './formats.mjs';
import { formatScores, learn } from './stats.mjs';

const DAY = 86400000;
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const hashOf = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const daysBetween = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);

export function pick({ date = today(), game: forceGame, format: forceFormat, skip = [] } = {}) {
  const history = readJson(path.join(ROOT, 'history.json'), { videos: [], skipped: [] });
  const videos = history.videos.filter((v) => v.date < date).sort((a, b) => a.date.localeCompare(b.date));
  const enabled = allGames().filter((g) => g.enabled !== false && !skip.includes(g.slug));
  if (!enabled.length) throw new Error('no game can be recorded today');
  const yesterday = videos.at(-1);
  const sunday = new Date(date + 'T12:00:00Z').getUTCDay() === 0;
  const seed = hashOf(date) % 100000 + 1;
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
    return finish({ date, format: 'montage', seed, games: chosen, shoot, round: null, why: 'Sunday: montage of the games least recently shown' });
  }

  // The round: games shown since the round began.
  const singles = videos.filter((v) => v.format !== 'montage' && v.game);
  const round = singles.length ? Math.max(...singles.map((v) => v.round ?? 1)) : 1;
  const done = new Set(singles.filter((v) => (v.round ?? 1) === round).map((v) => v.game));
  let open = enabled.filter((g) => !done.has(g.slug));
  let thisRound = round;
  if (!open.length) { open = enabled; thisRound = round + 1; }
  // In a round, the game shown longest ago goes first.
  const lastShown = (g) => singles.filter((v) => v.game === g.slug).map((v) => v.date).at(-1) ?? '0000';
  const order = [...open].sort((a, b) => lastShown(a).localeCompare(lastShown(b)) || (hashOf(a.slug + date) - hashOf(b.slug + date)));
  const g = forceGame ? enabled.find((x) => x.slug === forceGame) ?? (() => { throw new Error(`unknown game ${forceGame}`); })() : order[0];

  // Format: not yesterday's, not montage, the one this game had least, with a scene still free.
  const formats = Object.keys(FORMATS).filter((f) => f !== 'montage' && (g.formats ?? Object.keys(FORMATS)).includes(f));
  const used = (f) => singles.filter((v) => v.game === g.slug && v.format === f).length;
  const last = lastScene(g);
  const options = [];
  for (const f of forceFormat ? [forceFormat] : formats) {
    if (!forceFormat && yesterday && yesterday.format === f) continue;
    const scenes = [...Array(sceneCount(g)).keys()].filter((s) => !recent(g.slug, s, f) && (f !== 'fast-forward' || (g.record?.fastForward ?? [0]).includes(s)));
    if (scenes.length) options.push({ f, scenes });
  }
  if (!options.length) throw new Error(`no format + scene left for ${g.slug} within the 60-day rule`);
  // The format this game had least. Among equals the channel's numbers lean the draw: a format
  // whose Shorts get twice the usual views is twice as likely, one with half is half as likely
  // (never less than 0.5 or more than 2, and 1 while fewer than two of its videos have settled),
  // so no format is dropped for good on the strength of a few videos.
  const scores = formatScores(readJson(path.join(ROOT, 'stats.json'), null));
  const weight = (f) => (scores[f]?.n >= 2 ? Math.min(2, Math.max(0.5, scores[f].score)) : 1);
  const draw = (f) => -Math.log(1 - ((hashOf(f + date) % 9973) + 0.5) / 9973) / weight(f);
  options.sort((a, b) => used(a.f) - used(b.f) || draw(a.f) - draw(b.f));
  const { f, scenes } = options[0];
  const F = FORMATS[f];
  // The primary scene (the hook) is the one used longest ago; then others for variety.
  const byAge = [...scenes].sort((a, b) => last(a).localeCompare(last(b)) || a - b);
  const rest = [...Array(sceneCount(g)).keys()].filter((s) => s !== byAge[0]).sort((a, b) => last(a).localeCompare(last(b)) || a - b);
  const sceneList = [byAge[0], ...rest].slice(0, Math.min(F.scenes, sceneCount(g)));
  const shoot = sceneList.map((s, i) => ({ game: g.slug, scene: s, seed: seed + i, seconds: F.clipSeconds, timescale: F.timescale ?? 1, primary: i === 0 }));
  return finish({ date, format: f, seed, games: [g], shoot, round: thisRound, timescale: F.timescale, why: `round ${thisRound}: ${g.title} (shown ${lastShown(g) === '0000' ? 'never' : 'last on ' + lastShown(g)}), format ${f} (yesterday: ${yesterday?.format ?? 'none'}${scores[f]?.n >= 2 ? `; its Shorts get ${scores[f].score}x the usual views` : ''})` });
}

function finish(p) {
  const plan = {
    date: p.date, format: p.format, seed: p.seed, round: p.round, timescale: p.timescale, why: p.why,
    brief: FORMATS[p.format].brief, words: FORMATS[p.format].words,
    games: p.games.map((g) => ({ slug: g.slug, title: g.title, url: `https://playtoki.app/game/${g.slug}`, description: g.description, mood: g.mood, music: g.music, fit: g.record?.fit, video: g.video })),
    shoot: p.shoot,
  };
  // What the posted Shorts say so far (best and worst hooks, formats), for writing the script.
  const learned = learn(readJson(path.join(ROOT, 'stats.json'), null));
  if (learned) plan.learn = learned;
  return plan;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'pick.mjs') {
  const a = args();
  // One video a day: if today's is already done, there is nothing to do (unless --again).
  const date = a.date ?? today();
  const done = readJson(path.join(ROOT, 'history.json'), { videos: [] }).videos.find((v) => v.date === date && /^drive/.test(v.uploaded ?? ''));
  if (done && !a.again) { log(`today's video is already done (${done.title}, ${done.format}): nothing to do`); process.exit(3); }
  const plan = pick({ date, game: a.game, format: a.format, skip: a.skip ? String(a.skip).split(',') : [] });
  const dir = path.join(ROOT, 'runs', plan.date);
  fs.mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, 'plan.json'), plan);
  log(plan.why);
  log(`wrote ${path.relative(ROOT, dir)}/plan.json: ${plan.shoot.map((s) => `${s.game} scene ${s.scene}`).join(', ')}`);
}
