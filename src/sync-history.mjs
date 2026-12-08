// Brings history.json up to date with the videos that runs recorded on other branches.
//   node src/sync-history.mjs
//
// A scheduled run cannot always push to main; then its commit lands on the session's own branch
// (claude/...). The rotation must still know that video, or the next run (the same day's second
// video, or tomorrow's) picks the same game again. So before picking, this reads history.json on
// main, on "auto" (the live branch the optimizer and the daily runs share) and on every claude/*
// branch from the last 14 days and adds the entries this copy lacks.
// Entries already here are never changed or removed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, readJson, writeJson, log } from './util.mjs';

const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const DAY = 86400000;
const since = new Date(Date.now() - 14 * DAY).toISOString().slice(0, 10);
const key = (v) => `${v.date}|${v.game ?? v.format ?? ''}`;

try {
  git('fetch', '--quiet', '--depth=1', 'origin', '+refs/heads/main:refs/remotes/origin/main', '+refs/heads/claude/*:refs/remotes/origin/claude/*');
  try { git('fetch', '--quiet', '--depth=1', 'origin', '+refs/heads/auto:refs/remotes/origin/auto'); } catch { /* no auto branch yet */ }
} catch (e) {
  log(`sync-history: fetch failed, going on with the local history.json (${String(e.stderr ?? e.message).trim().split('\n')[0]})`);
}

const refs = git('for-each-ref', '--format=%(refname:short) %(committerdate:short)', 'refs/remotes/origin/')
  .split('\n').filter(Boolean).map((l) => l.split(' '))
  .filter(([ref, d]) => !ref.endsWith('/HEAD') && !ref.endsWith('/outbox') && (ref === 'origin/main' || ref === 'origin/auto' || d >= since))
  .map(([ref]) => ref);

const file = path.join(ROOT, 'history.json');
const h = readJson(file, { videos: [], skipped: [] });
h.skipped ??= [];
const have = new Set(h.videos.map(key));
const haveSkip = new Set(h.skipped.map((s) => `${s.date}|${s.game}`));
const added = [];
// main first, then the branches, newest first.
for (const ref of refs.sort((a, b) => (a === 'origin/main' ? -1 : b === 'origin/main' ? 1 : 0))) {
  let other;
  try { other = JSON.parse(git('show', `${ref}:history.json`)); } catch { continue; }
  for (const v of other.videos ?? []) {
    if (have.has(key(v)) || (ref !== 'origin/main' && ref !== 'origin/auto' && v.date < since)) continue;
    // Only videos that really exist: uploaded or posted by hand.
    if (!/^drive|posted by hand/.test(v.uploaded ?? '')) continue;
    h.videos.push(v); have.add(key(v)); added.push(`${v.date} ${v.title} (${ref})`);
  }
  for (const s of other.skipped ?? []) {
    if (haveSkip.has(`${s.date}|${s.game}`) || s.date < since) continue;
    h.skipped.push(s); haveSkip.add(`${s.date}|${s.game}`);
  }
}
h.videos.sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 1) - (b.slot ?? 1));
h.skipped.sort((a, b) => a.date.localeCompare(b.date));
if (added.length) {
  writeJson(file, h);
  log(`sync-history: added ${added.length} video(s) from other branches: ${added.join('; ')}`);
} else log('sync-history: history.json already knows every video');
