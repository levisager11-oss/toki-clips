import test from 'node:test';
import assert from 'node:assert/strict';
import { impossible48 } from '../src/analyze.mjs';

test('impossible48: a 48-hour count below an earlier snapshot is impossible', () => {
  // Apex, 2026-12-09: views_48h 18, but the snapshot at ~42 h already showed 1,214 views.
  assert.equal(impossible48(18, 1218, [{ age: 42, views: 1214 }, { age: 66, views: 1218 }]), true);
});

test('impossible48: a count above the views now is impossible', () => {
  assert.equal(impossible48(900, 600, []), true);
});

test('impossible48: plausible counts and snapshots after 48 h pass', () => {
  assert.equal(impossible48(700, 1200, [{ age: 42, views: 650 }, { age: 66, views: 1100 }]), false);
  assert.equal(impossible48(0, 1213, [{ age: 70, views: 1209 }]), false); // nothing to contradict it
  assert.equal(impossible48(null, 100, [{ age: 20, views: 50 }]), false);
});
