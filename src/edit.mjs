// Turns footage + voice + script into the timeline the Remotion composition draws (Props in
// remotion/Clip.tsx). All times are in seconds of the finished video.
import QRCode from 'qrcode';
import { FORMATS } from './formats.mjs';

/** A QR code as one SVG path (one unit per module), for the end card: TV and desktop viewers scan it with their phone. */
export function qrFor(url) {
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
  return { url, size, d };
}

const MIN_LEN = 15, MAX_LEN = 25;

/** Words with times from ElevenLabs' character alignment; audio tags like [excited] are skipped. */
export function wordsFrom(alignment) {
  const ch = alignment.characters, s = alignment.character_start_times_seconds, e = alignment.character_end_times_seconds;
  const words = [];
  let cur = null, inTag = false;
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (c === '[') { inTag = true; if (cur) { words.push(cur); cur = null; } continue; }
    if (inTag) { if (c === ']') inTag = false; continue; }
    if (/\s/.test(c)) { if (cur) { words.push(cur); cur = null; } continue; }
    if (!cur) cur = { text: '', start: s[i], end: e[i], i0: i, i1: i };
    cur.text += c; cur.end = e[i]; cur.i1 = i;
  }
  if (cur) words.push(cur);
  // Captions show words without trailing commas and full stops; ! and ? stay.
  return words.map((w) => ({ ...w, show: w.text.replace(/^[\s"'“(…-]+|[\s"'”),.;:…-]+$/g, '').replace(/\.\.\.$/, '') })).filter((w) => w.show);
}

/** Groups words into caption chunks of up to 3 words / 16 letters, broken at punctuation. */
export function captionChunks(words, from, to) {
  const caps = [];
  let cur = [];
  const flush = () => { if (cur.length) caps.push(cur); cur = []; };
  for (const w of words) {
    if (w.start < from - 0.02 || w.start >= to) continue;
    const len = cur.reduce((n, x) => n + x.show.length + 1, 0);
    if (cur.length >= 3 || len + w.show.length > 16 || (cur.length && w.start - cur.at(-1).end > 0.45)) flush();
    cur.push(w);
    if (/[.!?,:;…]$/.test(w.text)) flush();
  }
  flush();
  return caps.map((ws, k) => {
    const next = caps[k + 1];
    const end = Math.min(next ? next[0].start : ws.at(-1).end + 0.35, ws.at(-1).end + 0.6, to);
    return { start: ws[0].start, end, words: ws.map((w) => ({ text: w.show, start: w.start, end: w.end })) };
  });
}

/** Character offsets of each beat inside the joined voiceover text. */
export function joinBeats(beats) {
  let text = '';
  const spans = [];
  for (const b of beats) {
    if (text) text += ' ';
    spans.push([text.length, text.length + b.say.length]);
    text += b.say;
  }
  return { text, spans };
}

function beatTimes(words, spans) {
  return spans.map(([a, b]) => {
    const ws = words.filter((w) => w.i0 >= a && w.i0 < b);
    return ws.length ? { start: ws[0].start, end: ws.at(-1).end } : null;
  });
}

// ------------------------------------------------------------------ choosing footage

/** Per clip: how much moves in each 0.1 s (from motion.mjs), and when its big moments are. */
function windowScore(clip, from, dur) {
  const m = clip.motion ?? [];
  let s = 0, n = 0;
  for (let t = from; t < from + dur; t += 0.1) { s += m[Math.floor(t * 10)] ?? 0; n++; }
  let score = n ? s / n : 0;
  for (const mo of clip.moments ?? []) if (mo.t >= from - 0.2 && mo.t <= from + dur * 0.7) score += 6;
  return score;
}

/**
 * @param late  bonus for footage later in the recording (0 = none). The opening shot uses it:
 *              later footage usually shows the payoff (a grown town, a full board), not an empty start.
 */
function pickWindow(clip, dur, used, rnd, late = 0) {
  const lo = 0.4, hi = Math.max(lo, clip.seconds - dur - 0.2);
  let best = lo, bestScore = -Infinity;
  for (let k = 0; k < 40; k++) {
    const from = lo + (hi - lo) * (k / 39);
    // Never show the same part of the footage twice.
    const overlap = used.some(([a, b]) => from < b && from + dur > a);
    const score = windowScore(clip, from, dur) - (overlap ? 1000 : 0) + rnd() * 0.8 + late * (k / 39);
    if (score > bestScore) { bestScore = score; best = from; }
  }
  used.push([best, best + dur]);
  return +best.toFixed(3);
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ the timeline

/**
 * @param o.format   one of FORMATS
 * @param o.clips    [{ src, seconds, moments, motion, game, title, fit, focusX }]
 * @param o.script   { hook, beats: [{ say, card? }], cta: true if the last beat is the call to action }
 * @param o.voice    { src, alignment, duration } or null (no voice: captions come from the beats)
 * @param o.game     { title, slug } or null for the montage
 */
export function buildTimeline(o) {
  const F = FORMATS[o.format];
  if (!F) throw new Error(`unknown format ${o.format}`);
  const rnd = mulberry32(o.seed ?? 1);
  const fps = o.fps ?? 60;
  const VO_AT = 0.12;
  const { spans } = joinBeats(o.script.beats);
  let words = [], beats = [];
  if (o.voice) {
    words = wordsFrom(o.voice.alignment);
    beats = beatTimes(words, spans);
  } else {
    // No voice (budget fallback): give each beat a reading time.
    let t = 0.2;
    for (const b of o.script.beats) {
      const n = b.say.replace(/\[[^\]]*\]/g, '').split(/\s+/).filter(Boolean);
      const ws = n.map((x, i) => ({ text: x, show: x.replace(/[,.;:]+$/, ''), start: t + i * 0.32, end: t + i * 0.32 + 0.3 }));
      words.push(...ws);
      beats.push({ start: t, end: t + n.length * 0.32 });
      t += n.length * 0.32 + 0.35;
    }
  }
  if (beats.some((b) => !b)) throw new Error('could not find every beat in the voice timing');
  const voEnd = o.voice ? o.voice.duration : beats.at(-1).end;

  // The last beat is the call to action, spoken over the end card. The rest is gameplay.
  const cta = beats.at(-1);
  const mainEnd = beats.length > 1 ? beats.at(-2).end : cta.end;
  const ctaLen = cta.end - cta.start;
  const endLen = Math.max(F.endCard ?? 2.6, ctaLen + 0.7);
  let gameplay = Math.max(mainEnd + VO_AT + 0.35, F.minGameplay ?? 0, MIN_LEN - endLen);
  let total = gameplay + endLen;
  if (total > MAX_LEN + 0.01) throw new Error(`too long: ${total.toFixed(1)}s (voice ${voEnd.toFixed(1)}s). Shorten the voiceover to about ${(MAX_LEN - 3).toFixed(0)}s.`);
  total = +total.toFixed(3);
  const endStart = +gameplay.toFixed(3);
  // Voice pieces: everything before the call to action at the start, the call to action on the end card.
  const ctaAt = endStart + 0.25;
  const shift = (t) => (t >= cta.start - 0.01 ? t - cta.start + ctaAt : t + VO_AT);
  const W = words.map((w) => ({ ...w, start: shift(w.start), end: shift(w.end) }));
  const B = beats.map((b) => ({ start: shift(b.start), end: shift(b.end) }));
  const voPieces = o.voice ? [
    { src: o.voice.src, from: 0, to: cta.start - 0.02, at: VO_AT },
    { src: o.voice.src, from: cta.start - 0.02, to: o.voice.duration + 0.1, at: ctaAt - 0.02 },
  ] : [];

  // Hook: on screen until the first beat is said (at least 1.3 s, at most 2.6 s).
  const hookEnd = o.script.hook ? Math.min(2.6, Math.max(1.3, B[0].end + 0.15)) : 0;
  const hook = o.script.hook ? { text: o.script.hook, start: 0, end: +hookEnd.toFixed(3) } : null;

  // Cut points: every beat start, then split long shots.
  const cuts = new Set([0]);
  for (const b of B.slice(0, -1)) if (b.start > 0.6 && b.start < endStart - 0.6) cuts.add(+b.start.toFixed(3));
  if (hook) cuts.add(+hookEnd.toFixed(3));
  if (F.cutsAt) for (const c of F.cutsAt(endStart, B)) cuts.add(c);
  let pts = [...cuts].filter((c) => c < endStart - 0.5).sort((a, b) => a - b);
  // Merge cuts that are too close, then split shots that are too long.
  pts = pts.filter((c, i) => i === 0 || c - pts[i - 1] >= F.shot[0] * 0.8);
  const shots = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = i + 1 < pts.length ? pts[i + 1] : endStart;
    const n = Math.max(1, Math.round((b - a) / ((F.shot[0] + F.shot[1]) / 2)));
    for (let k = 0; k < n; k++) shots.push([a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n]);
  }

  // Footage for each shot.
  const used = new Map();
  const segs = [];
  let start = 0;
  shots.forEach(([a, b], i) => {
    const dur = +(b - a).toFixed(3);
    // A beat may ask for a scene ("scene": n); otherwise the clips take turns.
    const beat = B.findIndex((x, k) => a + 0.05 >= (k === 0 ? 0 : x.start) && (k + 1 >= B.length || a + 0.05 < B[k + 1].start));
    const bt = o.script.beats[Math.max(0, beat)] ?? {};
    // A beat may also name its game ("game": slug), as in the montage.
    const byScene = bt.game != null ? o.clips.filter((c) => c.game === bt.game) : bt.scene != null ? o.clips.filter((c) => c.scene === bt.scene) : [];
    const clip = byScene.length ? byScene[i % byScene.length] : F.clipFor ? F.clipFor(i, shots.length, o.clips) : o.clips[i % o.clips.length];
    const u = used.get(clip.src) ?? []; used.set(clip.src, u);
    // Fast-forward: the whole recording, sped up further to fit the shot (one shot per clip).
    const speed = F.continuous ? Math.max(1, +((clip.seconds - 0.5) / Math.max(0.1, endStart - a)).toFixed(3)) : 1;
    // The opening shot is the payoff: where the first beat says it is ("at": seconds into its
    // scene's footage, read off the contact sheet), otherwise the best window, leaning late.
    const at = i === 0 && !F.continuous ? o.script.beats[0]?.at : undefined;
    let from;
    if (F.continuous) from = +(0.2 + a * speed).toFixed(3);
    else if (typeof at === 'number') {
      from = +Math.min(Math.max(0.4, at), Math.max(0.4, clip.seconds - dur - 0.2)).toFixed(3);
      u.push([from, from + dur]);
    } else from = pickWindow(clip, dur, u, rnd, i === 0 ? 4 : 0);
    // Frame 1 is sharp: no transition into the first shot (it is also the frame the feed shows first).
    const trans = i === 0 ? 'cut' : F.transitions[i % F.transitions.length];
    const punch = B.map((x) => x.start - a).filter((d) => d > 0.35 && d < dur - 0.3).map((d) => +d.toFixed(3));
    for (const mo of clip.moments ?? []) { const d = mo.t - from; if (d > 0.35 && d < dur - 0.3 && punch.length < 2) punch.push(+d.toFixed(3)); }
    const z = F.zooms[i % F.zooms.length];
    segs.push({ src: clip.src, from, dur, start: +start.toFixed(3), trans, ...(speed !== 1 ? { speed } : {}), punch: F.punch ? punch : [], zoom: z, fit: clip.fit ?? 'cover', focusX: clip.focusX ?? 0.5, ...(F.label && (i === 0 || segs[i - 1].src !== clip.src) ? { label: F.label(i, shots.length, clip) } : {}) });
    start += dur;
  });
  // Keep the last shot running under the end card's blur.
  const last = segs.at(-1);
  last.dur = +(endStart - last.start).toFixed(3);

  // Captions: everything said, except while the hook is on screen and on the end card.
  const caps = captionChunks(W, hook ? hook.end - 0.05 : 0, endStart);

  // Ducking: the music goes down wherever the voice speaks.
  const duck = [];
  if (o.voice) for (const w of W) {
    const lastD = duck.at(-1);
    if (lastD && w.start - lastD[1] < 0.35) lastD[1] = w.end; else duck.push([w.start, w.end]);
  }

  // Reason cards (three-reasons).
  const cards = [];
  o.script.beats.forEach((b, i) => { if (b.card) cards.push({ kind: 'reason', n: cards.length + 1, text: b.card, start: +B[i].start.toFixed(3), end: +(i + 1 < B.length - 1 ? B[i + 1].start : endStart).toFixed(3) }); });

  // Sound effects.
  const sfx = [];
  if (hook) sfx.push({ src: 'sfx/slam.mp3', at: 0.02, vol: 0.55 });
  segs.forEach((s, i) => {
    if (i === 0) return;
    if (s.trans === 'whip' || s.trans === 'slide') sfx.push({ src: i % 2 ? 'sfx/whoosh.mp3' : 'sfx/whoosh2.mp3', at: s.start - 0.12, vol: 0.45 });
    if (s.trans === 'zoom') sfx.push({ src: 'sfx/whoosh2.mp3', at: s.start - 0.1, vol: 0.4 });
    if (s.trans === 'flash') sfx.push({ src: 'sfx/impact.mp3', at: s.start, vol: 0.32 });
    for (const p of s.punch ?? []) sfx.push({ src: 'sfx/impact.mp3', at: s.start + p, vol: 0.22 });
  });
  for (const c of cards) sfx.push({ src: 'sfx/pop.mp3', at: c.start, vol: 0.5 });
  sfx.push({ src: 'sfx/riser.mp3', at: endStart - 1.5, vol: 0.28 });
  sfx.push({ src: 'sfx/chime.mp3', at: endStart + 0.08, vol: 0.6 });
  sfx.sort((a, b) => a.at - b.at);

  const badge = F.badge ? F.badge({ ...o, timescale: Math.round((o.timescale ?? 1) * (segs[0].speed ?? 1)) }, endStart) : null;
  const end = o.game
    ? { start: endStart, title: o.game.title, url: `playtoki.app/game/${o.game.slug}`, line1: `Play ${o.game.title} free on`, line2: 'playtoki.app' }
    : { start: endStart, title: 'Toki', url: 'playtoki.app', line1: 'All free on', line2: 'playtoki.app' };
  end.qr = qrFor(`https://${end.url}`);

  return {
    fps, duration: total, segs, caps, cards, hook, badge, end,
    audio: { voPieces, music: null, musicVol: o.voice ? 0.5 : 0.6, duckVol: 0.21, duck, sfx },
    watermark: true,
    // Per game (games.json → video): captions on a dark box where the game has text of its own.
    look: { captionBox: !!o.game?.video?.captionBox },
    _words: W, _beats: B,
  };
}
