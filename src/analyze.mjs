// Scores every published Short and compares games, formats, slots, publish times, hooks and the
// arms of the experiments in playbook.json. Read by the daily optimizer run (OPTIMIZER.md).
//   node src/analyze.mjs            writes data/report.json and data/report.md, prints the .md
//
// Inputs (all in the repository, written by the optimizer run):
//   data/snapshots/<date>/yt_shorts.csv   the dashboard's YouTube Shorts table as it was that day
//                                          (values since published; one file a day, so a video can
//                                          be compared at the same age as the others)
//   data/snapshots/<date>/followers.csv   date,platform,followers
//   data/snapshots/<date>/daily.csv       date,visitors,page_views,partial_day,from_youtube,from_x
//                                          (Toki visitors a day; from_* = visitors referred by YouTube / X)
//   data/plans/<date>_youtube-plan.json   publish times the upload task chose
//   history.json, playbook.json
//
// The score is a weighted mean of percentile ranks (0 = worst, 1 = best of the compared Shorts) of
// views, stayed to watch, the share of the video watched, subscribers per 1,000 views and
// engagement (likes + comments + shares per view): playbook.json → score.weights. Views are YouTube
// Studio's "48 hour views" where the table has them (the same age for every Short); otherwise the
// snapshot closest to 48 hours after publishing (at least 40 hours); a day whose 48-hour column is
// impossible for any Short (see impossible48) uses the snapshots for every Short. ret_* are the audience
// retention curve (% of views still watching at 1 s, 3 s, half-way and the end; over 100 % means
// rewatches): diagnostics for the hook (ret_3s) and the middle (ret_mid), not part of the score.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJson, writeJson, log } from './util.mjs';
import { loadPlaybook, creditsPerVideo, blockArm, BOUNDS } from './playbook.mjs';

const DATA = path.join(ROOT, 'data');
const HOUR = 3600000;
const ZURICH_OFFSET = 1; // hours; winter time. An hour off in summer does not matter for 48 h windows.
const SNAPSHOT_HOUR = 11.5; // the dashboard refresh runs at 11:30 Zurich

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x !== ''));
  return (body ?? []).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

const num = (x) => (x === '' || x == null || isNaN(+x) ? null : +x);
const zurich = (date, hhmm) => { const [h, m] = (hhmm ?? '18:00').split(':').map(Number); return Date.parse(`${date}T00:00:00Z`) + ((h + m / 60) - ZURICH_OFFSET) * HOUR; };
const clean = (t) => (t ?? '').replace(/\s*#Shorts\s*$/i, '').trim().toLowerCase();

function snapshots() {
  const dir = path.join(DATA, 'snapshots');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().map((d) => {
    const f = path.join(dir, d, 'yt_shorts.csv');
    return fs.existsSync(f) ? { date: d, at: zurich(d, '11:30'), rows: parseCsv(fs.readFileSync(f, 'utf8')) } : null;
  }).filter(Boolean);
}

function plans() {
  const dir = path.join(DATA, 'plans');
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const p = readJson(path.join(dir, f), {});
    for (const v of p.videos ?? []) if (v.video_id) out[v.video_id] = v;
  }
  return out;
}

/** True when a "48 hour views" count cannot be right: above today's views, or below the views of a
 *  snapshot taken before the Short was 48 hours old. YouTube sometimes takes views back (282 -> 248 in a day, Dec 2026),
 *  so an early snapshot only counts up to the views of today. 5 % + 5 views slack. */
export function impossible48(v48, viewsNow, snaps = []) {
  if (v48 == null) return false;
  const more = (v) => v != null && v > v48 * 1.05 + 5;
  if (viewsNow != null && v48 > viewsNow * 1.05 + 5) return true;
  return snaps.some((s) => s.age <= 48 && s.views != null && more(Math.min(s.views, viewsNow ?? s.views)));
}

