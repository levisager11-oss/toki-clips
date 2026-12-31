// Experiments about visits to playtoki.app, and waiting for the drawing kit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { longGain, pBest, visitsByArm } from '../src/analyze.mjs';
import { assignArms, blockArm, check, loadPlaybook } from '../src/playbook.mjs';
import { pick, hasLongVideo } from '../src/pick.mjs';
import { waitForKit } from '../src/showpiece.mjs';

const e = { id: 'cta', knob: 'cta', measure: 'visits', blockDays: 4, minBlocks: 3, minPerArm: 5, status: 'running', started: '2027-01-01', arms: { A: { params: { cta: 'site' } }, B: { params: { cta: 'link' } } } };
const day = (n) => new Date(Date.parse('2027-01-01') + n * 864e5).toISOString().slice(0, 10);
const days = (n, f) => Array.from({ length: n }, (_, i) => ({ date: day(i), visitors: 20, long_gain: 30, from_youtube: f(blockArm(e, day(i)).arm, i) }));

test('the arms take turns in blocks of days, for every video of the day', () => {
  assert.equal(blockArm(e, '2026-12-31'), null);
  assert.equal([...Array(12).keys()].map((n) => blockArm(e, day(n)).arm).join(''), 'AAAABBBBAAAA');
  for (const slot of [1, 2]) assert.equal(assignArms({ experiments: [e] }, { date: day(5), slot, format: 'best-moments', history: { videos: [] } })[0].arm, 'B');
  assert.deepEqual(assignArms({ experiments: [e] }, { date: '2026-12-31', slot: 1, format: 'best-moments', history: { videos: [] } }), []);
});

test('visits: the first day of a block is left out, a clear lead wins', () => {
  const r = visitsByArm(e, days(24, (arm) => (arm === 'B' ? 3 : 0)));
  assert.deepEqual([r.arms.A.days, r.arms.B.days, r.arms.A.blocks, r.arms.B.blocks], [9, 9, 3, 3]);
  assert.equal(r.arms.B.youtubeVisitors, 27);
  assert.match(r.verdict, /^winner: B/);
});

test('visits: one or two visitors never make a winner, and half the blocks are not enough', () => {
  assert.match(visitsByArm(e, days(24, (arm, i) => (i === 6 ? 2 : 0))).verdict, /too few visitors to tell \(2\)/);
  assert.equal(visitsByArm(e, days(12, (arm) => (arm === 'B' ? 9 : 0))).verdict, 'collecting');
});

test('views a long video gains in its own first days are not the work of an arm', () => {
  const row = (video_id, published, views, length_s = '125') => ({ video_id, published, views: String(views), length_s });
  const old = row('old', '2026-12-19', 1099), young = row('new', '2026-12-26', 20), short = row('s', '2026-12-19', 100, '20');
  const next = [row('old', '2026-12-19', 1105), row('new', '2026-12-26', 400), row('s', '2026-12-19', 900, '20')];
  assert.equal(longGain([old, young, short], next, '2026-12-28'), 6);
  assert.equal(longGain([old, young, short], next, '2026-12-31'), 386);
  assert.equal(longGain([young], next, '2026-12-28'), null, 'nothing to measure is not a zero');
  assert.equal(longGain([old], [], '2026-12-28'), 0);
  assert.equal(longGain([old], null, '2026-12-28'), null);
});

test('the playbook must keep one test about visits', () => {
  const pb = loadPlaybook();
  assert.deepEqual(check(pb), []);
  assert.ok(check({ ...pb, experiments: pb.experiments.filter((x) => x.measure !== 'visits') }).some((x) => x.includes('visits')));
  assert.ok(check({ ...pb, experiments: [{ ...e, blockDays: undefined }] }).some((x) => x.includes('blockDays')));
});

test('"tap the video below" only for games that a long video links', () => {
  assert.equal(hasLongVideo('hub'), true);
  assert.equal(hasLongVideo('no-such-game'), false);
  const playbook = { ...loadPlaybook(), experiments: [e] }, history = { videos: [] };
  assert.equal(pick({ date: day(5), format: 'best-moments', game: 'hub', playbook, history }).cta, 'link');
  assert.equal(pick({ date: day(1), format: 'best-moments', game: 'hub', playbook, history }).cta, 'site');
  assert.equal(pick({ date: day(5), format: 'best-moments', game: 'wattage', playbook, history }).cta, hasLongVideo('wattage') ? 'link' : 'site');
});

test('waiting for the drawing kit: until it is there, one restart, then give up', () => {
  const run = (states, seconds = 60) => { let i = 0, starts = 0, slept = 0; const ok = waitForKit(seconds, { state: () => states[Math.min(i++, states.length - 1)], start: () => { starts++; }, sleep: (s) => { slept += s; }, say: () => {} }); return { ok, starts, slept }; };
  assert.deepEqual(run(['ready']), { ok: true, starts: 0, slept: 0 });
  assert.deepEqual(run(['installing', 'installing', 'ready']), { ok: true, starts: 0, slept: 10 });
  assert.deepEqual(run(['missing', 'installing', 'ready']), { ok: true, starts: 1, slept: 10 });
  assert.equal(run(['missing', 'installing', 'missing']).ok, false);
  assert.deepEqual(run(['installing'], 30), { ok: false, starts: 0, slept: 30 });
});

test('arms that are level share P(best): the first one does not win every tie', () => {
  assert.deepEqual(pBest({ A: [0, 0, 0], B: [0, 0, 0] }), { A: 0.5, B: 0.5 });
  assert.deepEqual(pBest({ A: [0, 0, 0], B: [2, 1, 3] }), { A: 0, B: 1 });
});
