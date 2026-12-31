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
export const OPENING = 1.2; // seconds of the best moment a fast-forward opens on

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

// A caption is one line: at most this many letters (it has to fit the width at a size that
// reads on a phone) and words.
const CAP_LETTERS = 16, CAP_WORDS = 3;

/**
 * Splits a phrase into the fewest lines that fit, as even in length as they can be: "you build
 * the track" becomes "you build / the track", never "you build the / track".
 */
function balance(ws) {
  const len = (a, b) => ws.slice(a, b).reduce((n, w) => n + w.show.length, 0) + (b - a - 1);
  const n = ws.length, best = Array(n + 1).fill(null);
  best[n] = { lines: 0, sq: 0, next: n };
  for (let i = n - 1; i >= 0; i--) for (let j = i + 1; j <= Math.min(n, i + CAP_WORDS); j++) {
    if (j - i > 1 && len(i, j) > CAP_LETTERS) break;
    const c = { lines: 1 + best[j].lines, sq: len(i, j) ** 2 + best[j].sq, next: j };
    if (!best[i] || c.lines < best[i].lines || (c.lines === best[i].lines && c.sq < best[i].sq)) best[i] = c;
  }
  const out = [];
  for (let i = 0; i < n; i = best[i].next) out.push(ws.slice(i, best[i].next));
  return out;
}

