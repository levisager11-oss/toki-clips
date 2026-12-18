// Which of today's videos are being made right now.
//
// The daily runs start an hour apart, and a showpiece can take longer than that. A run therefore says
// which video it makes before it starts: claims.json on the branch "claims" of this repository. The
// push only works from the newest claim (no force), so two runs can never take the same video.
// A claim ends when its video is in history.json, or after CLAIM_MINUTES (the run died): then the
// next run makes that video instead.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, log, readJson, writeJson } from './util.mjs';

export const BRANCH = 'claims';
export const CLAIM_MINUTES = { showpiece: 110, montage: 70, default: 55 };
const MINE = path.join(ROOT, 'runs', '.claim.json'); // this machine's own claim, so picking again replaces it
const git = (a, input, env) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', input, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }).trim();

/** The claims that still count: of that day, young enough, not finished, not our own. */
export function active(claims, { date, history = { videos: [] }, now = Date.now(), mine = null }) {
  return claims.filter((c) => c.date === date && c.id !== mine
    && now - Date.parse(c.at) < (CLAIM_MINUTES[c.format] ?? CLAIM_MINUTES.default) * 60000
    && !history.videos.some((v) => v.date === date && (v.slot ?? 1) === c.slot));
}

/** { claims, parent, ok } from GitHub. ok = false: no way to claim today, go on without. */
export function readClaims() {
  try { git(['fetch', '--quiet', '--depth=1', 'origin', `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`]); }
  catch (e) {
    if (/couldn't find remote ref/i.test(String(e.stderr))) return { claims: [], parent: null, ok: true };
    log(`claims: cannot read them (${String(e.stderr ?? e.message).trim().split('\n').pop()})`); return { claims: [], parent: null, ok: false };
  }
  const parent = git(['rev-parse', `refs/remotes/origin/${BRANCH}`]);
  try { return { claims: JSON.parse(git(['show', `${parent}:claims.json`])).claims ?? [], parent, ok: true }; } catch { return { claims: [], parent, ok: true }; }
}

export const myClaim = () => readJson(MINE, {}).id ?? null;

/** Says "this run makes that video". false = somebody was faster: read the claims and pick again. */
export function claim(plan, { claims, parent, ok }) {
  if (!ok) return true;
  const me = { id: myClaim() ?? `${Date.now().toString(36)}-${process.pid}`, date: plan.date, slot: plan.slot, format: plan.format, games: plan.games.map((g) => g.slug), at: new Date().toISOString() };
  const keep = claims.filter((c) => c.id !== me.id && Date.now() - Date.parse(c.at) < 3 * 86400000);
  const blob = git(['hash-object', '-w', '--stdin'], JSON.stringify({ claims: [...keep, me] }, null, 2) + '\n');
  const tree = git(['mktree'], `100644 blob ${blob}\tclaims.json\n`);
  const who = { GIT_AUTHOR_NAME: 'Toki clips', GIT_AUTHOR_EMAIL: 'clips@playtoki.app', GIT_COMMITTER_NAME: 'Toki clips', GIT_COMMITTER_EMAIL: 'clips@playtoki.app' };
  const commit = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `${plan.date} video ${plan.slot}: ${plan.games[0].slug}, ${plan.format}`], undefined, who);
  fs.mkdirSync(path.dirname(MINE), { recursive: true });
  try { git(['push', '--quiet', 'origin', `${commit}:refs/heads/${BRANCH}`]); }
  catch (e) {
    const why = String(e.stderr ?? e.message);
    if (/non-fast-forward|fetch first|already exists|cannot lock ref|stale info/i.test(why)) return false;
    log(`claims: cannot write them, going on without (${why.trim().split('\n').pop()})`); return true;
  }
  writeJson(MINE, { id: me.id });
  return true;
}
