// Gets each game ready to record: the right commit (games.json → ref) and a fresh build.
//   node src/prepare.mjs --run runs/2026-12-01     (the games in that plan)
//   node src/prepare.mjs --game blocktown          (one game)
//   node src/prepare.mjs --all [--clone]           (every game; --clone fetches missing repositories)
//   node src/prepare.mjs --clone-only              (only clone the missing public repositories, no builds)
//   node src/prepare.mjs --entry my-game.json --local   (a new game, built as checked out, no git)
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { args, games, log, readJson, ROOT } from './util.mjs';

const sh = (cmd, cwd) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 256 << 20, timeout: 15 * 60 * 1000 });

export function prepareGame(g, { clone = false, local = false } = {}) {
  if (!fs.existsSync(g.path)) {
    if (!clone) throw new Error(`repository ${g.repo} is not at ${g.path}`);
    fs.mkdirSync(path.dirname(g.path), { recursive: true });
    sh(`git clone --depth 1 https://github.com/${g.repo} ${JSON.stringify(g.path)}`, ROOT);
  }
  const ref = g.ref ?? 'main';
  // Use the ref from GitHub; fall back to what is checked out if fetching fails (offline).
  // --local builds exactly what is checked out (while working on a game).
  if (!local) try {
    sh(`git fetch --depth 1 origin ${ref}`, g.path);
    const want = sh('git rev-parse FETCH_HEAD', g.path).trim();
    const have = sh('git rev-parse HEAD', g.path).trim();
    if (want !== have) {
      const dirty = sh('git status --porcelain --untracked-files=no', g.path).trim();
      if (dirty) log(`${g.slug}: local changes, building what is checked out`);
      else sh(`git checkout --quiet --detach ${want}`, g.path);
    }
  } catch (e) { log(`${g.slug}: could not fetch ${ref} (${String(e.stderr ?? e.message).trim().split('\n').pop()}), building what is checked out`); }
  const commit = sh('git rev-parse --short HEAD', g.path).trim();
  const out = path.resolve(g.path, g.record.serve ?? '.');
  const stamp = path.join(out, '.toki-clips-build');
  if (g.build?.length && (local || !(fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === commit))) {
    for (const cmd of g.build) { log(`${g.slug}: ${cmd}`); sh(cmd, g.path); }
    fs.writeFileSync(stamp, commit);
  }
  log(`${g.slug}: ready at ${commit}`);
  return commit;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'prepare.mjs') {
  const a = args();
  const all = games();
  let list = all;
  if (a.run) { const plan = readJson(path.join(path.resolve(a.run), 'plan.json')); const want = new Set(plan.shoot.map((s) => s.game)); list = all.filter((g) => want.has(g.slug)); }
  else if (a.game) list = all.filter((g) => g.slug === a.game);
  else if (a.entry) { const g = readJson(path.resolve(a.entry)); g.path = path.resolve(ROOT, '..', g.dir); list = [g]; }
  let failed = 0;
  if (a['clone-only']) {
    for (const g of all.filter((x) => !fs.existsSync(x.path))) {
      try { fs.mkdirSync(path.dirname(g.path), { recursive: true }); sh(`git clone --depth 1 https://github.com/${g.repo} ${JSON.stringify(g.path)}`, ROOT); log(`${g.slug}: cloned`); }
      catch { failed++; log(`${g.slug}: cannot clone ${g.repo} (private: attach it with add_repo)`); }
    }
    process.exit(failed ? 2 : 0);
  }
  for (const g of list) {
    try { prepareGame(g, { clone: !!a.clone, local: !!a.local }); }
    catch (e) { failed++; log(`${g.slug}: FAILED ${String(e.stderr ?? e.message).slice(-800)}`); }
  }
  process.exit(failed ? 2 : 0);
}
