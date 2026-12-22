// The promo video: gameplay segments with punch-ins and transitions, Shorts-style captions
// synced to the voice, a hook, Toki branding, a question for the comments and the call to action. Everything comes from props
// (see src/edit.mjs), so this file holds only the look.
import React from 'react';
import {
  AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, continueRender, delayRender, interpolate,
  spring, staticFile, useCurrentFrame, useVideoConfig, Easing,
} from 'remotion';
import grotesk from './assets/schibsted-grotesk-latin-wght-normal.woff2';
import pixel from './assets/silkscreen-latin-400-normal.woff2';
import logo from './assets/toki-logo.svg';

export const W = 1080, H = 1920;
const YELLOW = '#ffd23f', DARK = '#101317';

export type Seg = {
  src: string; from: number; dur: number; start: number;
  zoom?: [number, number]; punch?: number[]; trans?: 'cut' | 'zoom' | 'flash';
  fit?: 'cover' | 'blur'; focusX?: number; label?: string; labelEnd?: number; speed?: number;
};
export type Word = { text: string; start: number; end: number };
export type Cap = { start: number; end: number; words: Word[]; box?: boolean };
export type Card = { kind: 'reason'; n: number; text: string; start: number; end: number };
export type Props = {
  fps: number; duration: number;
  segs: Seg[]; caps: Cap[]; cards: Card[];
  hook: { text: string; start: number; end: number; pos?: 'high' } | null;
  ask?: { text: string; start: number; end: number } | null;
  badge: { text: string; start: number; end: number } | null;
  end: { start: number; title: string; url: string; line1: string; line2: string; link?: boolean; games?: string[]; qr?: { url: string; size: number; d: string } };
  audio: { voPieces: { src: string; from: number; to: number; at: number }[]; music?: string; musicVol: number; duckVol: number; duck: [number, number][]; sfx: { src: string; at: number; vol: number }[] };
  watermark: boolean;
  look?: { captionBox?: boolean };
};

// ---------------------------------------------------------------- fonts

let fontsReady: Promise<void> | null = null;
function useFonts() {
  const [handle] = React.useState(() => delayRender('fonts'));
  React.useEffect(() => {
    fontsReady ??= Promise.all([
      new FontFace('Grotesk', `url(${grotesk})`, { weight: '400 900' }).load(),
      new FontFace('Pixel', `url(${pixel})`).load(),
    ]).then((faces) => { for (const f of faces) document.fonts.add(f); });
    fontsReady.then(() => continueRender(handle));
  }, [handle]);
}

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// ---------------------------------------------------------------- gameplay

