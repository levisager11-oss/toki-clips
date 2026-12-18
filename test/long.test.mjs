// The weekly long video: times, chapters, links, and never the same one twice (src/long.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawCard, fresh, timeline, description, order, FPS } from '../src/long.mjs';

const script = {
  youtube_title: 'Who decides where they go?', description: 'About people in an airport.', angle: 'How passengers in an airport pick a queue on their own',
  chapters: [
    { name: 'The question', beats: [{ say: 'Nobody told them.', clip: 'hub-s1', at: 4 }, { say: 'They just go.', hold: 1 }] },
    { title: 'The rule', beats: [{ say: 'Shortest line first.', clip: 'hub-s2', at: 0, until: 12 }, { say: 'Look again.', shots: [{ clip: 'hub-s1', at: 1 }, { clip: 'apex-s0', at: 5 }] }] },
    { title: 'The end', beats: [{ say: 'Play it.', seconds: 11 }] },
  ],
};
const spoken = [
  { file: 'a.mp3', beats: [[0, 2], [2, 3.2]], words: [['Nobody', .1, .5], ['told', .6, .8], ['them.', .9, 1.8], ['They', 2.1, 2.3], ['just', 2.4, 2.6], ['go.', 2.7, 3.1]] },
  { file: 'b.mp3', beats: [[0, 3], [3, 5]], words: [['Shortest', .2, .9], ['line', 1, 1.3], ['first.', 1.4, 2.8], ['Look', 3.2, 3.6], ['again.', 3.7, 4.8]] },
  { file: 'c.mp3', beats: [[0, 2]], words: [['Play', .1, .5], ['it.', .6, 1.8]] },
];
const tl = timeline(script, spoken, { titles: { hub: 'Hub', apex: 'Apex' } });

test('beats follow one another without a gap, on whole frames', () => {
  tl.beats.forEach((b, i) => { assert.ok(Math.abs(b.t0 * FPS - b.f0) < 1e-6 && b.f1 > b.f0); if (i) assert.equal(b.f0, tl.beats[i - 1].f1); });
  assert.equal(tl.frames, tl.beats.at(-1).f1);
});

test('footage goes on where it stopped, "until" squeezes it, shots share their beat', () => {
  const [a, b, c, d] = tl.beats;
  assert.ok(Math.abs(b.shots[0].at - a.shots[0].end) < .01 && b.shots[0].clip === 'hub-s1');
  assert.ok(Math.abs(c.shots[0].end - 12) < .05 && c.shots[0].speed > 2);
  assert.equal(d.shots.length, 2); assert.ok(d.shots[1].f0 > d.f0 && d.shots[1].f0 < d.f1);
});

test('every word keeps its place in the voice', () => {
  for (const b of tl.beats) for (const w of b.words) assert.ok(w[1] >= b.t0 && w[2] <= b.t1 + .01, `${w[0]} outside its beat`);
});

test('the description links every game and has chapters only where YouTube takes them', () => {
  const gs = [{ slug: 'hub', title: 'Hub' }, { slug: 'apex', title: 'Apex' }], long = { ...tl, seconds: 60, chapters: tl.chapters.map((c, i) => ({ ...c, t0: i * 20 })) };
  assert.match(description(script, long, gs), /https:\/\/playtoki\.app\/game\/hub[\s\S]*https:\/\/playtoki\.app\/game\/apex[\s\S]*0:00 The question\n0:20 The rule\n0:40 The end/);
  assert.doesNotMatch(description(script, tl, gs), /0:00/);
});

test('games are listed in the order they are introduced', () => {
  assert.deepEqual(order({ beats: [{ game: 'a', label: null, shots: [{ clip: 'c-s1' }] }, { game: 'b', label: 'B', shots: [{ clip: 'b-s0' }] }, { game: 'a', label: 'A', shots: [{ clip: 'a-s0' }] }] }), ['b', 'a', 'c']);
});

test('a card comes back only after all others, and the same angle is refused', () => {
  const cards = [{ id: 'trailer', once: true }, { id: 'a' }, { id: 'b' }, { id: 'c' }], made = [{ card: 'trailer' }];
  for (let i = 0; i < 3; i++) { const c = drawCard(made, cards, i); assert.ok(!made.some((v) => v.card === c.id)); made.push({ card: c.id }); }
  assert.equal(drawCard(made, cards).id, made[1].card);
  const old = [{ date: '2027-01-02', youtube_title: 'Queues', angle: script.angle }];
  assert.ok(fresh(script, old).length); assert.deepEqual(fresh({ ...script, angle: 'Why the sea always wins against a wall of wet sand in Lowtide' }, old), []);
});