export function hookStyle(h) {
  const t = (h ?? '').replace(/\n/g, ' ').trim().toUpperCase();
  if (!t) return 'none';
  if (t.endsWith('?')) return 'question';
  if (/^(I |I'M |I'VE |MY |WE )/.test(t)) return 'first-person';
  if (/\d/.test(t)) return 'number';
  return 'statement';
}
const lengthBucket = (s) => (s == null ? 'unknown' : s < 17 ? '<17s' : s <= 20 ? '17-20s' : '>20s');
const openingBucket = (m) => (m == null ? null : m < 6 ? 'calm (under 6)' : m <= 12 ? 'medium (6-12)' : 'lively (over 12)');
/** Which game a Short counts for. A montage or a showpiece shows several games and wins or loses by its own making (the first
 *  two showpieces, Dec 2026: stayed 16 and 13 %), so it has its own line and does not move the weight of its lead game. */
export const gameGroup = (s) => (['montage', 'showpiece'].includes(s.format) ? `(${s.format})` : s.game);
const hourBucket = (t) => (t ? `${t.slice(0, 2)}:00` : 'unknown');
const hasEmoji = (t) => /\p{Extended_Pictographic}/u.test(t ?? '');

function rank(values) {
  // percentile ranks with ties averaged: 0 = lowest, 1 = highest
  const idx = values.map((v, i) => [v, i]).filter(([v]) => v != null).sort((a, b) => a[0] - b[0]);
  const out = values.map(() => null);
  const n = idx.length;
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
    const r = n === 1 ? 0.5 : ((i + j) / 2) / (n - 1);
    for (let k = i; k <= j; k++) out[idx[k][1]] = r;
    i = j + 1;
  }
  return out;
}

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }

/** Probability that each arm has the best mean score (bootstrap). Arms that draw level share the point: days without a visitor are often equal. */
export function pBest(arms, iterations = 4000) {
  const names = Object.keys(arms).filter((a) => arms[a].length);
  const wins = Object.fromEntries(names.map((a) => [a, 0]));
  if (names.length < 2) return wins;
  const r = rng(42);
  for (let it = 0; it < iterations; it++) {
    let best = [], bestV = -1;
    for (const a of names) {
      const xs = arms[a]; let s = 0;
      for (let i = 0; i < xs.length; i++) s += xs[Math.floor(r() * xs.length)];
      const m = s / xs.length;
      if (m > bestV) { bestV = m; best = [a]; } else if (m === bestV) best.push(a);
    }
    for (const a of best) wins[a] += 1 / best.length;
  }
  for (const a of names) wins[a] = +(wins[a] / iterations).toFixed(2);
  return wins;
}

/** YouTube shows a new long video around by itself in its first days (19 Dec 2026: +345, +576, +153, then +2 views a day). */
const LONG_LAUNCH_DAYS = 5;

/**
 * Views the long videos gained between two daily snapshots, without those still in their launch days:
 * that wave would be counted for whichever arm runs in the week a new one comes out.
 * null when there is no next snapshot or no long video old enough.
 */
export function longGain(rows, nextRows, date) {
  if (!nextRows) return null;
  const next = Object.fromEntries(nextRows.map((r) => [r.video_id, num(r.views)]));
  const settled = rows.filter((r) => r.video_id && num(r.length_s) > 65 && Date.parse(date) - Date.parse(r.published) >= LONG_LAUNCH_DAYS * 864e5);
  return settled.length ? settled.reduce((x, r) => { const v = num(r.views) ?? 0; return x + Math.max(0, (next[r.video_id] ?? v) - v); }, 0) : null;
}

/**
 * An experiment about visits to playtoki.app ("measure": "visits"). Its arms take turns in blocks of
 * days, because visits are known per day and not per video. The first day of each block is left out:
 * most of its visitors still come from the arm before.
 * @param days  [{ date, visitors, from_youtube, long_gain }], full days only (long_gain: see longGain)
 */
