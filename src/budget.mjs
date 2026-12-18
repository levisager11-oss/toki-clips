// The monthly budget. Paid APIs (ElevenLabs voice and music) are used only while
//  - this month's videos in history.json and long.json cost less than budget.monthlyUsd together with this one,
//  - the ElevenLabs account has enough credits left for this video, and
//  - the account shows no overage charges.
// Otherwise the run uses the free fallback (no voice, music from assets/music).
import path from 'node:path';
import { ROOT, readJson } from './util.mjs';
import { subscription } from './eleven.mjs';

export async function budgetState(estimateCredits) {
  const cfg = readJson(path.join(ROOT, 'config.json')).budget;
  const rate = cfg.planUsd / cfg.planCredits;
  const month = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }).slice(0, 7);
  const history = ['history.json', 'long.json'].flatMap((f) => readJson(path.join(ROOT, f), { videos: [] }).videos);
  const spent = history.filter((v) => (v.date ?? '').startsWith(month)).reduce((s, v) => s + (v.cost?.usd ?? 0), 0);
  const est = estimateCredits * rate;
  const sub = await subscription();
  const state = { month, spentUsd: +spent.toFixed(3), estimateUsd: +est.toFixed(3), limitUsd: cfg.monthlyUsd, creditsLeft: sub.left, overage: sub.overage, tier: sub.tier };
  if (sub.overage > 0) return { ...state, paid: false, why: `ElevenLabs shows ${sub.overage} USD of overage` };
  if (sub.left < estimateCredits) return { ...state, paid: false, why: `only ${sub.left} ElevenLabs credits left this billing month` };
  if (spent + est > cfg.monthlyUsd) return { ...state, paid: false, why: `this month's videos cost ${spent.toFixed(2)} USD; another would pass ${cfg.monthlyUsd} USD` };
  return { ...state, paid: true, why: `${spent.toFixed(2)} of ${cfg.monthlyUsd} USD used this month, ${sub.left} credits left` };
}
