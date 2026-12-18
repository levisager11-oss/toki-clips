// Two runs never make the same video (src/claim.mjs), and a run that died leaves its place free.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../src/pick.mjs';
import { active, CLAIM_MINUTES } from '../src/claim.mjs';
import { loadPlaybook } from '../src/playbook.mjs';

const date = '2027-01-12', now = Date.parse('2027-01-12T13:00:00Z'), ago = (m) => new Date(now - m * 60000).toISOString();
const c = { id: 'a', date, slot: 1, format: 'showpiece', games: ['apex', 'hub'], at: ago(60) };

test('a claim counts while its video is being made', () => {
  assert.equal(active([c], { date, now }).length, 1);
  assert.equal(active([{ ...c, at: ago(CLAIM_MINUTES.showpiece + 1) }], { date, now }).length, 0, 'the run died');
  assert.equal(active([{ ...c, format: 'best-moments' }], { date, now }).length, 0, 'a normal video is faster');
  assert.equal(active([c], { date, now, mine: 'a' }).length, 0, 'our own claim does not block us');
  assert.equal(active([c], { date, now, history: { videos: [{ date, slot: 1 }] } }).length, 0, 'finished');
  assert.equal(active([c], { date: '2027-01-13', now }).length, 0, 'yesterday');
});

test('a run beside a claimed video makes another one', () => {
  const p = pick({ date, history: { videos: [] }, claims: [c], playbook: loadPlaybook() });
  assert.equal(p.slot, 2);
  assert.notEqual(p.format, 'showpiece');
  assert.ok(!['apex', 'hub'].includes(p.games[0].slug));
});

test('the place of a run that died is filled first', () => {
  const second = { date, slot: 2, format: 'best-moments', game: 'hub', games: ['hub'], shots: [], uploaded: 'drive' };
  assert.equal(pick({ date, history: { videos: [second] }, playbook: loadPlaybook() }).slot, 1);
});