export function visitsByArm(e, days) {
  const arms = Object.fromEntries(Object.keys(e.arms).map((a) => [a, { days: 0, blocks: new Set(), youtube: [], visitors: [], long: [] }]));
  for (const d of days) {
    const b = blockArm(e, d.date);
    if (!b || (e.ended && d.date > e.ended)) continue;
    const a = arms[b.arm];
    if (b.dayOfBlock === e.blockDays - 1) a.blocks.add(b.block);
    if (b.dayOfBlock === 0 || d.from_youtube == null) continue;
    a.days++; a.youtube.push(d.from_youtube);
    if (d.visitors != null) a.visitors.push(d.visitors);
    if (d.long_gain != null) a.long.push(d.long_gain);
  }
  const sum = (xs) => xs.reduce((x, y) => x + y, 0), mean = (xs) => (xs.length ? +(sum(xs) / xs.length).toFixed(2) : null);
  const out = Object.fromEntries(Object.entries(arms).map(([k, a]) => [k, { days: a.days, blocks: a.blocks.size, youtubeVisitors: sum(a.youtube), youtubePerDay: mean(a.youtube), visitorsPerDay: mean(a.visitors), longViewsPerDay: mean(a.long) }]));
  const p = pBest(Object.fromEntries(Object.entries(arms).map(([k, a]) => [k, a.youtube])));
  const total = sum(Object.values(out).map((a) => a.youtubeVisitors)), leader = Object.entries(p).sort((x, y) => y[1] - x[1])[0];
  const blocks = Math.min(...Object.values(out).map((a) => a.blocks));
  let verdict = 'collecting';
  // Under 10 visitors in all, a "winner" is one or two people: never call it.
  if (blocks >= e.minBlocks && total >= 10 && leader?.[1] >= 0.8) verdict = `winner: ${leader[0]} (${Math.round(leader[1] * 100)} % likely best)`;
  else if (blocks >= e.minBlocks) verdict = total < 10 ? `too few visitors to tell (${total}): stop it, keep the default, test something bigger` : 'no clear difference: stop it, keep the simpler or cheaper arm';
  return { arms: out, pBest: p, verdict };
}

