// Where the voice may be cut. ElevenLabs' word timings can be off by up to half a second next to an audio tag
// (measured in the finished videos of Dec 2026), so a cut at "the start of the next word" went through that word: its first
// sound was heard, then silence, then the rest. The sound itself says where the pause is.
import { spawnSync } from 'node:child_process';

const STEP = 0.01; // seconds per level

/** Loudness (dB) of every 10 ms. */
export function levelsOf(pcm, rate) {
  const n = Math.round(rate * STEP), out = [];
  for (let i = 0; i + n <= pcm.length; i += n) { let s = 0; for (let k = i; k < i + n; k++) s += pcm[k] * pcm[k]; out.push(10 * Math.log10(s / n + 1e-10)); }
  return out;
}

export function levelsOfFile(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 256 << 20 });
  if (r.status !== 0 || !r.stdout.length) throw new Error(`could not read the voice ${file}: ${String(r.stderr).slice(0, 200)}`);
  return levelsOf(new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3))), 16000);
}

const loudOf = (levels) => [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.9)] ?? 0;

/** When the voice starts, in seconds. */
export const onsetOf = (levels) => { const loud = loudOf(levels); return Math.max(0, levels.findIndex((x) => x > loud - 32)) * STEP; };

/** How far (dB) the voice is below its usual level at a cut: the loudest of the 40 ms on the side that is played. */
export function quietAt(levels, at, side) {
  const i = Math.round(at / STEP), part = side === 'before' ? levels.slice(Math.max(0, i - 4), i) : levels.slice(i, i + 4);
  return part.length ? +(loudOf(levels) - Math.max(...part)).toFixed(1) : 99;
}

/**
 * The pause between two lines, { start, end } in seconds of the voice.
 * @param prevEnd    where the timings say the last word before it ends
 * @param nextStart  where they say the first word after it starts
 */
export function pauseNear(levels, prevEnd, nextStart) {
  const loud = loudOf(levels);
  const lo = Math.max(0, Math.round((prevEnd - 0.6) / STEP)), hi = Math.min(levels.length, Math.round((nextStart + 0.3) / STEP));
  // Quiet enough to be a pause; when the voice hardly stops, whatever is quietest.
  for (const under of [32, 26, 20]) {
    let best = null;
    for (let i = lo; i < hi; i++) {
      if (levels[i] > loud - under) continue;
      let j = i; while (j < hi && levels[j] <= loud - under) j++;
      // The longest one, but a pause between two lines rather than a stop inside a word further away.
      const mid = (i + j) / 2 * STEP, away = Math.max(0, prevEnd - mid, mid - nextStart), value = (j - i) * STEP - 0.2 * away;
      if (j - i >= 8 && (!best || value > best.value)) best = { start: i * STEP, end: j * STEP, value };
      i = j;
    }
    if (best) return { start: +best.start.toFixed(3), end: +best.end.toFixed(3) };
  }
  let q = lo; for (let i = lo; i < hi; i++) if (levels[i] < levels[q]) q = i;
  return { start: +(q * STEP).toFixed(3), end: +((q + 1) * STEP).toFixed(3) };
}
