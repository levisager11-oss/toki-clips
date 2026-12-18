// Records raw footage of a game in recording mode (?record=1&scene=<n>&seed=<s>).
// Time in the page is virtual (vt-shim.js): every frame is exactly 1/fps of game time apart,
// however slow software rendering is, so the footage is always smooth.
//
//   node src/record.mjs --game blocktown --scene 0 --seed 42 --seconds 60 --out runs/x
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { game as gameById, args, ROOT, log, readJson } from './util.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Landscape, for the long videos (LONG.md): 1920x1080 at dpr 2. */
export const WIDE = { width: 960, height: 540 };

export async function record({ game, scene, seed, seconds, out, timescale = 1, fps, viewport }) {
  const g = typeof game === 'string' ? gameById(game) : game;
  const rec = g.record;
  fps = fps ?? rec.fps ?? 60;
  fs.mkdirSync(out, { recursive: true });
  const dir = path.resolve(ROOT, g.path, rec.serve ?? '.');
  if (!fs.existsSync(dir)) throw new Error(`no build at ${dir}: run prepare first`);
  const { server, url } = await serve(dir);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const file = path.join(out, `raw-${g.slug}-s${scene}-${seed}${timescale !== 1 ? '-x' + timescale : ''}${viewport ? '-wide' : ''}.mp4`);
  const info = { game: g.slug, scene, seed, fps, timescale, seconds, file: path.basename(file) };
  try {
    const page = await browser.newPage({ viewport: viewport ?? rec.viewport ?? { width: 540, height: 960 }, deviceScaleFactor: rec.dpr ?? 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await page.addInitScript({ path: path.join(HERE, 'vt-shim.js') });
    // A driver plays games that have no recording mode of their own (see RECORDING.md).
    if (rec.driver) await page.addInitScript({ path: path.resolve(ROOT, rec.driver) });
    const query = new URLSearchParams({ record: '1', scene: String(scene), seed: String(seed), ...(rec.query ?? {}) });
    await page.goto(`${url}/${rec.page ?? ''}?${query}`, { waitUntil: 'load', timeout: 120000 });
    // Let the game load: pass virtual time in small steps until it says it is ready.
    const t0 = Date.now();
    for (;;) {
      const ready = await page.evaluate(() => { window.__vt.step(16); return !!(window.__record && window.__record.ready); });
      if (ready) break;
      if (Date.now() - t0 > (rec.loadTimeout ?? 240) * 1000) throw new Error(`recording mode never became ready${errors.length ? ': ' + errors.join(' | ') : ''}`);
      await new Promise((r) => setTimeout(r, 20));
    }
    const meta = await page.evaluate(() => { const r = window.__record; return { scene: r.scene, scenes: r.scenes, size: r.canvas ? [r.canvas.width, r.canvas.height] : null }; });
    Object.assign(info, { sceneInfo: meta.scene, scenes: meta.scenes });
    const mode = rec.capture ?? 'canvas';
    log(`recording ${g.slug} scene ${scene} (${meta.scene?.name}) seed ${seed}: ${seconds}s at ${fps} fps x${timescale}, ${mode} ${meta.size ?? ''}, load ${((Date.now() - t0) / 1000).toFixed(1)}s`);

    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(fps), file], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', (c) => (c ? rej(new Error('ffmpeg failed ' + c)) : res())));
    const frames = Math.round(seconds * fps);
    const stepMs = (1000 / fps) * timescale;
    const quality = rec.jpeg ?? 0.93;
    const started = Date.now();
    for (let i = 0; i < frames; i++) {
      let jpg;
      if (mode === 'canvas') {
        const data = await page.evaluate(([ms, q]) => { window.__vt.step(ms); return window.__record.canvas.toDataURL('image/jpeg', q); }, [stepMs, quality]);
        jpg = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
      } else {
        await page.evaluate((ms) => window.__vt.step(ms), stepMs);
        jpg = await page.screenshot({ type: 'jpeg', quality: Math.round(quality * 100) });
      }
      if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % (fps * 5) === 0 && i) {
        const per = (Date.now() - started) / i;
        log(`  ${(i / fps).toFixed(0)}s of ${seconds}s, ${per.toFixed(0)} ms/frame, ~${Math.round((per * (frames - i)) / 1000)}s left`);
      }
    }
    ff.stdin.end();
    await done;
    const end = await page.evaluate(() => ({ moments: window.__record.moments ?? [], stats: window.__record.stats ?? {} }));
    // Moments are in game seconds; in the footage they are divided by the time scale.
    info.moments = end.moments.map((m) => ({ ...m, t: +(m.t / timescale).toFixed(2) }));
    info.stats = end.stats;
    info.errors = errors.slice(0, 20);
    info.msPerFrame = Math.round((Date.now() - started) / frames);
    fs.writeFileSync(file.replace(/\.mp4$/, '.json'), JSON.stringify(info, null, 2));
    log(`saved ${path.relative(ROOT, file)} (${info.msPerFrame} ms/frame)`);
    return info;
  } finally {
    await browser.close();
    server.closeAllConnections?.();
    server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = args();
  // --entry file.json tests a games.json entry that is not in games.json yet.
  let game = a.game;
  if (a.entry) { game = readJson(path.resolve(a.entry)); game.path = path.resolve(ROOT, '..', game.dir); }
  record({ game, scene: +(a.scene ?? 0), seed: +(a.seed ?? 1), seconds: +(a.seconds ?? 10), out: a.out ?? 'runs/test', timescale: +(a.timescale ?? 1), fps: a.fps ? +a.fps : undefined, viewport: a.wide ? WIDE : undefined }).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