export function analyze({ now = Date.now() } = {}) {
  const pb = loadPlaybook();
  const history = readJson(path.join(ROOT, 'history.json'), { videos: [] });
  const snaps = snapshots();
  const planBy = plans();
  if (!snaps.length) throw new Error('no snapshots in data/snapshots: the optimizer run saves one a day');
  const latest = snaps.at(-1);

  // The weekly long videos (long.json) stand in the same table; they are another thing and never scored with the Shorts.
  const longs = latest.rows.filter((r) => r.video_id && num(r.length_s) > 65).map((r) => ({ published: r.published, title: r.title, length: num(r.length_s), views: num(r.views), avg_view: num(r.avg_view_s), likes: num(r.likes), comments: num(r.comments), subs: num(r.subs_gained) }));
  // One record per Short, from the newest snapshot, matched to its history entry. Built twice when
  // the first pass finds an impossible 48-hour count: the second pass ignores that column.
  const build = (ignore48) => latest.rows.filter((r) => r.video_id && !(num(r.length_s) > 65)).map((r) => {
    const near = (v) => Math.abs(Date.parse(v.date) - Date.parse(r.published)) <= 86400000;
    const h = history.videos.find((v) => near(v) && (r.game ? v.game === r.game : v.format === 'montage'))
      ?? history.videos.find((v) => clean(v.youtube_title) === clean(r.title));
    const plan = planBy[r.video_id];
    const publishTime = plan?.publish_at?.slice(11, 16) ?? h?.publish_time ?? null;
    const publishedAt = zurich(r.published, publishTime ?? '18:00');
    // The snapshot closest to 48 h after publishing, at least 40 h.
    let pickSnap = null, pickAge = null;
    for (const s of snaps) {
      const row = s.rows.find((x) => x.video_id === r.video_id);
      const age = (s.at - publishedAt) / HOUR;
      if (!row || age < 40) continue;
      if (pickSnap == null || Math.abs(age - 48) < Math.abs(pickAge - 48)) { pickSnap = row; pickAge = age; }
    }
    const ageNow = (latest.at - publishedAt) / HOUR;
    const v48 = num(r.views_48h);
    // A 48-hour count is impossible when it is higher than the views now, or lower than a snapshot
    // taken before the Short was 48 hours old and YouTube did not take those views back since. One such row means the
    // dashboard read the column wrongly that day: then the whole column is ignored (below).
    const early = snaps.map((s) => ({ age: (s.at - publishedAt) / HOUR, views: num(s.rows.find((x) => x.video_id === r.video_id)?.views) }));
    const v48bad = impossible48(v48, num(r.views), early);
    const mature48 = v48 != null && ageNow >= 48 && !ignore48;
    const src = pickSnap ?? r;
    const views = mature48 ? v48 : num(src.views), length = num(src.length_s) ?? h?.length ?? null, avg = num(src.avg_view_s);
    const likes = num(src.likes) ?? 0, comments = num(src.comments) ?? 0, shares = num(src.shares) ?? 0, subs = num(src.subs_gained);
    return {
      video_id: r.video_id, published: r.published, title: r.title, game: r.game || (h?.format === 'montage' ? '(montage)' : h?.game ?? null),
      format: h?.format ?? null, slot: h?.slot ?? plan?.slot ?? null, hook: h?.hook ?? null, hook_style: hookStyle(h?.hook),
      question: h?.question ?? null, publish_time: publishTime, made_by: h ? (h.format ? 'pipeline' : 'early') : 'unknown',
      experiments: h?.experiments ?? [], voice: h?.voice ?? null, playbook_version: h?.playbook_version ?? null,
      opening_motion: h?.opening?.motion ?? null, length, length_bucket: lengthBucket(length), title_emoji: hasEmoji(r.title), title_question: /\?/.test(r.title),
      mature: mature48 || pickSnap != null, age_hours: Math.round(mature48 ? 48 : pickSnap ? pickAge : ageNow), views_48h: v48,
      ret_1s: num(r.ret_1s), ret_3s: num(r.ret_3s), ret_mid: num(r.ret_mid), ret_end: num(r.ret_end),
      views, stayed: num(src.stayed_pct), viewthrough: avg != null && length ? Math.min(avg / length, 1.5) : null,
      subs_per_1k: views && subs != null ? (subs / views) * 1000 : null, engagement: views ? (likes + comments + shares) / views : null,
      subs, likes, comments, shares, now_views: num(r.views), v48bad,
    };
  });
  let shorts = build(false);
  const bad48 = shorts.filter((s) => s.v48bad).map((s) => s.title);
  if (bad48.length) shorts = build(true);

  // Score the mature Shorts of the last 60 days against each other.
  const pool = shorts.filter((s) => s.mature && (now - Date.parse(s.published)) / 86400000 <= 60);
  const W = { views: 0.35, stayed: 0.25, viewthrough: 0.15, subs: 0.15, engagement: 0.10, ...(pb.score?.weights ?? {}) };
  const ranks = Object.fromEntries(Object.keys(W).map((k) => [k, rank(pool.map((s) => (k === 'views' ? (s.views ? Math.log(s.views) : null) : k === 'subs' ? s.subs_per_1k : s[k])))]));
  pool.forEach((s, i) => {
    let sum = 0, w = 0;
    for (const k of Object.keys(W)) if (ranks[k][i] != null) { sum += ranks[k][i] * W[k]; w += W[k]; }
    s.score = w ? +(sum / w).toFixed(3) : null;
  });

  const K = 2; // pseudo-videos at the average (0.5): a group with one lucky Short does not win
  const group = (key) => {
    const g = {};
    for (const s of pool) { const k = typeof key === 'function' ? key(s) : s[key]; if (k == null) continue; (g[k] ??= []).push(s); }
    return Object.fromEntries(Object.entries(g).map(([k, xs]) => {
      const m = (f) => { const v = xs.map(f).filter((x) => x != null); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3) : null; };
      return [k, { n: xs.length, score: m((s) => s.score), shrunk: +((xs.reduce((a, s) => a + s.score, 0) + K * 0.5) / (xs.length + K)).toFixed(3), views: Math.round(m((s) => s.views)), stayed: m((s) => s.stayed), viewthrough: m((s) => s.viewthrough), ret_3s: m((s) => s.ret_3s), ret_mid: m((s) => s.ret_mid) }];
    }).sort((a, b) => b[1].shrunk - a[1].shrunk));
  };
  const toWeight = (shrunk, lo, hi) => +Math.min(hi, Math.max(lo, 2 ** ((shrunk - 0.5) / 0.15))).toFixed(2);

  const byGame = group(gameGroup);
  const byFormat = group('format');
  const suggested = {
    gameWeights: Object.fromEntries(Object.entries(byGame).filter(([g]) => !g.startsWith('(') && g !== 'null').map(([g, x]) => [g, toWeight(x.shrunk, BOUNDS.gameWeight[0] + 0.15, 2.5)])),
    formatWeights: Object.fromEntries(Object.entries(byFormat).filter(([f]) => f !== 'montage').map(([f, x]) => [f, toWeight(x.shrunk, 0.3, 2)])),
  };

  // Visits per full day, and the views the long videos past their launch days gained from that day's snapshot to the next.
  const visitDays = (() => {
    const file = path.join(DATA, 'snapshots', latest.date, 'daily.csv');
    return (fs.existsSync(file) ? parseCsv(fs.readFileSync(file, 'utf8')) : []).filter((r) => r.partial_day !== 'yes').map((r) => {
      const i = snaps.findIndex((s) => s.date === r.date), gain = i >= 0 ? longGain(snaps[i].rows, snaps[i + 1]?.rows, r.date) : null;
      return { date: r.date, visitors: num(r.visitors), from_youtube: num(r.from_youtube), long_gain: gain };
    });
  })();

  // Experiments.
  const experiments = (pb.experiments ?? []).map((e) => {
    const arms = Object.fromEntries(Object.keys(e.arms).map((a) => [a, []]));
    const ret = Object.fromEntries(Object.keys(e.arms).map((a) => [a, { ret_3s: [], ret_mid: [] }]));
    const pending = Object.fromEntries(Object.keys(e.arms).map((a) => [a, 0]));
    for (const s of shorts) for (const x of s.experiments) if (x.id === e.id && x.arm in arms) {
      if (s.score != null) arms[x.arm].push(s.score); else pending[x.arm]++;
      if (s.ret_3s != null) ret[x.arm].ret_3s.push(s.ret_3s);
      if (s.ret_mid != null) ret[x.arm].ret_mid.push(s.ret_mid);
    }
    const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
    const retention = Object.fromEntries(Object.entries(ret).map(([a, r]) => [a, { ret_3s: avg(r.ret_3s), ret_mid: avg(r.ret_mid) }]));
    const p = pBest(arms);
    const n = Object.fromEntries(Object.entries(arms).map(([a, xs]) => [a, xs.length]));
    const mean = Object.fromEntries(Object.entries(arms).map(([a, xs]) => [a, xs.length ? +(xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(3) : null]));
    const enough = Object.values(n).every((x) => x >= e.minPerArm);
    const leader = Object.entries(p).sort((a, b) => b[1] - a[1])[0];
    let verdict = 'collecting';
    if (enough && leader && leader[1] >= 0.8) verdict = `winner: ${leader[0]} (${Math.round(leader[1] * 100)} % likely best)`;
    else if (Object.values(n).every((x) => x >= 2 * e.minPerArm)) verdict = 'no clear difference: stop it, keep the simpler or cheaper arm';
    if (e.measure === 'visits') { const visits = visitsByArm(e, visitDays); return { id: e.id, knob: e.knob, measure: 'visits', status: e.status, started: e.started, n, pending, mean, retention, visits: visits.arms, pBest: visits.pBest, verdict: visits.verdict }; }
    return { id: e.id, knob: e.knob, status: e.status, started: e.started, n, pending, mean, pBest: p, retention, verdict };
  });

  // Budget and reach over time.
  const cpv = Math.round(creditsPerVideo(history));
  const cfg = readJson(path.join(ROOT, 'config.json')).budget;
  const budget = { creditsPerVideo: cpv, perMonth: Object.fromEntries([1, 2, 3].map((n) => [n, { credits: cpv * n * 31, ok: cpv * n * 31 <= cfg.planCredits * 0.95 }])), planCredits: cfg.planCredits };
  const week = (d) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
  const byWeek = group((s) => week(s.published));
  const followersFile = path.join(DATA, 'snapshots', latest.date, 'followers.csv');
  const subscribers = fs.existsSync(followersFile) ? parseCsv(fs.readFileSync(followersFile, 'utf8')).filter((r) => r.platform === 'YouTube').map((r) => ({ date: r.date, followers: +r.followers })) : [];

  // Visitors on playtoki.app that YouTube and X sent, per day, and YouTube visitors per 1,000 views.
  const dailyFile = path.join(DATA, 'snapshots', latest.date, 'daily.csv');
  const daily = fs.existsSync(dailyFile) ? parseCsv(fs.readFileSync(dailyFile, 'utf8')).map((r) => ({ date: r.date, visitors: num(r.visitors), from_youtube: num(r.from_youtube), from_x: num(r.from_x), partial: r.partial_day === 'yes' })) : [];
  const full = daily.filter((d) => !d.partial).slice(-7);
  const weekBefore = daily.filter((d) => !d.partial).slice(-14, -7), total = (ds) => (ds.length === 7 ? ds.reduce((a, d) => a + (d.visitors ?? 0), 0) : null);
  const ytVisits = full.reduce((a, d) => a + (d.from_youtube ?? 0), 0);
  const first = full[0]?.date, last = full.at(-1)?.date;
  const viewsInWindow = shorts.filter((s) => first && s.published >= first && s.published <= last).reduce((a, s) => a + (s.now_views ?? 0), 0);
  const traffic = {
    days: daily.slice(-14),
    window: first ? `${first} – ${last}` : null,
    visitors7d: total(full), visitorsBefore: total(weekBefore),
    youtubeVisitors7d: full.some((d) => d.from_youtube != null) ? ytVisits : null,
    xVisitors7d: full.some((d) => d.from_x != null) ? full.reduce((a, d) => a + (d.from_x ?? 0), 0) : null,
    youtubeVisitorsPer1000Views: full.some((d) => d.from_youtube != null) && viewsInWindow ? +((ytVisits / viewsInWindow) * 1000).toFixed(1) : null,
  };

  const report = {
    generated: new Date(now).toISOString(), latestSnapshot: latest.date, snapshots: snaps.length, playbookVersion: pb.version,
    weights: W, matured: pool.length, provisional: shorts.filter((s) => !s.mature).map((s) => ({ title: s.title, age_hours: s.age_hours, views: s.views, stayed: s.stayed })),
    shorts: shorts.sort((a, b) => b.published.localeCompare(a.published) || (a.slot ?? 1) - (b.slot ?? 1)),
    byGame, byFormat, bySlot: group('slot'), byPublishHour: group((s) => hourBucket(s.publish_time)), byHookStyle: group('hook_style'), byOpening: group((s) => openingBucket(s.opening_motion)),
    byLength: group('length_bucket'), byTitleQuestion: group((s) => (s.title_question ? 'question in title' : 'no question')),
    byTitleEmoji: group((s) => (s.title_emoji ? 'emoji' : 'no emoji')), byVoice: group('voice'), byWeek,
    experiments, suggested, budget, subscribers, traffic, longs, ignored48: bad48,
    unmatched: shorts.filter((s) => s.made_by === 'unknown').map((s) => s.title),
  };
  return report;
}

