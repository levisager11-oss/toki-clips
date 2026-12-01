// The rotation rules of src/pick.mjs, against the videos already in history.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pick } from '../src/pick.mjs';

test('no format twice in a row, every game once a round', () => {
  const date = '2026-12-02';
  const before = JSON.parse(fs.readFileSync(new URL('../history.json', import.meta.url), 'utf8')).videos.filter((v) => v.date < date);
  const p = pick({ date });
  assert.notEqual(p.format, before.at(-1).format);
  assert.ok(!before.some((v) => v.game === p.games[0].slug), `${p.games[0].slug} was shown before every game had its turn`);
});

test('Sunday is a montage of several games', () => {
  const p = pick({ date: '2026-12-06' });
  assert.equal(p.format, 'montage');
  assert.ok(p.games.length >= 2);
});
