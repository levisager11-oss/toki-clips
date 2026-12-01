// Reads how the posted Shorts are doing (views, likes, comments, subscribers) from the YouTube
// Data API and writes stats.json, so the choice of format (src/pick.mjs) and the script (DAILY.md)
// can lean towards what works.
//   node src/stats.mjs            fetch and write stats.json (never fails the daily run)
//   node src/stats.mjs --show     print what stats.json says, without fetching
//
// The key is never in this repository: in the cloud environment a network secret for
// youtube.googleapis.com (header X-Goog-Api-Key) adds it to every request. Elsewhere, set
// YOUTUBE_API_KEY. The API only gives public numbers; how long people watch is not in it.
import path from 'node:path';
import { args, log, readJson, writeJson, ROOT } from './util.mjs';

const API = process.env.YOUTUBE_API_URL || 'https://youtube.googleapis.com/youtube/v3';
const FILE = path.join(ROOT, 'stats.json');
const DAY = 86400000;
/** A video's numbers count once it has had this many days in the feed. */
export const SETTLED_DAYS = 2;

async function get(what, params, fetchFn = fetch) {
  const headers = {};
  // In the cloud environment the proxy adds the key to requests that carry none.
  if (process.env.YOUTUBE_API_KEY) headers['X-Goog-Api-Key'] = process.env.YOUTUBE_API_KEY;
  const r = await fetchFn(`${API}/${what}?${new URLSearchParams(params)}`, { headers });
  if (!r.ok) throw new Error(`YouTube ${what} ${r.status}: ${(await r.text()).replace(/\s+/g, ' ').slice(0, 240)}`);
  return r.json();
}

