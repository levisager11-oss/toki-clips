// The playbook: everything about the videos that the optimizer is allowed to change.
//   node src/playbook.mjs check      validates playbook.json (bounds, budget); exit code 1 if broken
//
// playbook.json is written by the daily optimizer run (OPTIMIZER.md) on the branch "auto" and read
// by pick.mjs (games, formats, videos per day, publish times, experiments, script rules) and by
// produce.mjs (voice). Hard rules that it can never change live in CLAUDE.md and in check() below.
import path from 'node:path';
import { ROOT, readJson } from './util.mjs';
import { FORMATS } from './formats.mjs';

export const DEFAULTS = {
  version: 0,
  goal: 'reach+subs+visits',
  videosPerDay: 2,
  schedule: { slots: { 1: '17:30', 2: '20:00', 3: '12:30' } },
  length: { seconds: [15, 25] },
  games: { weights: {}, newGameWeight: 1.3, cooldownDays: 4, maxGapDays: 14 },
  formats: { weights: {}, montageSunday: true },
  script: { rules: [] },
  voice: null,
  music: { rules: [] },
  experiments: [],
};

// Bounds the optimizer may not cross (the owner's decisions, 2026-12-08 and 2026-12-22).
export const BOUNDS = {
  videosPerDay: [1, 3],
  time: ['07:00', '23:30'],
  minGapMinutes: 60,
  seconds: [10, 45],
  gameWeight: [0.25, 3],
  maxGapDays: [7, 21],
  cooldownDays: [1, 10],
  runningExperiments: 3,
  blockDays: [3, 7],
  rules: 20,
  ruleLength: 320,
};

const merge = (a, b) => {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b === undefined ? a : b;
  const out = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b)) out[k] = typeof v === 'object' && v && !Array.isArray(v) ? merge(a?.[k], v) : v;
  return out;
};

export function loadPlaybook(file = path.join(ROOT, 'playbook.json')) {
  return merge(DEFAULTS, readJson(file, {}));
}

const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
// The last lines mix the high bits down: without them the lowest bit is only the parity of the letters, so two experiments
// drew the same arm (or the opposite one) on every date and slot.
const hash = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** Average ElevenLabs credits of the recent paid videos (for the budget check). */
export function creditsPerVideo(history) {
  const paid = (history?.videos ?? []).filter((v) => v.cost?.paid && v.cost.credits > 0).slice(-14);
  return paid.length ? paid.reduce((s, v) => s + v.cost.credits, 0) / paid.length : 400;
}

