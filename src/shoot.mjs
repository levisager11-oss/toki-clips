// Records all footage a plan needs, measures where the picture moves, and makes contact
// sheets (look/*.jpg) the daily run looks at before writing the script.
//   node src/shoot.mjs --run runs/2026-12-01
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { record, WIDE } from './record.mjs';
import { args, log, readJson, writeJson, ROOT } from './util.mjs';

/** Mean picture change per 0.1 s (0 = still, ~20+ = lots of motion). */
export function motion(file) {
  const out = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'fps=10,scale=96:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { maxBuffer: 64 << 20 }).toString();
  const vals = [...out.matchAll(/YAVG=([\d.]+)/g)].map((m) => +(+m[1]).toFixed(2));
  return [0, ...vals];
}

/** A sheet of frames every `every` seconds, with the time printed on each. */
export function contactSheet(file, out, every = 1, cols = 8, width = 180) {
  const dur = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString();
  const n = Math.max(1, Math.floor(dur / every));
  const rows = Math.ceil(n / cols);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf',
    `fps=1/${every},scale=${width}:-2,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='%{eif\\:t\\:d}s':x=6:y=6:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=${cols}x${rows}:padding=4`,
    '-frames:v', '1', out]);
  return out;
}

export async function shoot(runDir) {
  const plan = readJson(path.join(runDir, 'plan.json'));
  fs.mkdirSync(path.join(runDir, 'look'), { recursive: true });
  const clips = [];
  for (const job of plan.shoot) {
    const raw = path.join(runDir, `raw-${job.game}-s${job.scene}-${job.seed}${job.timescale && job.timescale !== 1 ? '-x' + job.timescale : ''}${job.wide ? '-wide' : ''}.mp4`);
    let info;
    try {
      if (fs.existsSync(raw) && fs.existsSync(raw.replace(/\.mp4$/, '.json'))) info = readJson(raw.replace(/\.mp4$/, '.json'));
      else info = await record({ game: job.game, scene: job.scene, seed: job.seed, seconds: job.seconds, timescale: job.timescale ?? 1, fps: job.fps, viewport: job.wide ? WIDE : undefined, out: runDir });
    } catch (e) {
      log(`recording failed: ${job.game} scene ${job.scene}: ${e.message}`);
      clips.push({ ...job, ok: false, error: String(e.message).slice(0, 500) });
      continue;
    }
    info.motion ??= motion(raw);
    writeJson(raw.replace(/\.mp4$/, '.json'), info);
    // One frame a second: the script places every line on the second that shows it ("at").
    const sheet = contactSheet(raw, path.join(runDir, 'look', path.basename(raw).replace(/\.mp4$/, '.jpg')), job.seconds > 40 ? 2 : 1);
    const still = info.motion.length > 20 && info.motion.slice(10).every((v) => v < 0.15);
    clips.push({ ...job, ok: !still, error: still ? 'the picture does not move' : undefined, src: path.basename(raw), sheet: path.relative(ROOT, sheet), about: info.sceneInfo?.about, moments: info.moments, errors: info.errors });
  }
  plan.clips = clips;
  writeJson(path.join(runDir, 'plan.json'), plan);
  log(`shot ${clips.filter((c) => c.ok).length}/${clips.length} clips; look at ${path.join(runDir, 'look')}`);
  return clips;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'shoot.mjs') {
  const a = args();
  shoot(path.resolve(a.run)).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