/** Groups words into one-line captions: phrases end at punctuation or a pause, long ones are split evenly. */
export function captionChunks(words, from, to) {
  const caps = [];
  let cur = [];
  const flush = () => { if (cur.length) caps.push(...balance(cur)); cur = []; };
  for (const w of words) {
    if (w.start < from - 0.02 || w.start >= to) continue;
    if (cur.length && w.start - cur.at(-1).end > 0.45) flush();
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

export function beatTimes(words, spans) {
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

const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * The edit tells what happens in the order it happens. Every beat of the script gets one "take":
 * a continuous stretch of one scene's footage that plays while the beat is spoken. A long take is
 * cut into shots that differ only in framing (wide, punched in), so the pace stays high while
 * the viewer can still follow the action. Time or scene only jumps between beats.
 *
 * @param o.format   one of FORMATS
 * @param o.clips    [{ src, seconds, moments, motion, game, scene, title, fit, focusX }]
 * @param o.script   { hook, question, beats: [{ say, scene?, game?, at?, until?, card?, ask? }] };
 *                   the last beat is the call to action. "at"/"until" are seconds into the
 *                   scene's footage (as printed on the contact sheet).
 * @param o.voice    { src, alignment, duration, split } or null (no voice: captions come from the beats). split: the real
 *                   pause before the call to action (src/voice.mjs), where the voice is cut in two
 * @param o.game     { title, slug } or null for the montage
 * @param o.cta      'link' sends the viewer to the linked video, anything else to the address
 */
export function buildTimeline(o) {
  const F = FORMATS[o.format];
  if (!F) throw new Error(`unknown format ${o.format}`);
  const rnd = mulberry32(o.seed ?? 1);
  const fps = o.fps ?? 60;
  const VO_AT = 0.12;
  const sb = o.script.beats;
  const { spans } = joinBeats(sb);
  let words = [], beats = [];
  if (o.voice) {
    words = wordsFrom(o.voice.alignment);
    beats = beatTimes(words, spans);
  } else {
    // No voice (budget fallback): give each beat a reading time.
    let t = 0.2;
    for (const b of sb) {
      const n = b.say.replace(/\[[^\]]*\]/g, '').split(/\s+/).filter(Boolean);
      const ws = n.map((x, i) => ({ text: x, show: x.replace(/[,.;:]+$/, ''), start: t + i * 0.32, end: t + i * 0.32 + 0.26 }));
      words.push(...ws);
      beats.push({ start: t, end: t + n.length * 0.32 });
      t += n.length * 0.32 + 0.35;
    }
  }
  if (beats.some((b) => !b)) throw new Error('could not find every beat in the voice timing');
  const voEnd = o.voice ? o.voice.duration : beats.at(-1).end;

  // The last beat is the call to action. It is spoken while the game's link slides in over the
  // gameplay, which keeps running to the last frame.
  const cta = beats.at(-1);
  // The voice is cut in the pause that is really there, not where the timings put the next word (they are often late).
  const split = beats.length > 1 ? o.voice?.split : null;
  const cut = split ? Math.max(split.start, split.end - 0.1) : cta.start - 0.02;
  const mainEnd = beats.length > 1 ? split?.start ?? beats.at(-2).end : cta.end;
  const ctaLen = cta.end - cut;
  const endLen = Math.max(F.endCard ?? 2.6, ctaLen + 0.7);
  const gameplay = Math.max(mainEnd + VO_AT + 0.35, F.minGameplay ?? 0, MIN_LEN - endLen);
  let total = gameplay + endLen;
  if (total > MAX_LEN + 0.01) throw new Error(`too long: ${total.toFixed(1)}s (voice ${voEnd.toFixed(1)}s). Shorten the voiceover to about ${(MAX_LEN - 3).toFixed(0)}s.`);
  total = +total.toFixed(3);
  const endStart = +gameplay.toFixed(3);
  // Voice pieces: everything before the call to action at the start, the call to action at the end.
  const ctaAt = endStart + 0.25;
  const shift = (t) => (t >= cta.start - 0.01 ? t - cut - 0.02 + ctaAt : t + VO_AT);
  const W = words.map((w) => ({ ...w, start: shift(w.start), end: shift(w.end) }));
  const B = beats.map((b) => ({ start: shift(b.start), end: shift(b.end) }));
  const voPieces = o.voice ? [
    { src: o.voice.src, from: 0, to: split ? Math.min(cut, split.start + 0.08) : cut, at: VO_AT },
    { src: o.voice.src, from: cut, to: o.voice.duration + 0.1, at: ctaAt - 0.02 },
  ] : [];

  // Hook: on screen until the first beat is said (at least 1.3 s, at most 2.6 s).
  const hookEnd = o.script.hook ? Math.min(2.6, Math.max(1.3, B[0].end + 0.15)) : 0;
  // "hook_at": "high" moves it up when the thing it talks about is low in the picture (not in a
  // montage: the game's name is up there).
  const hook = o.script.hook ? { text: o.script.hook, start: 0, end: +hookEnd.toFixed(3), ...(o.script.hook_at === 'high' && !F.label ? { pos: 'high' } : {}) } : null;

  // ---- takes: one per beat. The picture changes a moment before the line starts.
  const LEAD = 0.08, n = sb.length;
  const clipOf = (k) => {
    const b = sb[k];
    const mine = b.game != null ? o.clips.filter((c) => c.game === b.game) : b.scene != null ? o.clips.filter((c) => c.scene === b.scene) : [];
    return mine[0] ?? null;
  };
  let takes = [];
  if (F.continuous) {
    // Fast-forward: the whole recording in one take, sped up (or, if it is short, slowed) to fit the video.
    const clip = clipOf(0) ?? o.clips[0];
    // A run starts empty, and the first second decides. "opening": { "at": s } shows its best second first, then the run from the start.
    const tease = typeof o.script.opening?.at === 'number' ? OPENING : 0;
    if (tease) takes.push({ k: 0, clip, start: 0, end: tease, at: o.script.opening.at, from: +clampN(o.script.opening.at, 0.2, Math.max(0.2, clip.seconds - 0.2 - tease)).toFixed(3), speed: 1, jump: false });
    takes.push({ k: 0, clip, start: tease, end: total, from: 0.2, speed: +Math.max(0.1, (clip.seconds - 0.5) / (total - tease)).toFixed(3), jump: !!tease });
  } else {
    const starts = sb.map((_, k) => (k === 0 ? 0 : k === n - 1 ? endStart : Math.max(0, B[k].start - LEAD)));
    for (let k = 0; k < n; k++) {
      const b = sb[k], last = k === n - 1;
      const prev = takes.at(-1);
      const own = clipOf(k), placed = typeof b.at === 'number';
      // The call to action stays on the running gameplay unless it names footage of its own.
      // A beat too short to read as a shot stays on the picture before it.
      if (prev && ((last && !own && !placed) || (!last && starts[k + 1] - starts[k] < 0.6))) continue;
      // No scene named: a beat with a place stays in the scene before it, others move on to the next clip.
      const clip = own ?? (F.clipFor ? F.clipFor(k, Math.max(1, n - 1), o.clips) : !prev ? o.clips[0] : placed ? prev.clip : o.clips[(o.clips.indexOf(prev.clip) + 1) % o.clips.length]);
      takes.push({ k, clip, start: starts[k], at: placed ? b.at : undefined, until: typeof b.until === 'number' ? b.until : undefined });
    }
    takes.forEach((t, i) => { t.end = i + 1 < takes.length ? takes[i + 1].start : total; });
    // Where in the footage each take plays.
    const used = new Map();
    takes.forEach((t, i) => {
      const dur = t.end - t.start, prev = takes[i - 1], room = t.clip.seconds - 0.2;
      const u = used.get(t.clip.src) ?? []; used.set(t.clip.src, u);
      let from, speed = 1;
      if (t.at != null) {
        from = clampN(t.at, 0.2, Math.max(0.2, room - 0.5));
        // "until": show the stretch from "at" to "until" in this beat, faster or slower as needed.
        if (t.until != null && t.until > t.at + 0.3) speed = clampN((Math.min(t.until, room) - from) / dur, 0.5, 4);
        t.jump = !(prev && prev.clip === t.clip && Math.abs(prev.from + (prev.end - prev.start) * prev.speed - from) < 0.25);
      } else if (prev && prev.clip === t.clip && prev.from + (prev.end - prev.start) * prev.speed + dur <= room) {
        // Same scene as the beat before: the action simply goes on.
        from = prev.from + (prev.end - prev.start) * prev.speed;
        t.jump = false;
      } else {
        // No place given: the liveliest stretch nobody has seen yet (the opening leans late,
        // where the payoff usually is).
        from = pickWindow(t.clip, Math.min(dur, room - 0.4), u, rnd, i === 0 ? 4 : 0);
        t.jump = true;
      }
      // Never run past the end of the recording: start earlier, or as a last resort play slower.
      if (from + dur * speed > room) from = Math.max(0.2, room - dur * speed);
      if (from + dur * speed > room) speed = Math.max(0.02, (room - from) / dur);
      t.from = +from.toFixed(3); t.speed = +speed.toFixed(3);
      u.push([t.from, t.from + dur * t.speed]);
    });
    takes[0].jump = false;
  }

  // ---- shots: a take longer than the format's shot length is cut into framings.
  const avg = (F.shot[0] + F.shot[1]) / 2;
  const segs = [];
  takes.forEach((t, ti) => {
    const dur = t.end - t.start;
    const pieces = F.continuous ? 1 : Math.max(1, Math.round(dur / avg));
    for (let j = 0; j < pieces; j++) {
      const a = t.start + (dur * j) / pieces, b = t.start + (dur * (j + 1)) / pieces;
      const i = segs.length, d = +(b - a).toFixed(3);
      const from = +(t.from + (a - t.start) * t.speed).toFixed(3);
      // Sharp cut inside a take and into the first shot; an accent only where time or place jumps.
      const trans = j === 0 && t.jump ? F.transitions[ti % F.transitions.length] : 'cut';
      const punch = [];
      if (F.punch) for (const mo of t.clip.moments ?? []) { const at = (mo.t - from) / t.speed; if (at > 0.35 && at < d - 0.3 && !punch.length) punch.push(+at.toFixed(3)); }
      const label = F.label && (ti === 0 || takes[ti - 1].clip !== t.clip) && j === 0 ? F.label(ti, takes.length, t.clip) : undefined;
      // The label stays for as long as that clip is on screen, over however many beats.
      let until = ti;
      while (label && until + 1 < takes.length && takes[until + 1].clip === t.clip) until++;
      segs.push({ src: t.clip.src, from, dur: d, start: +a.toFixed(3), trans, ...(t.speed !== 1 ? { speed: t.speed } : {}), punch, zoom: F.zooms[i % F.zooms.length], fit: t.clip.fit ?? 'cover', focusX: t.clip.focusX ?? 0.5, ...(t.clip.captionBox ? { box: true } : {}), ...(label ? { label, labelEnd: +takes[until].end.toFixed(3) } : {}) });
    }
  });
  // Frame-exact: every shot starts where the one before ends.
  segs.forEach((s, i) => { s.dur = +((i + 1 < segs.length ? segs[i + 1].start : total) - s.start).toFixed(3); });

  // The question for the comments: on screen from the beat that asks it to the last frame.
  const askAt = sb.findIndex((b) => b.ask);
  const ask = o.script.question ? { text: o.script.question, start: +(askAt >= 0 ? B[askAt].start : endStart).toFixed(3), end: total } : null;

  // Captions: everything said, except while the hook is on screen, while the question is asked
  // (its bubble says it) and during the call to action (the panel says it).
  const asked = ask && askAt >= 0 ? B[askAt] : null;
  const caps = captionChunks(asked ? W.filter((w) => w.start < asked.start - 0.02 || w.start > asked.end + 0.02) : W, hook ? hook.end - 0.05 : 0, endStart);
  // A montage mixes games: a caption gets the dark box when it is shown over a game that has text of its own.
  if (!o.game) for (const c of caps) if (segs.some((x) => x.box && x.start < c.end && x.start + x.dur > c.start)) c.box = true;

  // Ducking: the music goes down wherever the voice speaks.
  const duck = [];
  if (o.voice) for (const w of W) {
    const lastD = duck.at(-1);
    if (lastD && w.start - lastD[1] < 0.35) lastD[1] = w.end; else duck.push([w.start, w.end]);
  }

  // Reason cards (three-reasons): each until the next beat begins.
  const cards = [];
  sb.forEach((b, i) => { if (b.card) cards.push({ kind: 'reason', n: cards.length + 1, text: b.card, start: +B[i].start.toFixed(3), end: +Math.min(i + 1 < B.length - 1 ? B[i + 1].start : endStart, ask ? ask.start : Infinity).toFixed(3) }); });

  // Sound effects: few and quiet, each on something the viewer sees. A push in on a big moment
  // has no sound of its own: the music carries it.
  const sfx = [];
  if (hook) sfx.push({ src: 'sfx/pop.mp3', at: 0.02, vol: 0.4 });
  segs.forEach((s, i) => {
    if (i === 0) return;
    if (s.trans === 'zoom') sfx.push({ src: i % 2 ? 'sfx/whoosh.mp3' : 'sfx/whoosh2.mp3', at: s.start - 0.1, vol: 0.26 });
    if (s.trans === 'flash') sfx.push({ src: 'sfx/impact.mp3', at: s.start, vol: 0.26 });
  });
  for (const c of cards) sfx.push({ src: 'sfx/pop.mp3', at: c.start, vol: 0.5 });
  if (ask) sfx.push({ src: 'sfx/pop.mp3', at: ask.start, vol: 0.45 });
  sfx.push({ src: 'sfx/chime.mp3', at: endStart + 0.08, vol: 0.45 });
  sfx.sort((a, b) => a.at - b.at);

  const badge = F.badge ? F.badge({ ...o, timescale: Math.round((o.timescale ?? 1) * (segs.at(-1).speed ?? 1)) }, total) : null;
  const end = o.game
    ? { start: endStart, title: o.game.title, url: `playtoki.app/game/${o.game.slug}`, line1: `Play ${o.game.title} free`, line2: 'playtoki.app' }
    : { start: endStart, title: 'Toki', url: 'playtoki.app', line1: 'All free on', line2: 'playtoki.app' };
  end.qr = qrFor(`https://${end.url}`);
  // plan.json -> cta "link" (an experiment): the panel points at the linked video under the Short, the only thing there a viewer can tap.
  if (o.cta === 'link') { end.line1 = 'Tap the video below'; end.link = true; }

  return {
    fps, duration: total, segs, caps, cards, hook, ask, badge, end,
    audio: { voPieces, music: null, musicVol: o.voice ? 0.5 : 0.6, duckVol: 0.21, duck, sfx },
    watermark: true,
    // Per game (games.json → video): captions on a dark box where the game has text of its own.
    look: { captionBox: !!o.game?.video?.captionBox },
    _words: W, _beats: B,
    _takes: takes.map((t) => ({ beat: t.k, src: t.clip.src, start: +t.start.toFixed(3), end: +t.end.toFixed(3), from: t.from, speed: t.speed, placed: t.at != null })),
  };
}
