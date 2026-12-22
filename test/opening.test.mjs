// The opening second (src/opening.mjs): lively enough, and chosen from three.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, liveliness, suggest, checkOpening, chosen, HOOK_BOX } from '../src/opening.mjs';
import { buildTimeline, OPENING } from '../src/edit.mjs';

// 22 s of footage: nearly still, with a lively stretch from 12 to 16 s.
const calmThenLively = (o = {}) => ({ src: 'a.mp4', scene: 0, game: 'hub', title: 'Hub', seconds: 22, motion: Array.from({ length: 220 }, (_, i) => (i > 120 && i <= 160 ? 12 : 4)), moments: [], ...o });
const calm = () => calmThenLively({ motion: Array(220).fill(2) });
const script = (at, o = {}) => ({ hook: 'EVERY DOT IS A PASSENGER', question: 'Where to first?', beats: [{ say: 'I made an airport game where every dot is a passenger!', scene: 0, at }, { say: 'They queue, shop and board.', scene: 0, at: 5 }, { say: 'Where to first?', ask: true }, { say: 'Hub is free on playtoki.app!' }], ...o });

test('an opening that is nearly still is refused when the footage has livelier seconds', () => {
  // The Hub Short of 2026-12-22 opened like this: three seconds in which hardly anything moved.
  const clips = [calmThenLively()];
  assert.equal(judge(clips[0], 1, clips).ok, false);
  assert.throws(() => checkOpening(script(1), clips, 'best-moments'), /nearly still.*Livelier: hub scene 0 at 1[2-5]/s);
  assert.equal(checkOpening(script(13), clips, 'best-moments').ok, true);
});

test('a calm game may open calmly, and a reason lets one through', () => {
  assert.equal(checkOpening(script(3), [calm()], 'best-moments').ok, true);
  assert.equal(checkOpening(script(1, { opening_ok: 'the plane fills the frame' }), [calmThenLively()], 'best-moments').ok, false);
  assert.equal(checkOpening(script(undefined), [calmThenLively()], 'best-moments').ok, true, 'no "at": the edit takes the liveliest stretch');
});

test('suggestions are the lively seconds, spread over the footage', () => {
  const s = suggest([calmThenLively(), calmThenLively({ src: 'b.mp4', scene: 1, moments: [{ t: 6.3 }] })]);
  assert.equal(s.length, 3);
  assert.ok(liveliness(s[0].clip.motion, s[0].at) >= 11);
  for (const a of s) for (const b of s) if (a !== b && a.clip === b.clip) assert.ok(Math.abs(a.at - b.at) >= 3);
});

test('a fast-forward opens on its best second, then runs from the start', () => {
  const clips = [calmThenLively()], s = script(undefined, { opening: { at: 13 } });
  assert.equal(chosen(s, clips, 'fast-forward').at, 13);
  assert.throws(() => checkOpening(script(undefined), clips, 'fast-forward'), /nearly still/);
  const p = buildTimeline({ format: 'fast-forward', clips, script: s, voice: null, game: { title: 'Hub', slug: 'hub' }, seed: 1, timescale: 4 });
  assert.equal(p.segs.length, 2);
  assert.deepEqual([p.segs[0].from, p.segs[0].start, p.segs[0].dur], [13, 0, OPENING]);
  assert.equal(p.segs[1].from, 0.2);
  assert.ok(Math.abs(p.segs[1].start + p.segs[1].dur - p.duration) < 0.002);
  assert.ok(p.segs[1].from + p.segs[1].dur * p.segs[1].speed <= 22);
  assert.notEqual(p.badge.text, 'x4', 'the badge shows the speed of the run, not of the opening');
  const old = buildTimeline({ format: 'fast-forward', clips, script: script(undefined), voice: null, game: { title: 'Hub', slug: 'hub' }, seed: 1, timescale: 4 });
  assert.equal(old.segs.length, 1);
});

test('the hook can move up, but not over the game names of a montage', () => {
  const o = { clips: [calmThenLively()], voice: null, seed: 1 };
  assert.equal(buildTimeline({ ...o, format: 'best-moments', script: script(13, { hook_at: 'high' }), game: { title: 'Hub', slug: 'hub' } }).hook.pos, 'high');
  assert.equal(buildTimeline({ ...o, format: 'best-moments', script: script(13), game: { title: 'Hub', slug: 'hub' } }).hook.pos, undefined);
  assert.equal(buildTimeline({ ...o, format: 'montage', script: script(13, { hook_at: 'high' }), game: null }).hook.pos, undefined);
  assert.ok(HOOK_BOX.high.y + HOOK_BOX.high.h < HOOK_BOX.low.y);
});

test('the call to action points at the linked video only when asked to', () => {
  const o = { clips: [calmThenLively()], voice: null, seed: 1, format: 'best-moments', script: script(13), game: { title: 'Hub', slug: 'hub' } };
  const link = buildTimeline({ ...o, cta: 'link' }).end, site = buildTimeline({ ...o, cta: 'site' }).end;
  assert.equal(link.link, true); assert.equal(link.line2, 'playtoki.app');
  assert.equal(site.link, undefined); assert.equal(site.line1, 'Play Hub free');
});