const Footage: React.FC<{ seg: Seg; local: number; fps: number }> = ({ seg, local, fps }) => {
  const t = local / fps;
  const [z0, z1] = seg.zoom ?? [1.0, 1.06];
  let scale = interpolate(t, [0, seg.dur], [z0, z1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  // A big moment: a small push in that settles back.
  for (const p of seg.punch ?? []) {
    const d = t - p;
    if (d >= 0 && d < 0.8) scale *= 1 + 0.07 * Math.exp(-d * 4) * Math.min(1, d * 12);
  }
  // Marks of a jump in time or place. The picture never leaves its edges (scale stays at 1 or
  // above, no sideways move): a frame that shows the background reads as a glitch.
  let blur = 0, flash = 0;
  const tin = seg.trans ?? 'cut';
  if (tin === 'zoom' && t < 0.2) { const k = 1 - t / 0.2; scale *= 1 + k * k * 0.14; blur = k * k * 6; }
  if (tin === 'flash' && t < 0.12) flash = 1 - t / 0.12;
  const video = (
    <OffthreadVideo src={staticFile(seg.src)} trimBefore={Math.round(seg.from * fps)} playbackRate={seg.speed ?? 1} muted
      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${(seg.focusX ?? 0.5) * 100}% 50%` }} />
  );
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: DARK }}>
      {seg.fit === 'blur' ? (
        <>
          <AbsoluteFill style={{ filter: 'blur(40px) brightness(0.55)', transform: 'scale(1.3)' }}>{video}</AbsoluteFill>
          <AbsoluteFill style={{ transform: `scale(${scale})`, filter: blur ? `blur(${blur}px)` : undefined, display: 'flex', alignItems: 'center' }}>
            <OffthreadVideo src={staticFile(seg.src)} trimBefore={Math.round(seg.from * fps)} playbackRate={seg.speed ?? 1} muted style={{ width: '100%', objectFit: 'contain' }} />
          </AbsoluteFill>
        </>
      ) : (
        <AbsoluteFill style={{ transform: `scale(${scale})`, filter: blur ? `blur(${blur}px)` : undefined }}>{video}</AbsoluteFill>
      )}
      {flash > 0 && <AbsoluteFill style={{ backgroundColor: 'white', opacity: flash * 0.35 }} />}
      {/* A soft dark edge at top and bottom keeps text readable on bright footage. */}
      <AbsoluteFill style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0) 70%, rgba(0,0,0,0.35) 100%)' }} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- text

const stroke = (px: number) => ({ WebkitTextStroke: `${px}px ${DARK}`, paintOrder: 'stroke fill' as const });

// One calm line low in the picture, clear of the action: the whole line is there at once and
// the word being spoken is yellow. No bounce, no tilt.
const Captions: React.FC<{ caps: Cap[]; t: number; fps: number; box?: boolean }> = ({ caps, t, fps, box }) => {
  const cap = caps.find((c) => t >= c.start && t < c.end);
  if (!cap) return null;
  const since = (t - cap.start) * fps;
  const k = interpolate(since, [0, 5], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  // Grotesk 900 runs about 0.68 em per capital and the line has to fit in 800 px. Every line of
  // up to 16 letters (the longest src/edit.mjs makes, bar a single long word) has the same size.
  const letters = cap.words.reduce((n, w) => n + w.text.length, 0) + cap.words.length - 1;
  const size = Math.max(48, Math.min(74, Math.floor(800 / (0.68 * letters))));
  return (
    <div style={{ position: 'absolute', left: 90, right: 170, top: 1250, height: 170, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ opacity: k, transform: `translateY(${(1 - k) * 14}px)`, whiteSpace: 'nowrap', lineHeight: 1, ...(box || cap.box ? { background: 'rgba(16,19,23,0.92)', borderRadius: 26, padding: '20px 30px', boxShadow: '0 16px 50px rgba(0,0,0,0.55)' } : {}), fontFamily: 'Grotesk', fontWeight: 900, fontSize: size, textTransform: 'uppercase', letterSpacing: -0.5 }}>
        {cap.words.map((w, i) => (
          <span key={i} style={{ color: t >= w.start && t < w.end + 0.05 ? YELLOW : 'white', ...stroke(9), display: 'inline-block', margin: '0 0.14em', textShadow: '0 4px 18px rgba(0,0,0,0.5)' }}>
            {w.text}
          </span>
        ))}
      </div>
    </div>
  );
};

/** Splits a short line into two of about the same length (or leaves it as one). */
export function twoLines(text: string, min = 14): string[] {
  const words = text.trim().split(/\s+/);
  if (text.length <= min || words.length < 2) return [text.trim()];
  let best = [text], bestLen = text.length;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    if (Math.max(a.length, b.length) < bestLen) { best = [a, b]; bestLen = Math.max(a.length, b.length); }
  }
  return best;
}

const Hook: React.FC<{ hook: NonNullable<Props['hook']>; t: number; fps: number }> = ({ hook, t, fps }) => {
  if (t < hook.start || t >= hook.end) return null;
  const f = (t - hook.start) * fps;
  // Readable from frame 1 (the frame the feed shows first): it only settles a little.
  const pop = spring({ frame: f, fps, config: { damping: 16, stiffness: 240, mass: 0.6 }, from: 1.05, to: 1 });
  const out = interpolate(t, [hook.end - 0.15, hook.end], [1, 0], clamp);
  // Where the captions sit (they are hidden while the hook shows), so the gameplay above stays
  // free. One yellow card, two lines, as big as they fit: Grotesk 900 runs about 0.7 em per
  // capital and a line (text + 68 px padding) has to fit in 840 px. "high" puts it where the
  // question comes later, for footage whose action is low in the picture.
  const lines = twoLines(hook.text.toUpperCase().split('\n').map((l) => l.trim()).filter(Boolean).join(' '));
  const size = Math.max(48, Math.min(100, Math.floor(770 / (0.7 * Math.max(...lines.map((l) => l.length))))));
  return (
    <div style={{ position: 'absolute', left: 70, right: 170, top: hook.pos === 'high' ? 300 : 1090, height: 330, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: out, transform: `scale(${pop})` }}>
      <div style={{ background: YELLOW, color: DARK, fontFamily: 'Grotesk', fontWeight: 900, fontSize: size, lineHeight: 1.08, padding: '22px 34px', borderRadius: 30, textAlign: 'center', boxShadow: '0 14px 40px rgba(0,0,0,0.4)' }}>
        {lines.map((l, i) => <div key={i} style={{ whiteSpace: 'nowrap' }}>{l}</div>)}
      </div>
    </div>
  );
};

const ReasonCard: React.FC<{ card: Card; t: number; fps: number }> = ({ card, t, fps }) => {
  if (t < card.start || t >= card.end) return null;
  const f = (t - card.start) * fps;
  const inX = spring({ frame: f, fps, config: { damping: 14, stiffness: 200 }, from: -1100, to: 0 });
  const out = interpolate(t, [card.end - 0.12, card.end], [1, 0], clamp);
  return (
    <div style={{ position: 'absolute', left: 60, right: 160, top: 330, display: 'flex', alignItems: 'center', gap: 22, transform: `translateX(${inX}px)`, opacity: out }}>
      <div style={{ width: 150, height: 150, flex: 'none', borderRadius: 75, background: YELLOW, color: DARK, fontFamily: 'Grotesk', fontWeight: 900, fontSize: 104, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 12px 36px rgba(0,0,0,0.5)' }}>{card.n}</div>
      <div style={{ background: 'rgba(16,19,23,0.88)', color: 'white', fontFamily: 'Grotesk', fontWeight: 800, fontSize: 60, lineHeight: 1.1, padding: '18px 26px', borderRadius: 22 }}>{card.text}</div>
    </div>
  );
};

const Badge: React.FC<{ badge: NonNullable<Props['badge']>; t: number }> = ({ badge, t }) => {
  if (t < badge.start || t >= badge.end) return null;
  const blink = Math.floor(t * 2) % 2 === 0;
  return (
    <div style={{ position: 'absolute', right: 40, top: 230, background: 'rgba(16,19,23,0.85)', borderRadius: 16, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'Pixel', fontSize: 40, color: 'white' }}>
      <span style={{ color: YELLOW, opacity: blink ? 1 : 0.35 }}>▶▶</span>{badge.text}
    </div>
  );
};

const Watermark: React.FC = () => (
  <div style={{ position: 'absolute', left: 44, top: 196, display: 'flex', alignItems: 'center', gap: 14, padding: '10px 20px 10px 10px', borderRadius: 999, background: 'rgba(16,19,23,0.55)', opacity: 0.92 }}>
    <Img src={logo} style={{ width: 58, height: 58, borderRadius: 12 }} />
    <span style={{ fontFamily: 'Grotesk', fontWeight: 700, fontSize: 33, color: 'white', letterSpacing: 0.2 }}>@playtokiapp</span>
  </div>
);

// The question for the comments: a speech bubble at the top whose tail points at the comment
// button on the right. It stays to the last frame, so it is still there when the video loops.
const AskCard: React.FC<{ ask: NonNullable<Props['ask']>; t: number; fps: number }> = ({ ask, t, fps }) => {
  if (t < ask.start || t >= ask.end) return null;
  const f = (t - ask.start) * fps;
  const pop = spring({ frame: f, fps, config: { damping: 15, stiffness: 220, mass: 0.7 }, from: 0.6, to: 1 });
  const lines = twoLines(ask.text, 18);
  const size = Math.max(46, Math.min(78, Math.floor(700 / (0.56 * Math.max(...lines.map((l) => l.length))))));
  return (
    <div style={{ position: 'absolute', left: 60, right: 160, top: 320, display: 'flex', justifyContent: 'center', transform: `scale(${pop})`, transformOrigin: '85% 100%' }}>
      <div style={{ position: 'relative', background: 'white', color: DARK, fontFamily: 'Grotesk', fontWeight: 900, fontSize: size, lineHeight: 1.08, padding: '26px 36px', borderRadius: 34, textAlign: 'center', boxShadow: '0 16px 50px rgba(0,0,0,0.5)' }}>
        {lines.map((l, i) => <div key={i} style={{ whiteSpace: 'nowrap' }}>{l}</div>)}
        <div style={{ position: 'absolute', right: 70, bottom: -34, width: 0, height: 0, borderLeft: '10px solid transparent', borderRight: '44px solid transparent', borderTop: '40px solid white' }} />
      </div>
    </div>
  );
};

// The call to action: a panel that slides in over the gameplay, which keeps running. For phone
// viewers the address, for TV and computer viewers (about 30% of Shorts watch time) a QR code to
// point the phone at: dark modules on white with a quiet zone, so phones read it across a room.
const EndPanel: React.FC<{ end: Props['end']; t: number; fps: number }> = ({ end, t, fps }) => {
  const f = (t - end.start) * fps;
  const inY = spring({ frame: f, fps, config: { damping: 15, stiffness: 170, mass: 0.8 }, from: 560, to: 0 });
  const shade = interpolate(f, [0, 10], [0, 1], clamp);
  const pulse = 1 + Math.sin(f / 5) * 0.03 * interpolate(f, [22, 32], [0, 1], clamp);
  const qr = end.qr;
  return (
    <>
      <AbsoluteFill style={{ opacity: shade, background: 'linear-gradient(to bottom, rgba(0,0,0,0) 46%, rgba(0,0,0,0.45) 72%, rgba(0,0,0,0.6) 100%)' }} />
      <div style={{ position: 'absolute', left: 60, top: 1075, width: 840, height: 360, boxSizing: 'border-box', padding: 28, borderRadius: 44, background: 'rgba(16,19,23,0.93)', boxShadow: '0 24px 70px rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 30, transform: `translateY(${inY}px)` }}>
        {qr && (
          <div style={{ flex: 'none', background: 'white', padding: 16, borderRadius: 24 }}>
            <svg width={250} height={250} viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} shapeRendering="crispEdges" style={{ display: 'block' }}>
              <path d={qr.d} fill={DARK} />
            </svg>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: qr ? 'flex-start' : 'center', gap: 16, minWidth: 0 }}>
          <div style={{ fontFamily: 'Grotesk', fontWeight: 800, fontSize: 54, color: 'white', lineHeight: 1.08, textWrap: 'balance' } as React.CSSProperties}>{end.line1}</div>
          <div style={{ fontFamily: 'Grotesk', fontWeight: 900, fontSize: 58, color: DARK, background: YELLOW, padding: '10px 22px', borderRadius: 20, whiteSpace: 'nowrap', transform: `scale(${pulse})`, transformOrigin: qr ? '0% 50%' : '50% 50%', boxShadow: '0 12px 40px rgba(255,210,63,0.3)' }}>{end.line2}</div>
          {qr && <div style={{ fontFamily: 'Grotesk', fontWeight: 600, fontSize: 34, color: 'rgba(255,255,255,0.75)' }}>or scan to play</div>}
        </div>
        {/* An arrow at the linked video, which YouTube shows right under this panel. */}
        {end.link && (
          <svg width={50} height={72} viewBox="0 0 64 92" style={{ position: 'absolute', right: 26, bottom: 24, transform: `translateY(${Math.sin(f / 6) * 7}px)` }}>
            <path d="M32 6v74M8 56l24 26 24-26" fill="none" stroke={YELLOW} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    </>
  );
};

// ---------------------------------------------------------------- audio

function musicVolume(p: Props, t: number) {
  const a = p.audio;
  // Ducking: the music drops under the voice (40 ms down, 300 ms back up) and fades out at the end.
  let duck = 0;
  for (const [s, e] of a.duck) {
    if (t >= s - 0.04 && t <= e + 0.3) {
      const k = t < s ? (t - (s - 0.04)) / 0.04 : t > e ? 1 - (t - e) / 0.3 : 1;
      duck = Math.max(duck, k);
    }
  }
  const v = a.musicVol + (a.duckVol - a.musicVol) * duck;
  const fadeIn = Math.min(1, t / 0.08);
  const fadeOut = Math.min(1, (p.duration - t) / 0.6);
  return Math.max(0, v * fadeIn * fadeOut);
}

// ---------------------------------------------------------------- the video

export const Clip: React.FC<Props> = (p) => {
  useFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const inEnd = t >= p.end.start;
  return (
    <AbsoluteFill style={{ backgroundColor: DARK }}>
      {p.segs.map((s, i) => {
        const from = Math.round(s.start * fps), dur = Math.round(s.dur * fps);
        return (
          <Sequence key={i} from={from} durationInFrames={dur} premountFor={fps}>
            <Footage seg={s} local={frame - from} fps={fps} />
          </Sequence>
        );
      })}
      {/* Montage: the game's name, top left under the watermark, while that game is on screen. */}
      {p.segs.map((s, i) => s.label && t >= s.start && t < (s.labelEnd ?? s.start + s.dur) && !(p.ask && t >= p.ask.start) && (
        <div key={'l' + i} style={{ position: 'absolute', left: 44, top: 300, display: 'flex' }}>
          <div style={{ fontFamily: 'Grotesk', fontWeight: 900, fontSize: 76, color: DARK, background: YELLOW, padding: '8px 30px', borderRadius: 20, boxShadow: '0 12px 36px rgba(0,0,0,0.45)', transformOrigin: '0% 50%', transform: `scale(${spring({ frame: (t - s.start) * fps, fps, config: { damping: 12 } })})` }}>{s.label}</div>
        </div>
      ))}
      {p.cards.map((c, i) => <ReasonCard key={i} card={c} t={t} fps={fps} />)}
      {p.hook && <Hook hook={p.hook} t={t} fps={fps} />}
      {!inEnd && <Captions caps={p.caps} t={t} fps={fps} box={p.look?.captionBox} />}
      {p.badge && <Badge badge={p.badge} t={t} />}
      {inEnd && <EndPanel end={p.end} t={t} fps={fps} />}
      {p.ask && <AskCard ask={p.ask} t={t} fps={fps} />}
      {p.watermark && <Watermark />}
      {p.audio.voPieces.map((v, i) => (
        <Sequence key={'v' + i} from={Math.round(v.at * fps)}>
          <Audio src={staticFile(v.src)} trimBefore={Math.round(v.from * fps)} trimAfter={Math.round(v.to * fps)} />
        </Sequence>
      ))}
      {p.audio.music && <Audio src={staticFile(p.audio.music)} volume={(f) => musicVolume(p, f / fps)} />}
      {p.audio.sfx.map((s, i) => (
        <Sequence key={'x' + i} from={Math.max(0, Math.round(s.at * fps))}>
          <Audio src={staticFile(s.src)} volume={s.vol} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
