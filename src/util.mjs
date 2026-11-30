import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Node's own fetch only uses the cloud session's proxy (which adds the API keys) with
// NODE_USE_ENV_PROXY=1. Start again with it set, so every script works however it is run.
if (process.env.HTTPS_PROXY && process.env.NODE_USE_ENV_PROXY !== '1' && process.argv[1]) {
  const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };
export const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');

export function games() {
  const list = readJson(path.join(ROOT, 'games.json')).games;
  for (const g of list) {
    // A game's repository sits next to toki-clips (as in a cloud session), or in .games/.
    const beside = path.resolve(ROOT, '..', g.dir);
    g.path = fs.existsSync(beside) ? beside : path.join(ROOT, '.games', g.dir);
  }
  return list;
}
export const game = (slug) => {
  const g = games().find((x) => x.slug === slug);
  if (!g) throw new Error(`no game "${slug}" in games.json`);
  return g;
};

export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

export const log = (...m) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...m);