/** Problems with a playbook; [] when it is fine. */
export function check(pb, { history = readJson(path.join(ROOT, 'history.json'), { videos: [] }), config = readJson(path.join(ROOT, 'config.json')) } = {}) {
  const bad = [];
  const n = pb.videosPerDay;
  if (!Number.isInteger(n) || n < BOUNDS.videosPerDay[0] || n > BOUNDS.videosPerDay[1]) bad.push(`videosPerDay ${n} outside ${BOUNDS.videosPerDay.join('-')}`);
  // Budget: a month of videos at the recent cost must fit the plan's credits and the monthly limit.
  const credits = creditsPerVideo(history) * n * 31;
  if (credits > config.budget.planCredits * 0.95) bad.push(`${n} videos a day need ~${Math.round(credits)} credits a month, the plan has ${config.budget.planCredits}`);
  if (credits * config.budget.planUsd / config.budget.planCredits > config.budget.monthlyUsd) bad.push('over the monthly USD limit');
  const times = [];
  for (let s = 1; s <= n; s++) {
    const t = pb.schedule?.slots?.[s];
    if (!/^\d\d:\d\d$/.test(t ?? '')) { bad.push(`schedule.slots.${s} missing or not HH:MM`); continue; }
    if (minutes(t) < minutes(BOUNDS.time[0]) || minutes(t) > minutes(BOUNDS.time[1])) bad.push(`slot ${s} at ${t} outside ${BOUNDS.time.join('-')}`);
    times.push(minutes(t));
  }
  times.sort((a, b) => a - b);
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] < BOUNDS.minGapMinutes) bad.push(`publish times less than ${BOUNDS.minGapMinutes} min apart`);
  const [lo, hi] = pb.length?.seconds ?? [];
  if (!(lo >= BOUNDS.seconds[0] && hi <= BOUNDS.seconds[1] && lo < hi)) bad.push(`length.seconds ${lo}-${hi} outside ${BOUNDS.seconds.join('-')}`);
  for (const [slug, w] of Object.entries(pb.games?.weights ?? {})) if (!(w >= BOUNDS.gameWeight[0] && w <= BOUNDS.gameWeight[1])) bad.push(`game weight ${slug} ${w} outside ${BOUNDS.gameWeight.join('-')}`);
  const g = pb.games ?? {};
  if (!(g.maxGapDays >= BOUNDS.maxGapDays[0] && g.maxGapDays <= BOUNDS.maxGapDays[1])) bad.push(`games.maxGapDays ${g.maxGapDays} outside ${BOUNDS.maxGapDays.join('-')}`);
  if (!(g.cooldownDays >= BOUNDS.cooldownDays[0] && g.cooldownDays <= BOUNDS.cooldownDays[1] && g.cooldownDays < g.maxGapDays)) bad.push(`games.cooldownDays ${g.cooldownDays} not sensible`);
  const fw = pb.formats?.weights ?? {};
  for (const [f, w] of Object.entries(fw)) {
    if (!FORMATS[f]) bad.push(`unknown format ${f}`);
    if (!(w >= 0 && w <= 3)) bad.push(`format weight ${f} ${w} outside 0-3`);
  }
  const live = Object.keys(FORMATS).filter((f) => !['montage', 'showpiece'].includes(f) && (fw[f] ?? 1) > 0); // a showpiece may not come every day
  if (live.length < 2) bad.push('at least 2 single-game formats must stay switched on');
  for (const key of ['script', 'music']) {
    const r = pb[key]?.rules ?? [];
    if (!Array.isArray(r) || r.length > BOUNDS.rules) bad.push(`${key}.rules: at most ${BOUNDS.rules}`);
    for (const x of r) if (typeof x !== 'string' || x.length > BOUNDS.ruleLength) bad.push(`${key}.rules: each a string of at most ${BOUNDS.ruleLength} letters`);
  }
  if (pb.voice) {
    const ok = (config.voiceCandidates ?? []).some((v) => v.id === pb.voice.id);
    if (!ok) bad.push(`voice ${pb.voice.id} is not one of config.json → voiceCandidates`);
  }
  const running = (pb.experiments ?? []).filter((e) => e.status === 'running');
  if (running.length > BOUNDS.runningExperiments) bad.push(`more than ${BOUNDS.runningExperiments} experiments running`);
  // Reach and visits to playtoki.app count the same (the owner's decision, 2026-12-22): one test is always about visits.
  if (/visits/.test(pb.goal ?? '') && pb.experiments?.length && !running.some((e) => e.measure === 'visits')) bad.push('no running experiment with "measure": "visits": one of the running experiments is always about getting viewers to playtoki.app (OPTIMIZER.md, Experiments)');
  const knobs = new Set();
  for (const e of pb.experiments ?? []) {
    if (!e.id || !e.knob || !e.arms) { bad.push(`experiment ${e.id ?? '?'}: needs id, knob, arms`); continue; }
    const arms = Object.keys(e.arms);
    if (arms.length < 2 || arms.length > 3) bad.push(`experiment ${e.id}: 2 or 3 arms`);
    if (e.status === 'running') {
      if (knobs.has(e.knob)) bad.push(`two running experiments on knob ${e.knob}`);
      knobs.add(e.knob);
      if (!(e.minPerArm >= 3)) bad.push(`experiment ${e.id}: minPerArm at least 3`);
      // Visits are only known per day, not per video, so the arms take turns in blocks of days.
      if (e.measure === 'visits' && !(e.blockDays >= BOUNDS.blockDays[0] && e.blockDays <= BOUNDS.blockDays[1] && e.minBlocks >= 2 && /^\d{4}-\d\d-\d\d$/.test(e.started ?? ''))) bad.push(`experiment ${e.id}: a visits experiment needs blockDays ${BOUNDS.blockDays.join('-')}, minBlocks of 2 or more and started`);
      for (const [a, arm] of Object.entries(e.arms)) {
        if (!arm.instruction && !arm.params) bad.push(`experiment ${e.id} arm ${a}: instruction or params`);
        const t = arm.params?.time;
        if (t && (!/^\d\d:\d\d$/.test(t) || minutes(t) < minutes(BOUNDS.time[0]) || minutes(t) > minutes(BOUNDS.time[1]))) bad.push(`experiment ${e.id} arm ${a}: time ${t}`);
        const s = arm.params?.seconds;
        if (s && !(s[0] >= BOUNDS.seconds[0] && s[1] <= BOUNDS.seconds[1])) bad.push(`experiment ${e.id} arm ${a}: seconds ${s}`);
      }
    }
  }
  return bad;
}

