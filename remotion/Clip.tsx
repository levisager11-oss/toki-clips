// The promo video: gameplay segments with punch-ins and transitions, Shorts-style captions
// synced to the voice, a hook, Toki branding and an end card. Everything comes from props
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
  zoom?: [number, number]; punch?: number[]; trans?: 'cut' | 'whip' | 'zoom' | 'flash' | 'slide';
  fit?: 'cover' | 'blur'; focusX?: number; label?: string; speed?: number;
};
export type Word = { text: string; start: number; end: number };
export type Cap = { start: number; end: number; words: Word[] };
export type Card = { kind: 'reason'; n: number; text: string; start: number; end: number };
export type Props = {
  fps: number; duration: number;
  segs: Seg[]; caps: Cap[]; cards: Card[];
  hook: { text: string; start: number; end: number } | null;
  badge: { text: string; start: number; end: number } | null;
  end: { start: number; title: string; url: string; line1: string; line2: string; games?: string[]; qr?: { url: string; size: number; d: string } };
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
  // Punch-ins: a quick zoom on a beat that settles back a little.
  for (const p of seg.punch ?? []) {
    const d = t - p;
    if (d >= 0 && d < 0.6) scale *= 1 + 0.14 * Math.exp(-d * 5) * Math.min(1, d * 30);
  }
  let x = 0, blur = 0, flash = 0;
  const tin = seg.trans ?? 'cut', inT = 0.18;
  if (t < inT) {
    const k = 1 - t / inT;
    if (tin === 'whip') { x = k * k * 900; blur = k * 30; }
    if (tin === 'slide') { x = -k * k * 1080; }
    if (tin === 'zoom') { scale *= 1 + k * k * 0.45; blur = k * 18; }
    if (tin === 'flash') flash = k;
  }
  // The end of a segment leaves towards the next one's whip.
  const outT = seg.dur - t;
  if (outT < 0.1) { x -= (1 - outT / 0.1) ** 2 * 500; blur = Math.max(blur, (1 - outT / 0.1) * 20); }
  const video = (
    <OffthreadVideo src={staticFile(seg.src)} trimBefore={Math.round(seg.from * fps)} playbackRate={seg.speed ?? 1} muted
      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${(seg.focusX ?? 0.5) * 100}% 50%` }} />
  );
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: DARK }}>
      {seg.fit === 'blur' ? (
        <>
          <AbsoluteFill style={{ filter: 'blur(40px) brightness(0.55)', transform: 'scale(1.3)' }}>{video}</AbsoluteFill>
          <AbsoluteFill style={{ transform: `translateX(${x}px) scale(${scale})`, filter: blur ? `blur(${blur}px)` : undefined, display: 'flex', alignItems: 'center' }}>
            <OffthreadVideo src={staticFile(seg.src)} trimBefore={Math.round(seg.from * fps)} playbackRate={seg.speed ?? 1} muted style={{ width: '100%', objectFit: 'contain' }} />
          </AbsoluteFill>
        </>
      ) : (
        <AbsoluteFill style={{ transform: `translateX(${x}px) scale(${scale})`, filter: blur ? `blur(${blur}px)` : undefined }}>{video}</AbsoluteFill>
      )}
      {flash > 0 && <AbsoluteFill style={{ backgroundColor: 'white', opacity: flash * 0.85 }} />}
      {/* A soft dark edge at top and bottom keeps text readable on bright footage. */}
      <AbsoluteFill style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0) 70%, rgba(0,0,0,0.35) 100%)' }} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- text

const stroke = (px: number) => ({ WebkitTextStroke: `${px}px ${DARK}`, paintOrder: 'stroke fill' as const });

const Captions: React.FC<{ caps: Cap[]; t: number; fps: number; box?: boolean }> = ({ caps, t, fps, box }) => {
  const cap = caps.find((c) => t >= c.start && t < c.end);
  if (!cap) return null;
  const since = (t - cap.start) * fps;
  const pop = spring({ frame: since, fps, config: { damping: 11, stiffness: 260, mass: 0.6 }, from: 0.55, to: 1 });
  return (
    <div style={{ position: 'absolute', left: 90, right: 170, top: 1090, height: 330, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ transform: `scale(${pop})`, textAlign: 'center', lineHeight: 1.04, ...(box ? { background: 'rgba(16,19,23,0.92)', borderRadius: 30, padding: '18px 22px', boxShadow: '0 16px 50px rgba(0,0,0,0.55)' } : {}), fontFamily: 'Grotesk', fontWeight: 900, fontSize: 104, textTransform: 'uppercase', letterSpacing: -1 }}>
        {cap.words.map((w, i) => {
          const on = t >= w.start;
          const active = t >= w.start && t < w.end + 0.05;
          return (
            <span key={i} style={{ color: active ? YELLOW : on ? 'white' : 'rgba(255,255,255,0.55)', ...stroke(14), display: 'inline-block', margin: '0 0.17em', transform: active ? 'scale(1.08) rotate(-1deg)' : undefined, textShadow: '0 8px 24px rgba(0,0,0,0.45)' }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

const Hook: React.FC<{ hook: NonNullable<Props['hook']>; t: number; fps: number }> = ({ hook, t, fps }) => {
  if (t < hook.start || t >= hook.end) return null;
  const f = (t - hook.start) * fps;
  // A small pop, readable from frame 1 (the frame the feed shows first): no big slam or shake.
  const pop = spring({ frame: f, fps, config: { damping: 12, stiffness: 260, mass: 0.6 }, from: 1.12, to: 1 });
  const out = interpolate(t, [hook.end - 0.15, hook.end], [1, 0], clamp);
  // One compact line where the captions sit (they are hidden while the hook shows), so the
  // gameplay fills the screen from the first frame.
  const text = hook.text.toUpperCase().split('\n').map((l) => l.trim()).filter(Boolean).join(' ');
  // Grotesk 900 runs about 0.68 em per capital: the pill (text + 52 px padding) has to fit in 840 px.
  const size = Math.max(40, Math.min(76, Math.floor(740 / (0.7 * text.length))));
  return (
    <div style={{ position: 'absolute', left: 70, right: 170, top: 1110, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: out, transform: `scale(${pop})` }}>
      <div style={{ background: YELLOW, color: DARK, fontFamily: 'Grotesk', fontWeight: 900, fontSize: size, lineHeight: 1.05, padding: '12px 26px', borderRadius: 18, textAlign: 'center', whiteSpace: 'nowrap', boxShadow: '0 14px 40px rgba(0,0,0,0.45)' }}>
        {text}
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

// For TV and computer viewers: point the phone at the screen. Dark modules on white with a
// quiet zone, so phones read it even off a TV across the room.
const QrTile: React.FC<{ qr: NonNullable<Props['end']['qr']>; label: string; k: number; rise: number }> = ({ qr, label, k, rise }) => (
  <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 30, opacity: k, transform: `translateY(${rise}px)` }}>
    <div style={{ background: 'white', padding: 18, borderRadius: 24, boxShadow: '0 16px 50px rgba(0,0,0,0.45)' }}>
      <svg width={250} height={250} viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} shapeRendering="crispEdges" style={{ display: 'block' }}>
        <path d={qr.d} fill={DARK} />
      </svg>
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 380 }}>
      <div style={{ fontFamily: 'Grotesk', fontWeight: 900, fontSize: 52, color: YELLOW, lineHeight: 1.05 }}>Scan to play</div>
      <div style={{ fontFamily: 'Grotesk', fontWeight: 600, fontSize: 34, color: 'rgba(255,255,255,0.8)', lineHeight: 1.2 }}>{label.replace(/\//g, '/\u200b')}</div>
    </div>
  </div>
);

const EndCard: React.FC<{ end: Props['end']; t: number; fps: number; last?: Seg }> = ({ end, t, fps, last }) => {
  const f = (t - end.start) * fps;
  const fade = interpolate(f, [0, 8], [0, 1], clamp);
  const pop = spring({ frame: f - 4, fps, config: { damping: 10, stiffness: 180 } });
  const rise = (d: number) => interpolate(f, [d, d + 10], [60, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  const show = (d: number) => interpolate(f, [d, d + 8], [0, 1], clamp);
  const pulse = 1 + Math.sin(f / 5) * 0.035 * show(26);
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {last && (
        <AbsoluteFill style={{ filter: 'blur(28px) brightness(0.4)', transform: 'scale(1.2)' }}>
          <OffthreadVideo src={staticFile(last.src)} trimBefore={Math.round((last.from + last.dur) * fps)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 42%, rgba(16,19,23,0.55), rgba(16,19,23,0.95) 70%)' }} />
      <div style={{ position: 'absolute', left: 80, right: 80, top: end.qr ? 330 : 470, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: end.qr ? 24 : 34 }}>
        <Img src={logo} style={{ width: end.qr ? 190 : 300, height: end.qr ? 190 : 300, borderRadius: end.qr ? 40 : 60, transform: `scale(${pop}) rotate(${(1 - pop) * -12}deg)`, boxShadow: '0 20px 70px rgba(255,210,63,0.25)' }} />
        <div style={{ fontFamily: 'Pixel', fontSize: end.qr ? 96 : 120, color: 'white', letterSpacing: 12, opacity: show(8), transform: `translateY(${rise(8)}px)` }}>TOKI</div>
        <div style={{ fontFamily: 'Grotesk', fontWeight: 800, fontSize: end.qr ? 62 : 70, color: 'white', textAlign: 'center', lineHeight: 1.15, opacity: show(14), transform: `translateY(${rise(14)}px)` }}>{end.line1}</div>
        <div style={{ fontFamily: 'Grotesk', fontWeight: 900, fontSize: end.qr ? 88 : 96, color: DARK, background: YELLOW, padding: '14px 44px', borderRadius: 26, opacity: show(22), transform: `translateY(${rise(22)}px) scale(${pulse})`, boxShadow: '0 16px 50px rgba(255,210,63,0.35)' }}>{end.line2}</div>
        {end.qr ? <QrTile qr={end.qr} label={end.url} k={show(30)} rise={rise(30)} /> : (
          <div style={{ fontFamily: 'Grotesk', fontWeight: 600, fontSize: 44, color: 'rgba(255,255,255,0.8)', opacity: show(30) }}>{end.url}</div>
        )}
      </div>
    </AbsoluteFill>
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
      {p.segs.map((s, i) => s.label && t >= s.start && t < s.start + s.dur && (
        <div key={'l' + i} style={{ position: 'absolute', left: 0, right: 0, top: 1480, display: 'flex', justifyContent: 'center' }}>
          <div style={{ fontFamily: 'Grotesk', fontWeight: 900, fontSize: 70, color: DARK, background: YELLOW, padding: '8px 30px', borderRadius: 18, transform: `scale(${spring({ frame: (t - s.start) * fps, fps, config: { damping: 12 } })})` }}>{s.label}</div>
        </div>
      ))}
      {!inEnd && p.cards.map((c, i) => <ReasonCard key={i} card={c} t={t} fps={fps} />)}
      {!inEnd && p.hook && <Hook hook={p.hook} t={t} fps={fps} />}
      {!inEnd && <Captions caps={p.caps} t={t} fps={fps} box={p.look?.captionBox} />}
      {!inEnd && p.badge && <Badge badge={p.badge} t={t} />}
      {inEnd && <EndCard end={p.end} t={t} fps={fps} last={p.segs[p.segs.length - 1]} />}
      {p.watermark && !inEnd && <Watermark />}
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