const zurichDay = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
/** Words of a title or hook, for comparing: no hashtags, emoji, punctuation or case. */
export const norm = (s) => (s ?? '').toLowerCase().replace(/#\w+/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Every upload of the channel with its numbers, newest first. */
export async function fetchChannel(handle, fetchFn = fetch) {
  const ch = (await get('channels', { part: 'contentDetails,statistics', forHandle: '@' + handle.replace(/^@/, '') }, fetchFn)).items?.[0];
  if (!ch) throw new Error(`no YouTube channel with the handle @${handle}`);
  const uploads = ch.contentDetails.relatedPlaylists.uploads;
  const ids = [];
  for (let page = 0, token; page < 6; page++) {
    const d = await get('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '50', ...(token ? { pageToken: token } : {}) }, fetchFn);
    ids.push(...(d.items ?? []).map((i) => i.contentDetails.videoId));
    token = d.nextPageToken;
    if (!token) break;
  }
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const d = await get('videos', { part: 'snippet,statistics', id: ids.slice(i, i + 50).join(','), maxResults: '50' }, fetchFn);
    for (const v of d.items ?? []) videos.push({
      videoId: v.id, title: v.snippet.title, published: v.snippet.publishedAt,
      views: +(v.statistics.viewCount ?? 0), likes: +(v.statistics.likeCount ?? 0), comments: +(v.statistics.commentCount ?? 0),
    });
  }
  videos.sort((a, b) => b.published.localeCompare(a.published));
  return { subscribers: +(ch.statistics.subscriberCount ?? 0), views: +(ch.statistics.viewCount ?? 0), uploads: videos };
}

/**
 * Finds each video of history.json among the channel's uploads. The owner posts by hand, so the
 * pipeline does not know the YouTube id: the title written for the video decides, then its hook,
 * then the day it went up (the same day or up to three days later).
 */
export function match(history, uploads) {
  const free = new Set(uploads.map((u) => u.videoId));
  const take = (u, by) => { free.delete(u.videoId); return { ...u, matchedBy: by }; };
  const found = new Map();
  const day = (h, u) => (Date.parse(zurichDay(u.published)) - Date.parse(h.date)) / DAY;
  const passes = [
    ['title', (h, u) => h.youtube_title && norm(h.youtube_title) === norm(u.title)],
    ['hook', (h, u) => h.hook && norm(h.hook).length > 6 && norm(u.title).includes(norm(h.hook))],
    ['date', (h, u) => day(h, u) >= 0 && day(h, u) <= 3],
  ];
  for (const [by, test] of passes) {
    // Every pair that fits, the one posted soonest after its video's day first: so a video
    // that was never posted cannot take the upload of the day after it.
    const pairs = [];
    for (const h of history) if (!found.has(h.date)) for (const u of uploads) if (free.has(u.videoId) && test(h, u)) pairs.push({ h, u, d: Math.abs(day(h, u)) });
    pairs.sort((a, b) => a.d - b.d || a.h.date.localeCompare(b.h.date) || a.u.published.localeCompare(b.u.published));
    for (const { h, u } of pairs) if (!found.has(h.date) && free.has(u.videoId)) found.set(h.date, take(u, by));
  }
  return { found, unmatched: uploads.filter((u) => free.has(u.videoId)) };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };

/** Builds stats.json from history.json and the channel's uploads. */
export function build(history, channel, now = Date.now(), before = null) {
  const { found, unmatched } = match(history, channel.uploads);
  const videos = history.filter((h) => found.has(h.date)).map((h) => {
    const u = found.get(h.date);
    return {
      date: h.date, game: h.game ?? null, games: h.games ?? [], format: h.format ?? null, hook: h.hook ?? null, question: h.question ?? null,
      videoId: u.videoId, url: `https://youtube.com/shorts/${u.videoId}`, title: u.title, published: u.published, matchedBy: u.matchedBy,
      days: +((now - Date.parse(u.published)) / DAY).toFixed(1), views: u.views, likes: u.likes, comments: u.comments,
    };
  });
  // How a video did compared with the channel's usual: views against the median of the settled ones.
  const settled = videos.filter((v) => v.days >= SETTLED_DAYS);
  const usual = median(settled.map((v) => v.views));
  for (const v of videos) v.score = v.days >= SETTLED_DAYS && usual > 0 ? +(v.views / usual).toFixed(2) : null;
  const today = new Date(now).toISOString().slice(0, 10);
  const growth = [...(before?.growth ?? []).filter((g) => g.day !== today), { day: today, subscribers: channel.subscribers, views: channel.views }].slice(-120);
  return {
    fetched: new Date(now).toISOString(), channel: { subscribers: channel.subscribers, views: channel.views, uploads: channel.uploads.length },
    usualViews: usual, videos,
    unmatched: unmatched.map((u) => ({ videoId: u.videoId, title: u.title, published: u.published, views: u.views })),
    growth,
  };
}

/** Views of a format against the channel's usual (1 = as usual), with how many videos that rests on. */
export function formatScores(stats) {
  const by = {};
  for (const v of stats?.videos ?? []) if (v.format && v.score != null) (by[v.format] ??= []).push(v.score);
  return Object.fromEntries(Object.entries(by).map(([f, xs]) => [f, { n: xs.length, score: +median(xs).toFixed(2) }]));
}

/** What the script writer should know: the best and the worst so far. Null while there is too little to say. */
export function learn(stats, now = Date.now()) {
  if (!stats?.videos?.length || now - Date.parse(stats.fetched) > 4 * DAY) return null;
  const settled = stats.videos.filter((v) => v.score != null).sort((a, b) => b.views - a.views);
  if (settled.length < 4) return null;
  const row = (v) => ({ date: v.date, game: v.game ?? 'montage', format: v.format, hook: v.hook, question: v.question, views: v.views, likes: v.likes, comments: v.comments });
  const k = Math.min(3, Math.floor(settled.length / 2));
  return {
    fetched: stats.fetched, subscribers: stats.channel.subscribers, usualViews: stats.usualViews,
    best: settled.slice(0, k).map(row), worst: settled.slice(-k).map(row), formats: formatScores(stats),
    note: 'Views of the Shorts that have been up at least two days. A few videos say little: lean, do not copy.',
  };
}

export async function update() {
  const cfg = readJson(path.join(ROOT, 'config.json')).youtube ?? {};
  if (!cfg.handle) { log('no youtube.handle in config.json: nothing to fetch'); return null; }
  const history = readJson(path.join(ROOT, 'history.json'), { videos: [] }).videos;
  const channel = await fetchChannel(cfg.handle);
  const stats = build(history, channel, Date.now(), readJson(FILE, null));
  writeJson(FILE, stats);
  return stats;
}

function show(stats) {
  if (!stats) return log('no stats.json yet');
  log(`@ ${stats.fetched}: ${stats.channel.subscribers} subscribers, ${stats.channel.uploads} uploads, usual views ${stats.usualViews}`);
  for (const v of stats.videos) log(`  ${v.date} ${(v.game ?? 'montage').padEnd(12)} ${(v.format ?? '-').padEnd(15)} ${String(v.views).padStart(7)} views ${String(v.likes).padStart(4)} likes ${String(v.comments).padStart(3)} comments  ${v.score ?? 'new'}  "${v.hook ?? ''}" (${v.matchedBy})`);
  if (stats.unmatched.length) log(`  not from toki-clips: ${stats.unmatched.map((u) => `"${u.title}"`).join(', ')}`);
  log(`  formats: ${JSON.stringify(formatScores(stats))}`);
}

if (process.argv[1] && path.basename(process.argv[1]) === 'stats.mjs') {
  const a = args();
  if (a.show) { show(readJson(FILE, null)); process.exit(0); }
  // The numbers are a help, not a need: without them the day's video is made as before.
  update().then((s) => { show(s); process.exit(0); }, (e) => {
    log(`could not read the YouTube numbers: ${e.message}`);
    if (/40[13]/.test(e.message)) log('the key is missing or not allowed: see "Keys and settings" in README.md');
    process.exit(0);
  });
}
