// The choice rules of src/pick.mjs and the playbook (src/playbook.mjs), against history.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pick } from '../src/pick.mjs';
import { loadPlaybook, check, assignArms, DEFAULTS } from '../src/playbook.mjs';

const history = JSON.parse(fs.readFileSync(new URL('../history.json', import.meta.url), 'utf8'));
const before = (date) => history.videos.filter((v) => v.date < date);
const pb = (over = {}) => ({ ...loadPlaybook(), ...over });

test('no format twice in a row, no game from the last days while others wait', () => {
  const date = '2026-12-02';
  const prev = before(date);
  const p = pick({ date, history: { videos: prev }, playbook: pb({ experiments: [] }) });
  assert.notEqual(p.format, prev.at(-1).format);
  const recent = prev.filter((v) => (Date.parse(date) - Date.parse(v.date)) / 864e5 < 4).map((v) => v.game);
  assert.ok(!recent.includes(p.games[0].slug), `${p.games[0].slug} was shown in the last 4 days`);
});

test('a game not shown for maxGapDays comes first, whatever its weight', () => {
  const date = '2026-12-20';
  const weights = Object.fromEntries(['blocktown', 'hub', 'apex'].map((g) => [g, 3]));
  const p = pick({ date, playbook: pb({ games: { ...loadPlaybook().games, weights, maxGapDays: 7 }, experiments: [] }) });
  const last = before(date).filter((v) => v.game === p.games[0].slug).map((v) => v.date).at(-1);
  assert.ok(!last || (Date.parse(date) - Date.parse(last)) / 864e5 >= 7, `${p.games[0].slug} was not overdue`);
});

test('a format with weight 0 is never chosen', () => {
  const formats = { weights: { 'best-moments': 0, 'fast-forward': 0 }, montageSunday: true };
  for (const date of ['2026-12-09', '2026-12-10', '2026-12-11']) {
    const p = pick({ date, playbook: pb({ formats, experiments: [] }) });
    assert.ok(!['best-moments', 'fast-forward'].includes(p.format), p.format);
  }
});

test('Sunday is a montage of several games', () => {
  const p = pick({ date: '2026-12-06', history: { videos: before('2026-12-06') }, playbook: pb({ experiments: [] }) });
  assert.equal(p.format, 'montage');
  assert.ok(p.games.length >= 2);
});

test('the plan carries the playbook, the experiment arms and the publish time', () => {
  const p = pick({ date: '2026-12-09' });
  assert.ok(Array.isArray(p.playbook.rules));
  assert.equal(p.playbook.seconds.length, 2);
  assert.match(p.publish.time, /^\d\d:\d\d$/);
  for (const e of p.experiments) assert.ok(e.id && e.arm && (e.instruction || e.params));
});

test('experiment arms stay balanced and do not follow the slot', () => {
  const e = { id: 'x', knob: 'hook', status: 'running', minPerArm: 3, arms: { A: { instruction: 'a' }, B: { instruction: 'b' } } };
  const h = { videos: [] };
  const bySlot = { 1: { A: 0, B: 0 }, 2: { A: 0, B: 0 } };
  for (let d = 0; d < 60; d++) for (const slot of [1, 2]) {
    const date = new Date(Date.parse('2027-01-01') + d * 864e5).toISOString().slice(0, 10);
    const [a] = assignArms({ experiments: [e] }, { date, slot, format: 'best-moments', history: h });
    h.videos.push({ date, slot, experiments: [{ id: 'x', arm: a.arm }] });
    bySlot[slot][a.arm]++;
  }
  const total = { A: bySlot[1].A + bySlot[2].A, B: bySlot[1].B + bySlot[2].B };
  assert.ok(Math.abs(total.A - total.B) <= 2, JSON.stringify(total));
  for (const s of [1, 2]) assert.ok(bySlot[s].A >= 15 && bySlot[s].B >= 15, JSON.stringify(bySlot));
});

test('two experiments running at once cross their arms, whatever their ids', () => {
  const arms = { A: { instruction: 'a' }, B: { instruction: 'b' } };
  for (const [i, j] of [['opening-idea-vs-moment', 'delivery-excited-vs-calm'], ['hook-claim-vs-result', 'length-short-vs-mid'], ['x', 'y']]) {
    const experiments = [i, j].map((id) => ({ id, knob: id, arms, status: 'running', minPerArm: 5 }));
    const h = { videos: [] }, seen = { AA: 0, AB: 0, BA: 0, BB: 0 };
    for (let d = 0; d < 10; d++) for (const slot of [1, 2]) {
      const date = new Date(Date.parse('2026-12-24') + d * 864e5).toISOString().slice(0, 10);
      const out = assignArms({ experiments }, { date, slot, format: 'best-moments', history: h });
      h.videos.push({ date, slot, experiments: out.map(({ id, arm }) => ({ id, arm })) });
      seen[out.map((x) => x.arm).join('')]++;
    }
    for (const n of Object.values(seen)) assert.ok(n >= 3, `${i} x ${j}: ${JSON.stringify(seen)}`);
  }
});

test('the checked-in playbook is valid, and check() catches broken ones', () => {
  assert.deepEqual(check(loadPlaybook()), []);
  const bad = check({ ...DEFAULTS, videosPerDay: 5, length: { seconds: [5, 60] }, schedule: { slots: { 1: '03:00', 2: '03:30' } }, formats: { weights: { 'best-moments': 0, 'three-reasons': 0, 'hook-voiceover': 0 } } });
  assert.ok(bad.some((x) => x.includes('videosPerDay')));
  assert.ok(bad.some((x) => x.includes('length')));
  assert.ok(bad.some((x) => x.includes('formats') || x.includes('single-game')));
});
