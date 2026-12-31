// Cutting the voice: always in a real pause, wherever the word timings say the next word starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { levelsOf, onsetOf, pauseNear, quietAt } from '../src/voice.mjs';
import { buildTimeline, joinBeats } from '../src/edit.mjs';

const RATE = 16000;
/** Speech-like noise in the given stretches, a faint hiss elsewhere. */
const sound = (seconds, talk) => Float32Array.from({ length: seconds * RATE }, (_, i) => {
  const t = i / RATE, on = talk.some(([a, b]) => t >= a && t < b);
  return (on ? 0.3 : 0.0004) * Math.sin(i * 1.7 + 3 * Math.sin(i * 0.013));
});

test('the pause is found although the timings put the next word too late (Lowtide 0.1 s, localhost 0.45 s, Dec 2026)', () => {
  const lv = levelsOf(sound(6, [[0, 2], [2.4, 2.9], [2.96, 5]]), RATE); // question to 2.0, "local|host" from 2.4 with a short stop
  for (const late of [-0.1, 0, 0.1, 0.45]) {
    const p = pauseNear(lv, 2 + Math.max(0, late), 2.4 + late);
    assert.ok(Math.abs(p.start - 2) < 0.03 && Math.abs(p.end - 2.4) < 0.03, `late ${late}: ${JSON.stringify(p)}`);
  }
});

test('a breath in the pause is never cut through, and running speech still gives a place', () => {
  const p = pauseNear(levelsOf(sound(6, [[0, 2], [2.3, 2.4], [2.8, 5]]), RATE), 2, 2.8);
  assert.ok(p.start >= 2.38 && p.end <= 2.82, JSON.stringify(p));
  const q = pauseNear(levelsOf(sound(6, [[0, 5]]), RATE), 2, 2.1);
  assert.ok(q.start <= q.end && q.start > 1.3 && q.end < 2.5, JSON.stringify(q));
});

test('no sound of the call to action plays before its place, and none is lost', () => {
  const beats = [{ say: 'I made a game where the sea eats your castle, one long and slow wave at a time!', scene: 0, at: 1 }, { say: 'How long would it last?', ask: true }, { say: 'Lowtide is free on playtoki.app!' }];
  const { text } = joinBeats(beats), n = text.length, each = 14 / n;
  const alignment = { characters: [...text], character_start_times_seconds: [...text].map((_, i) => i * each), character_end_times_seconds: [...text].map((_, i) => (i + 1) * each) };
  const clips = [{ src: 'raw-g-s0.mp4', scene: 0, seconds: 30, moments: [], motion: Array(300).fill(1), game: 'g', title: 'G', fit: 'cover', focusX: 0.5 }];
  const split = { start: 9.6, end: 10.1 };
  const p = buildTimeline({ format: 'best-moments', clips, script: { hook: 'A HOOK', question: 'How long?', beats }, voice: { src: 'vo.mp3', alignment, duration: 14, split }, game: { slug: 'g', title: 'G' }, seed: 1 });
  const [a, b] = p.audio.voPieces;
  assert.ok(a.to > split.start && a.to < split.end && b.from < split.end && b.from >= a.to, JSON.stringify([a, b]));
  assert.ok(a.at + a.to - a.from <= b.at, 'the pieces never play at once');
  assert.ok(b.at >= p.end.start, 'the call to action waits for its panel');
});

test('a cut through a word is noticed, one in the pause is not', () => {
  const lv = levelsOf(sound(6, [[0.5, 2], [2.4, 5]]), RATE);
  assert.ok(Math.abs(onsetOf(lv) - 0.5) < 0.02);
  assert.ok(quietAt(lv, 2.48, 'before') < 18, 'the old cut, 80 ms into the word');
  assert.ok(quietAt(lv, 2.08, 'before') < 99 && quietAt(lv, 2.2, 'before') >= 18 && quietAt(lv, 2.3, 'after') >= 18);
});
