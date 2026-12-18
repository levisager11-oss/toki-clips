// The memory of the showpieces: which ideas were used, and whether a new one is really new.
//   node src/ideas.mjs            lists what was made so far (read it before inventing)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJson } from './util.mjs';

const FILE = path.join(ROOT, 'film', 'ideas.json');
export const MADE = path.join(ROOT, 'film', 'made');
export const FIELDS = ['world', 'opening', 'move', 'type', 'ending'];
export const cards = () => readJson(FILE).cards;

/** Every showpiece so far, oldest first. */
export function pastIdeas(history = readJson(path.join(ROOT, 'history.json'), { videos: [] })) {
  const made = history.videos.filter((v) => v.idea).map((v) => ({ date: v.date, ...v.idea }));
  return [...(readJson(FILE).past ?? []), ...made].sort((a, b) => a.date.localeCompare(b.date));
}

/** The card for a new film: one that was not used while most others waited. `n` is any number (the seed). */
export function drawCard(history, n) {
  const all = cards(), used = pastIdeas(history).map((i) => i.card).filter(Boolean);
  const resting = new Set(used.slice(-Math.floor(all.length * 0.75)));
  const free = all.filter((c) => !resting.has(c.id));
  return free[n % free.length];
}

const SMALL = new Set('a an the and or of to in on at it its is are as by for from with into over under one each every then that this all up down out off until only'.split(' '));
const words = (s) => new Set(String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !SMALL.has(w)).map((w) => w.replace(/(ing|es|s)$/, '')));
export function alike(a, b) {
  const x = words(a), y = words(b); if (!x.size || !y.size) return 0;
  const both = [...x].filter((w) => y.has(w)).length; return both / Math.min(x.size, y.size);
}
const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, '').trim();
// What may stand in every film: the address, the name and what Toki is.
const COMMON = new Set(['playtokiapp', 'toki', 'free browser games', 'play free']);

const codeLines = (src) => new Set(src.split('\n').map((l) => l.replace(/#.*$/, '').replace(/[\d.]+/g, '0').replace(/\s+/g, '')).filter((l) => l.length > 24 && !l.startsWith('import')));
/** Share of the new film's code that an older film already had (numbers ignored). */
export function sharedCode(source, older) {
  const a = codeLines(source), b = codeLines(older); if (!a.size) return 0;
  return [...a].filter((l) => b.has(l)).length / a.size;
}

/** Problems with an idea; [] when it is new enough. */
export function originality(idea, lines, { history, source = null, date = null } = {}) {
  const bad = [];
  for (const k of ['name', ...FIELDS]) if (!idea?.[k] || String(idea[k]).length < (k === 'name' ? 3 : 12)) bad.push(`idea.${k} is missing or too short to compare`);
  if (bad.length) return bad;
  const past = pastIdeas(history).filter((p) => p.date !== date || p.name !== idea.name);
  for (const p of past) {
    if (plain(p.name) === plain(idea.name)) bad.push(`the name "${idea.name}" was used on ${p.date}`);
    const same = FIELDS.filter((k) => alike(idea[k], p[k]) >= 0.5);
    if (same.length >= 2) bad.push(`too close to "${p.name}" (${p.date}): same ${same.join(', ')}`);
  }
  // The last film's ending or world straight again would feel like a series with a template.
  const last = past.at(-1);
  if (last) for (const k of ['world', 'ending']) if (alike(idea[k], last[k]) >= 0.5 && !bad.length) bad.push(`the ${k} is the last film's again`);
  const said = new Map(past.flatMap((p) => (p.lines ?? []).map((l) => [plain(l), p])));
  for (const l of lines ?? []) if (!COMMON.has(plain(l)) && said.has(plain(l))) bad.push(`the line "${l}" was already in "${said.get(plain(l)).name}"`);
  if (source && fs.existsSync(MADE)) for (const f of fs.readdirSync(MADE).filter((x) => x.endsWith('.py'))) {
    if (date && f.startsWith(date)) continue;
    const s = sharedCode(source, fs.readFileSync(path.join(MADE, f), 'utf8'));
    if (s > 0.3) bad.push(`${Math.round(s * 100)} % of film.py is ${f} again: build this film's own pictures`);
  }
  return bad;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'ideas.mjs') {
  const past = pastIdeas();
  console.log(`${past.length} showpiece(s) so far. A new one must not look, read or end like any of these:\n`);
  for (const p of past.slice(-20)) console.log(`${p.date}  "${p.name}"${p.card ? ` (card ${p.card})` : ''}\n${FIELDS.map((k) => `    ${k}: ${p[k]}`).join('\n')}\n    lines: ${(p.lines ?? []).join(' / ')}\n`);
}
