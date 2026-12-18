// The timeline the edit builds: one continuous take per beat, in the place the script names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, captionChunks } from '../src/edit.mjs';
import { FORMATS } from '../src/formats.mjs';

const clip = (scene, o = {}) => ({ src: `raw-g-s${scene}.mp4`, scene, seconds: 22, game: 'g', title: 'Game', motion: Array.from({ length: 220 }, (_, i) => (i * 7) % 13), moments: [{ t: 6, kind: 'go' }], ...o });
const script = () => ({
  hook: 'I BUILT A MARBLE RACE GAME', question: 'What would you build?',
  beats: [
    { say: '[excited] I made a game about racing marbles!', scene: 2, at: 18.6 },
    { say: 'You build the track, piece by piece.', scene: 1, at: 0.4, until: 5.4 },
    { say: '[mischievously] Then you let them go.', scene: 1, at: 5.7 },
    { say: 'Down the drop, through the hoop...', scene: 1 },
    { say: '[curious] What would you build?', scene: 0, ask: true },
    { say: '[excited] Marble Yard is free on playtoki.app!' },
  ],
});
const build = (format = 'best-moments', s = script(), clips = [clip(0), clip(1), clip(2)]) => buildTimeline({ format, clips, script: s, voice: null, game: { title: 'Marble Yard', slug: 'marble-yard' }, seed: 7 });

test('every beat plays the footage its script names', () => {
  const p = build();
  const take = (beat) => p._takes.find((t) => t.beat === beat);
  assert.equal(take(0).src, 'raw-g-s2.mp4');
  assert.equal(take(0).from, 18.6);
  assert.equal(take(1).from, 0.4);
  // "until" squeezes five seconds of footage into the beat.
  assert.ok(Math.abs(take(1).speed * (take(1).end - take(1).start) - 5) < 0.02, `speed ${take(1).speed}`);
  assert.equal(take(2).from, 5.7);
  // No "at": the action goes on where the beat before stopped.
  assert.ok(Math.abs(take(3).from - (5.7 + (take(2).end - take(2).start))) < 0.01);
  assert.equal(take(3).placed, false);
});

test('shots follow each other without a gap and stay inside the recording', () => {
  for (const format of Object.keys(FORMATS).filter((f) => f !== 'showpiece')) {
    const s = script();
    if (format === 'montage') s.beats.forEach((b, i) => { delete b.scene; delete b.at; delete b.until; if (i < s.beats.length - 1) b.game = ['a', 'b', 'c'][i % 3]; });
    const clips = format === 'montage' ? ['a', 'b', 'c'].map((g) => clip(0, { src: `raw-${g}.mp4`, game: g, title: g.toUpperCase(), seconds: 10 })) : [clip(0), clip(1), clip(2)];
    const p = build(format, s, clips);
    assert.equal(p.segs[0].start, 0, format);
    p.segs.forEach((seg, i) => {
      const next = i + 1 < p.segs.length ? p.segs[i + 1].start : p.duration;
      assert.ok(Math.abs(seg.start + seg.dur - next) < 0.002, `${format}: shot ${i} ends at ${seg.start + seg.dur}, next starts at ${next}`);
      const c = clips.find((x) => x.src === seg.src);
      assert.ok(seg.from >= 0 && seg.from + seg.dur * (seg.speed ?? 1) <= c.seconds + 0.01, `${format}: shot ${i} runs to ${seg.from + seg.dur * (seg.speed ?? 1)} of ${c.seconds}s`);
      assert.ok(['cut', 'zoom', 'flash'].includes(seg.trans), `${format}: ${seg.trans}`);
    });
    assert.equal(p.segs[0].trans, 'cut', format);
    assert.ok(p.duration >= 15 && p.duration <= 25, `${format}: ${p.duration}s`);
  }
});

test('framing changes inside a take, time only jumps between beats', () => {
  const s = script();
  s.beats[1] = { say: 'You build the whole track yourself, piece by piece, as long and as tall as you like, with every part you can find.', scene: 1, at: 1 };
  const p = build('best-moments', s);
  const t = p._takes.find((x) => x.beat === 1);
  const shots = p.segs.filter((x) => x.start >= t.start - 0.001 && x.start < t.end - 0.001);
  assert.ok(shots.length >= 2, `${shots.length} shots in a ${(t.end - t.start).toFixed(1)}s take`);
  shots.forEach((x, i) => {
    if (!i) return;
    assert.equal(x.trans, 'cut');
    assert.ok(Math.abs(x.from - (shots[i - 1].from + shots[i - 1].dur)) < 0.01, 'footage continues');
    assert.notDeepEqual(x.zoom, shots[i - 1].zoom);
  });
});