function markdown(r) {
  const t = (obj, cols = ['n', 'score', 'shrunk', 'views', 'stayed', 'viewthrough', 'ret_3s', 'ret_mid']) =>
    ['| | ' + cols.join(' | ') + ' |', '|' + '---|'.repeat(cols.length + 1), ...Object.entries(obj).map(([k, v]) => `| ${k} | ${cols.map((c) => v[c] ?? '').join(' | ')} |`)].join('\n');
  const L = [];
  L.push(`# Shorts report ${r.latestSnapshot}`, '', `${r.matured} Shorts scored (≥40 h old), ${r.provisional.length} still too young. Score = percentile mix ${JSON.stringify(r.weights)}. "shrunk" pulls small groups toward 0.5.`, '');
  if (r.ignored48?.length) L.push(`**48-hour views ignored today:** the newest snapshot's views_48h is impossible for ${r.ignored48.length} Short(s) (higher than the views now, or lower than an earlier snapshot taken before 48 hours): ${r.ignored48.join('; ')}. Views below are the snapshot closest to 48 hours instead.`, '');
  L.push('## Shorts', '', 'views = 48-hour views where YouTube shows them. ret = % of views still watching at 3 s / half-way / the end (rewatches can push it over 100 %).', '');
  L.push('| published | slot | game | format | hook style | time | len | age h | views | stayed | watched | ret 3s / mid / end | subs | score |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of r.shorts) L.push(`| ${s.published} | ${s.slot ?? ''} | ${s.game ?? ''} | ${s.format ?? ''} | ${s.hook_style} | ${s.publish_time ?? ''} | ${s.length ?? ''} | ${s.age_hours}${s.mature ? '' : ' (young)'} | ${s.views ?? ''} | ${s.stayed ?? ''} | ${s.viewthrough != null ? Math.round(s.viewthrough * 100) + ' %' : ''} | ${s.ret_3s != null ? `${s.ret_3s} / ${s.ret_mid ?? '?'} / ${s.ret_end ?? '?'}` : ''} | ${s.subs ?? ''} | ${s.score ?? ''} |`);
  for (const [name, key] of [['Games', 'byGame'], ['Formats', 'byFormat'], ['Slot of the day', 'bySlot'], ['Publish hour', 'byPublishHour'], ['Hook style', 'byHookStyle'], ['Movement in the opening second', 'byOpening'], ['Length', 'byLength'], ['Question in title', 'byTitleQuestion'], ['Emoji in title', 'byTitleEmoji'], ['Voice', 'byVoice'], ['Week', 'byWeek']]) L.push('', `## ${name}`, '', t(r[key]));
  L.push('', '## Experiments', '');
  for (const e of r.experiments) L.push(`- **${e.id}** (${e.knob}, ${e.status}, since ${e.started}): n ${JSON.stringify(e.n)}, waiting ${JSON.stringify(e.pending)}, mean ${JSON.stringify(e.mean)}, P(best) ${JSON.stringify(e.pBest)}, retention ${JSON.stringify(e.retention)}${e.visits ? `, VISITS (this decides) ${JSON.stringify(e.visits)}` : ''} → ${e.verdict}`);
  if (!r.experiments.length) L.push('- none');
  L.push('', '## Suggested weights (from shrunk scores)', '', `games: ${JSON.stringify(r.suggested.gameWeights)}`, '', `formats: ${JSON.stringify(r.suggested.formatWeights)}`);
  L.push('', '## Traffic to playtoki.app', '');
  const tr = r.traffic;
  if (tr.days.length) {
    L.push(`Last 7 full days (${tr.window}): ${tr.visitors7d ?? '?'} visitors in all (7 days before: ${tr.visitorsBefore ?? '?'}), ${tr.youtubeVisitors7d ?? '?'} visitors from YouTube, ${tr.xVisitors7d ?? '?'} from X; ${tr.youtubeVisitorsPer1000Views ?? '?'} YouTube visitors per 1,000 views of the Shorts published in those days.`, '');
    L.push('| date | visitors | from YouTube | from X |', '|---|---|---|---|', ...tr.days.map((d) => `| ${d.date}${d.partial ? ' (today)' : ''} | ${d.visitors ?? ''} | ${d.from_youtube ?? ''} | ${d.from_x ?? ''} |`));
  } else L.push('No daily.csv in the newest snapshot.');
  if (r.longs.length) L.push('', '## Long videos (the bridge from the Shorts to the site)', '', '| published | title | length | views | average view | likes | comments | subs |', '|---|---|---|---|---|---|---|---|', ...r.longs.map((l) => `| ${l.published} | ${l.title} | ${l.length} s | ${l.views ?? ''} | ${l.avg_view ?? ''} s | ${l.likes ?? ''} | ${l.comments ?? ''} | ${l.subs ?? ''} |`));
  L.push('', '## Budget', '', `~${r.budget.creditsPerVideo} credits a video; a month at 1/2/3 a day: ${[1, 2, 3].map((n) => `${r.budget.perMonth[n].credits}${r.budget.perMonth[n].ok ? '' : ' (too much)'}`).join(' / ')} of ${r.budget.planCredits}`);
  if (r.subscribers.length) L.push('', `YouTube subscribers: ${r.subscribers.slice(-8).map((s) => `${s.date} ${s.followers}`).join(', ')}`);
  if (r.unmatched.length) L.push('', `Not matched to history.json: ${r.unmatched.join('; ')}`);
  return L.join('\n') + '\n';
}

if (process.argv[1] && path.basename(process.argv[1]) === 'analyze.mjs') {
  const r = analyze();
  fs.mkdirSync(DATA, { recursive: true });
  writeJson(path.join(DATA, 'report.json'), r);
  const md = markdown(r);
  fs.writeFileSync(path.join(DATA, 'report.md'), md);
  process.stdout.write(md);
  log(`wrote data/report.json and data/report.md`);
}