/** Which arm a block experiment (blockDays) shows on a date, or null before it starts. */
export function blockArm(e, date) {
  const day = Math.round((Date.parse(date) - Date.parse(e.started)) / 86400000), arms = Object.keys(e.arms);
  return day < 0 ? null : { arm: arms[Math.floor(day / e.blockDays) % arms.length], block: Math.floor(day / e.blockDays), dayOfBlock: day % e.blockDays };
}

/**
 * The experiment arms for one new video. Arms are drawn at random (seeded by date, slot and
 * experiment), but an arm that is 2 or more videos behind is chosen, so the arms stay balanced
 * without lining up with the slot of the day. Of the arms left it takes the one seen least together
 * with the arms this video already has, so two experiments never measure each other. An experiment
 * with blockDays shows one arm for that many days, then the next.
 */
export function assignArms(pb, { date, slot, format, history }) {
  const out = [];
  for (const e of (pb.experiments ?? []).filter((x) => x.status === 'running')) {
    if (e.formats && !e.formats.includes(format)) continue;
    if (e.slots && !e.slots.includes(slot)) continue;
    if (e.blockDays) {
      const b = blockArm(e, date);
      if (b) out.push({ id: e.id, knob: e.knob, arm: b.arm, label: e.arms[b.arm].label ?? b.arm, instruction: e.arms[b.arm].instruction ?? null, params: e.arms[b.arm].params ?? null });
      continue;
    }
    const arms = Object.keys(e.arms);
    const count = Object.fromEntries(arms.map((a) => [a, 0]));
    for (const v of history?.videos ?? []) for (const x of v.experiments ?? []) if (x.id === e.id && x.arm in count) count[x.arm]++;
    const min = Math.min(...Object.values(count));
    const behind = arms.filter((a) => count[a] === min);
    const max = Math.max(...Object.values(count));
    const drawn = out.filter((o) => !pb.experiments.find((x) => x.id === o.id).blockDays);
    const together = (a) => (history?.videos ?? []).reduce((s, v) => {
      const has = (id, arm) => (v.experiments ?? []).some((x) => x.id === id && x.arm === arm);
      return s + (has(e.id, a) ? drawn.filter((o) => has(o.id, o.arm)).length : 0);
    }, 0);
    const open = max - min >= 2 ? behind : arms;
    const least = Math.min(...open.map(together));
    const pool = open.filter((a) => together(a) === least);
    const arm = pool[hash(`${e.id}|${date}|${slot}`) % pool.length];
    out.push({ id: e.id, knob: e.knob, arm, label: e.arms[arm].label ?? arm, instruction: e.arms[arm].instruction ?? null, params: e.arms[arm].params ?? null });
  }
  return out;
}

/** Publish time (Europe/Zurich, HH:MM) for a slot, after experiments on the "publish_time" knob. */
export function publishTime(pb, slot, arms = []) {
  const x = arms.find((a) => a.knob === 'publish_time' && a.params?.time);
  return x ? { time: x.params.time, why: `experiment ${x.id}, arm ${x.arm}` } : { time: pb.schedule.slots[slot] ?? pb.schedule.slots[1], why: 'playbook slot time' };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'playbook.mjs') {
  const pb = loadPlaybook();
  const bad = check(pb);
  if (bad.length) { console.error('playbook.json is not valid:\n- ' + bad.join('\n- ')); process.exit(1); }
  console.log(`playbook.json ok (version ${pb.version}, ${pb.videosPerDay} videos a day, ${pb.experiments.filter((e) => e.status === 'running').length} experiments running)`);
}
