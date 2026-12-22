// Writes the video's .json, uploads both files to Drive and records the video in history.json.
//   node src/finish.mjs --run runs/2026-12-01 [--problem "text"]...
//   node src/finish.mjs --run runs/2026-12-01 --uploaded <drive link>   (after uploading it by hand)
//   node src/finish.mjs --run runs/x --by-hand [--note "text"]          (an extra video the owner posts
//                                                                        himself: recorded, not uploaded)
import fs from 'node:fs';
import path from 'node:path';
import { args, log, readJson, writeJson, ROOT } from './util.mjs';
import { upload } from './upload.mjs';

export function videoName(plan) {
  const slug = plan.format === 'montage' ? 'toki' : plan.games[0].slug;
  return `${plan.date}_${slug}_${plan.format}`;
}

function record(runDir, extra = {}) {
  const plan = readJson(path.join(runDir, 'plan.json'));
  const script = readJson(path.join(runDir, 'script.json'), {});
  const produced = readJson(path.join(runDir, 'produce.json'), {});
  const qa = readJson(path.join(runDir, 'qa.json'), null);
  const props = readJson(path.join(runDir, 'props.json'), {});
  const up = readJson(path.join(runDir, 'upload-result.json'), {});
  const problems = [...(produced.problems ?? []), ...(script.problems ?? []), ...(extra.problems ?? [])];
  for (const c of plan.clips ?? []) if (!c.ok) problems.push(`recording ${c.game} scene ${c.scene}: ${c.error}`);
  if (qa && !qa.ok) problems.push(...qa.checks.filter((c) => !c.ok && !c.advice).map((c) => `check failed: ${c.name} (${c.detail})`));
  const game = plan.games[0];
  return {
    date: plan.date,
    slot: plan.slot ?? 1,
    game: plan.format === 'montage' ? null : game.slug,
    games: plan.games.map((g) => g.slug),
    title: plan.format === 'montage' ? 'Toki montage' : game.title,
    link: plan.format === 'montage' ? 'https://playtoki.app' : game.url,
    format: plan.format,
    round: plan.round,
    scene: plan.shoot.find((s) => s.primary)?.scene,
    shots: plan.shoot.map((s) => ({ game: s.game, scene: s.scene, seed: s.seed, primary: !!s.primary, timescale: s.timescale })),
    seed: plan.seed,
    // What the optimizer needs to learn from this video (OPTIMIZER.md).
    playbook_version: plan.playbook?.version ?? null,
    experiments: (plan.experiments ?? []).map((e) => ({ id: e.id, knob: e.knob, arm: e.arm })),
    publish_time: plan.publish?.time ?? null,
    ...(plan.showpiece_off ? { showpiece_off: plan.showpiece_off } : {}),
    ...(extra.note ?? script.note ? { note: extra.note ?? script.note } : {}),
    ...(plan.format === 'showpiece' ? { idea: { ...script.idea, card: plan.idea?.id ?? null, lines: script.lines ?? [] } } : {}),
    hook: script.hook ?? script.lines?.[0] ?? null,
    ...(props._opening ? { opening: { scene: props._opening.scene, at: props._opening.at, motion: props._opening.motion, hook_at: props._opening.hook_at } } : {}),
    question: script.question ?? null,
    pinned_comment: script.pinned_comment ?? null,
    youtube_title: script.youtube_title ?? null,
    description: script.description ?? null,
    instagram_caption: script.instagram_caption ?? null,
    voiceover: produced.voiceover ?? null,
    voice: produced.voice ?? null,
    music_prompt: produced.music_prompt ?? null,
    music: produced.music ?? null,
    length: props.duration ? +props.duration.toFixed(2) : null,
    cost: { credits: produced.credits ?? 0, usd: produced.usd ?? 0, paid: !!produced.paid },
    qa: qa ? { ok: qa.ok, failed: qa.checks.filter((c) => !c.ok && !c.advice).map((c) => c.name), retries: script.retries ?? 0 } : null,
    drive: up.video?.link ?? extra.uploaded ?? null,
    uploaded: up.via === 'apps-script' ? 'drive' : extra.uploaded ? 'drive (by hand)' : 'not uploaded',
    problems,
  };
}

function saveHistory(entry) {
  const file = path.join(ROOT, 'history.json');
  const h = readJson(file, { videos: [], skipped: [] });
  // One entry per day and game: finishing a video again replaces it, an extra video of another
  // game on the same day is kept next to it.
  h.videos = h.videos.filter((v) => !(v.date === entry.date && (v.game ?? null) === (entry.game ?? null)));
  h.videos.push(entry);
  h.videos.sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 1) - (b.slot ?? 1));
  writeJson(file, h);
}

export async function finish(runDir, extra = {}) {
  const plan = readJson(path.join(runDir, 'plan.json'));
  const name = videoName(plan);
  writeJson(path.join(runDir, 'upload.json'), { name });
  if (extra.byHand) {
    // Not in Drive: the owner has the file and posts it himself. The rotation still has to know.
    const entry = { ...record(runDir, extra), drive: null, uploaded: 'posted by hand' };
    saveHistory(entry);
    writeJson(path.join(runDir, name + '.json'), entry);
    log(`history updated: ${name}, posted by hand`);
    return entry;
  }
  if (extra.uploaded) {
    const entry = record(runDir, extra);
    saveHistory(entry);
    writeJson(path.join(runDir, name + '.json'), entry);
    log(`history updated: ${name} at ${extra.uploaded}`);
    return entry;
  }
  // Video first, so the .json next to it can carry its Drive link and the upload's outcome.
  fs.rmSync(path.join(runDir, 'upload-result.json'), { force: true });
  let entry;
  await upload(runDir, (result) => {
    entry = record(runDir, extra);
    if (result.error) entry.problems.push('not uploaded: ' + result.error);
    writeJson(path.join(runDir, name + '.json'), entry);
  });
  saveHistory(entry);
  log(`history.json: ${entry.date} ${entry.title} ${entry.format}, ${entry.cost.credits} credits, ${entry.uploaded}`);
  return entry;
}

/** A game that could not be recorded today. */
export function noteSkip(date, game, why) {
  const file = path.join(ROOT, 'history.json');
  const h = readJson(file, { videos: [], skipped: [] });
  h.skipped = (h.skipped ?? []).filter((s) => !(s.date === date && s.game === game));
  h.skipped.push({ date, game, why });
  writeJson(file, h);
}

if (process.argv[1] && path.basename(process.argv[1]) === 'finish.mjs') {
  const a = args(), argv = process.argv.slice(2);
  const problems = argv.flatMap((x, i) => (x === '--problem' ? [argv[i + 1]] : []));
  if (a.skip) { noteSkip(a.date, a.skip, a.why ?? 'recording failed'); process.exit(0); }
  finish(path.resolve(a.run), { problems, uploaded: a.uploaded, byHand: !!a['by-hand'], note: typeof a.note === 'string' ? a.note : undefined }).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
