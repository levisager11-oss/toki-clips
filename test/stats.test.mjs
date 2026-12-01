// Matching the channel's uploads to history.json, and what is learned from the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, fetchChannel, formatScores, learn, match, norm } from '../src/stats.mjs';
import { pick } from '../src/pick.mjs';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const history = [
  { date: '2026-11-28', game: 'blocktown', format: null, hook: 'WATCH IT GROW' },
  { date: '2026-11-30', game: 'dos', format: 'best-moments', hook: 'THIS CARD GAME\nFIGHTS BACK', youtube_title: 'This card game fights back 🃏 #Shorts' },
  { date: '2026-12-01', game: 'localhost', format: 'three-reasons', hook: 'FROM BEDROOM TO THE SUN', youtube_title: 'From a bedroom server to the sun ☀️ #Shorts' },
  { date: '2026-12-02', game: 'marble-yard', format: 'best-moments', hook: 'I BUILT A MARBLE RACE GAME', question: 'What would you build?', youtube_title: 'I built a marble race game #Shorts' },
  { date: '2026-12-09', game: 'apex', format: 'hook-voiceover', hook: 'LAST TO FIRST', youtube_title: 'Last to first #Shorts' },
];
const up = (videoId, title, published, views, likes = 0, comments = 0) => ({ videoId, title, published, views, likes, comments });
const uploads = [
  up('e', 'Last to first #Shorts', '2026-12-09T15:00:00Z', 40),
  up('x', 'A trailer the owner cut by hand', '2026-12-05T10:00:00Z', 900),
  up('d', 'I built a marble race game #shorts', '2026-12-02T16:00:00Z', 4000, 120, 14),
  up('c', 'From a bedroom server to the sun #Shorts', '2026-12-02T08:00:00Z', 1000, 20, 1),
  up('b', 'THIS CARD GAME FIGHTS BACK 🃏', '2026-11-30T17:00:00Z', 500, 9, 0),
  up('a', 'Blocktown', '2026-11-28T18:30:00Z', 300, 4, 0),
];

test('uploads are matched by title, then hook, then day', () => {
  const { found, unmatched } = match(history, uploads);
  assert.deepEqual(history.map((h) => [found.get(h.date)?.videoId, found.get(h.date)?.matchedBy]), [['a', 'date'], ['b', 'title'], ['c', 'title'], ['d', 'title'], ['e', 'title']]);
  assert.deepEqual(unmatched.map((u) => u.videoId), ['x']);
  assert.equal(norm('This card game fights back 🃏 #Shorts'), 'this card game fights back');
});

test('a video that was never posted does not take the upload of the day after', () => {
  const h = [{ date: '2026-11-10', hook: 'ONE' }, { date: '2026-11-11', hook: 'TWO' }];
  const only = match(h, [up('u2', 'Something else', '2026-11-11T15:00:00Z', 1)]);
  assert.equal(only.found.get('2026-11-10'), undefined);
  assert.equal(only.found.get('2026-11-11').videoId, 'u2');
  const late = match(h, [up('u1', 'First', '2026-11-12T09:00:00Z', 1), up('u2', 'Second', '2026-11-11T15:00:00Z', 1)]);
  assert.deepEqual([late.found.get('2026-11-10').videoId, late.found.get('2026-11-11').videoId], ['u1', 'u2']);
});

test('a video counts once it has been up two days', () => {
  const s = build(history, { subscribers: 12, views: 6000, uploads }, NOW);
  assert.equal(s.usualViews, 750); // median of 300, 500, 1000, 4000
  assert.equal(s.videos.find((v) => v.videoId === 'd').score, 5.33);
  assert.equal(s.videos.find((v) => v.videoId === 'e').score, null); // one day old
  assert.deepEqual(formatScores(s), { 'best-moments': { n: 2, score: 3 }, 'three-reasons': { n: 1, score: 1.33 } });
  assert.deepEqual(s.growth, [{ day: '2026-12-10', subscribers: 12, views: 6000 }]);
  const l = learn(s, NOW);
  assert.equal(l.best[0].hook, 'I BUILT A MARBLE RACE GAME');
  assert.equal(l.worst.at(-1).game, 'blocktown');
  // Old numbers teach nothing.
  assert.equal(learn(s, NOW + 5 * 86400000), null);
});

test('the channel is read page by page', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    const u = new URL(url); calls.push(u.pathname.split('/').pop() + '?' + (u.searchParams.get('pageToken') ?? ''));
    const what = u.pathname.split('/').pop();
    const json = what === 'channels' ? { items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU1' } }, statistics: { subscriberCount: '7', viewCount: '99' } }] }
      : what === 'playlistItems' ? (u.searchParams.get('pageToken') ? { items: [{ contentDetails: { videoId: 'b' } }] } : { items: [{ contentDetails: { videoId: 'a' } }], nextPageToken: 'p2' })
      : { items: u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { title: 'T ' + id, publishedAt: id === 'a' ? '2026-12-01T10:00:00Z' : '2026-12-02T10:00:00Z' }, statistics: { viewCount: '5', likeCount: '1' } })) };
    return { ok: true, json: async () => json };
  };
  const ch = await fetchChannel('@playtokiapp', fetchFn);
  assert.deepEqual(calls, ['channels?', 'playlistItems?', 'playlistItems?p2', 'videos?']);
  assert.equal(ch.subscribers, 7);
  assert.deepEqual(ch.uploads.map((v) => [v.videoId, v.views, v.comments]), [['b', 5, 0], ['a', 5, 0]]);
});

test('the rotation still holds: no format twice in a row, every game once a round', () => {
  const date = '2026-12-02';
  const before = JSON.parse(fs.readFileSync(new URL('../history.json', import.meta.url), 'utf8')).videos.filter((v) => v.date < date);
  const p = pick({ date });
  assert.notEqual(p.format, before.at(-1).format);
  assert.ok(!before.some((v) => v.game === p.games[0].slug), `${p.games[0].slug} was shown before every game had its turn`);
});
