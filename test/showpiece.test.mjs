// The showpieces: every one a new idea (src/ideas.mjs), readable and safe to look at (src/showpiece.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../src/pick.mjs';
import { loadPlaybook } from '../src/playbook.mjs';
import { cards, drawCard, originality, pastIdeas, sharedCode } from '../src/ideas.mjs';
import { textChecks } from '../src/showpiece.mjs';

const none = { videos: [] };
const fresh = { name: 'Gravity is off', world: 'a desk seen from above', opening: 'a cup of coffee tips over', move: 'liquid floods the table and carries cars', type: 'letters float like corks', ending: 'the cup stands up again with the address printed on it' };

test('a new idea passes, the browser tab film again does not', () => {
  assert.deepEqual(originality(fresh, ['The floor is optional.'], { history: none }), []);
  const old = pastIdeas(none)[0];
  assert.ok(originality({ ...old, name: 'Tabs again' }, ['New words here.'], { history: none }).some((x) => x.includes('too close')));
  assert.ok(originality(fresh, ['So is this.'], { history: none }).some((x) => x.includes('already in')));
  assert.ok(originality({ name: 'x' }, [], { history: none }).length >= 5);
});

test('films in history.json count as used', () => {
  const history = { videos: [{ date: '2026-12-20', format: 'showpiece', idea: { ...fresh, lines: ['The floor is optional.'] } }] };
  assert.ok(originality({ ...fresh, name: 'Other name' }, ['Something else.'], { history }).length);
});

test('the same code with other numbers is recognised', () => {
  const a = 's.put(K.foot(name, f + 40), x, y, w=300, radius=20)\nK.say(s, words, f, at=K.B(4), y=330, size=90)';
  assert.equal(sharedCode(a.replace('40', '77').replace('330', '410'), a), 1);
});

test('a card rests until most others had their turn', () => {
  const history = { videos: [] }, n = cards().length;
  for (let d = 0; d < 60; d++) {
    const c = drawCard(history, d * 7919), before = history.videos.slice(-Math.floor(n * 0.75)).map((v) => v.idea.card);
    assert.ok(!before.includes(c.id), c.id);
    history.videos.push({ date: new Date(Date.parse('2027-01-01') + d * 864e5).toISOString().slice(0, 10), idea: { name: String(d), card: c.id } });
  }
});

test('a showpiece brings a card and a cast, at most every other day, with the experiments that fit it', () => {
  const playbook = loadPlaybook();
  const p = pick({ date: '2027-01-12', format: 'showpiece', history: none, playbook });
  assert.ok(p.idea.card && p.games.length === 4 && p.shoot.length === 6 && p.shoot.every((s) => s.fps === 60));
  assert.equal(p.shoot.filter((s) => s.primary).length, 1);
  assert.ok(p.experiments.every((e) => e.knob === 'publish_time'));
  const only = { ...playbook, formats: { weights: { showpiece: 3 }, montageSunday: true }, experiments: [] };
  const made = { date: '2027-01-12', format: 'showpiece', game: 'apex', games: ['apex'], shots: [] }, other = { ...made, slot: 2, format: 'best-moments', game: 'hub', games: ['hub'] };
  assert.notEqual(pick({ date: '2027-01-13', history: { videos: [made, other] }, playbook: only }).format, 'showpiece');
  assert.equal(pick({ date: '2027-01-14', history: { videos: [made, other] }, playbook: only }).format, 'showpiece');
  assert.notEqual(pick({ date: '2027-01-14', history: { videos: [made, other] }, playbook: only, showpiece: false }).format, 'showpiece');
});

test('text checks: safe zones, reading time, the address at the end, true list of lines', () => {
  const at = (a, b, x = 100, y = 300, w = 700, h = 90) => Array.from({ length: b - a }, (_, i) => [a + i, x, y, w, h]);
  const good = textChecks({ 'The floor is optional.': at(10, 130), 'playtoki.app': at(860, 960) }, ['The floor is optional.'], 16);
  assert.deepEqual(good.filter((c) => !c[1]), []);
  const bad = textChecks({ 'The floor is optional.': at(10, 25, 100, 60), 'playtoki.app': at(800, 900) }, ['Another line.'], 16).filter((c) => !c[1]).map((c) => c[0]);
  assert.equal(bad.length, 4, bad.join(' | '));
});