test('the gameplay runs to the last frame under the call to action', () => {
  const p = build();
  const last = p.segs.at(-1);
  assert.ok(Math.abs(last.start + last.dur - p.duration) < 0.002);
  assert.ok(p.duration - p.end.start >= 2.4);
  assert.equal(p.end.qr.url, 'https://playtoki.app/game/marble-yard');
  // The call to action has no captions (the panel says it), nor has the question (its bubble does).
  assert.ok(p.caps.every((c) => c.end <= p.end.start + 0.001));
  assert.ok(p.caps.every((c) => c.end <= p.ask.start + 0.001 || c.start >= p._beats.at(-2).end));
});

test('the question shows from the beat that asks it to the end', () => {
  const p = build();
  assert.equal(p.ask.text, 'What would you build?');
  assert.ok(Math.abs(p.ask.start - p._beats.at(-2).start) < 0.001);
  assert.equal(p.ask.end, p.duration);
  const none = script(); delete none.question;
  assert.equal(build('best-moments', none).ask, null);
});

test('three-reasons: a card per reason, gone before the question', () => {
  const s = script();
  s.beats[1].card = 'Build it yourself'; s.beats[2].card = 'Let them go'; s.beats[3].card = 'Big drops';
  const p = build('three-reasons', s);
  assert.deepEqual(p.cards.map((c) => c.n), [1, 2, 3]);
  assert.ok(p.cards.at(-1).end <= p.ask.start + 0.001);
});

test('montage: each game is named once, while it is on screen', () => {
  const games = ['a', 'b', 'c', 'd'];
  const s = { hook: 'FOUR GAMES I MADE', question: 'Which one first?', beats: [...games.map((g) => ({ say: `This is the game called ${g}, and it is a lot of fun.`, game: g, at: 3 })), { say: 'Which one would you play first?', ask: true }, { say: "They're all free on playtoki.app!" }] };
  const clips = games.map((g) => clip(0, { src: `raw-${g}.mp4`, game: g, title: g.toUpperCase(), seconds: 10 }));
  const p = buildTimeline({ format: 'montage', clips, script: s, voice: null, game: null, seed: 3 });
  assert.deepEqual(p.segs.filter((x) => x.label).map((x) => x.label), ['A', 'B', 'C', 'D']);
  // A name stays up for as long as its game is on screen, and the next one follows at once.
  const named = p.segs.filter((x) => x.label);
  named.forEach((x, i) => assert.ok(Math.abs(x.labelEnd - (named[i + 1]?.start ?? p.duration)) < 0.002, `${x.label} until ${x.labelEnd}`));
  assert.equal(p.end.line1, 'All free on');
});

test('fast-forward: the whole recording in one shot', () => {
  const p = build('fast-forward', script(), [clip(0, { seconds: 24 })]);
  assert.equal(p.segs.length, 1);
  assert.ok(Math.abs(0.2 + p.segs[0].dur * p.segs[0].speed - 23.7) < 0.05);
  assert.ok(p.badge.text.startsWith('x'));
});

test('a recording shorter than its take is slowed, never read past its end', () => {
  for (const [format, seconds] of [['fast-forward', 10], ['hook-voiceover', 3], ['best-moments', 1.2]]) {
    const s = script(); s.beats.forEach((b) => { delete b.at; delete b.until; });
    const clips = [clip(0, { seconds }), clip(1, { seconds }), clip(2, { seconds })];
    const p = build(format, s, clips);
    p.segs.forEach((seg, i) => assert.ok(seg.from + seg.dur * (seg.speed ?? 1) <= seconds + 0.01, `${format}: shot ${i} runs to ${(seg.from + seg.dur * (seg.speed ?? 1)).toFixed(2)} of ${seconds}s`));
  }
});

test('captions are one even line each, split at punctuation', () => {
  const words = (text) => { let t = 0; return text.split(' ').map((w) => ({ text: w, show: w.replace(/[,.;:]+$/, ''), start: (t += 0.3), end: t + 0.25 })); };
  const lines = (text) => captionChunks(words(text), 0, 99).map((c) => c.words.map((w) => w.text).join(' '));
  assert.deepEqual(lines('You build the track, piece by piece.'), ['You build', 'the track', 'piece by piece']);
  assert.deepEqual(lines('and the first one home wins!'), ['and the first', 'one home wins!']);
  assert.deepEqual(lines('Down the drop, through the hoop...'), ['Down the drop', 'through the hoop']);
  // A word too long for a line still gets one to itself.
  assert.deepEqual(lines('Supercalifragilistic marbles'), ['Supercalifragilistic', 'marbles']);
  for (const l of lines('I made a game about racing marbles and it took me quite a while to get right')) assert.ok(l.length <= 16 && l.split(' ').length <= 3, l);
});
