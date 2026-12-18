"""The runaway full stop: it falls out of a boring sentence, colours a printed world and ends up as the dot in playtoki.app."""
import sys, math
sys.path.insert(0, '../../film')
import numpy as np, cv2, skia
import kit as K
from kit import B, W, H

INK, YEL = K.BG, K.YEL
PAPER = np.array(YEL, np.float32); DARK = np.array(INK, np.float32)
X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))

# ---- the print: a 45 degree halftone whose dots can swell until they are the picture ----
CELL = 26.
_u, _v = (X + Y) / math.sqrt(2) / CELL, (X - Y) / math.sqrt(2) / CELL
_cu, _cv = np.floor(_u) + .5, np.floor(_v) + .5
CX, CY = ((_cu + _cv) * CELL / math.sqrt(2)).astype(np.float32), ((_cu - _cv) * CELL / math.sqrt(2)).astype(np.float32)
DIST = np.hypot(X - CX, Y - CY).astype(np.float32)
NOISE = cv2.resize(np.random.RandomState(4).rand(24, 14).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)

def halftone(pic, t=None):
    """t = 0 print, 1 full colour, per pixel (None = all print)."""
    small = cv2.cvtColor(cv2.resize(pic, (W // 8, H // 8), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)
    small = cv2.createCLAHE(2.5, (4, 6)).apply(small).astype(np.float32) / 255
    lum = cv2.remap(small, CX / 8, CY / 8, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    r = CELL * .66 * np.sqrt(np.clip(lum * 1.5 - .5, 0, 1))
    if t is None:
        m = np.clip(r - DIST + .5, 0, 1)[..., None]; return (PAPER * m + DARK * (1 - m)).astype(np.uint8)
    tc = cv2.remap(t, CX, CY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)      # one value per dot
    r = r + (CELL * .8 - r) * np.clip(tc * 1.5, 0, 1)
    m = np.clip(r - DIST + .5, 0, 1)[..., None]; c = np.clip(tc * 2.2 - .5, 0, 1)[..., None]; g = np.clip(tc * 3 - 2, 0, 1)[..., None]
    col = cv2.resize(cv2.resize(pic, (W // 13, H // 13), interpolation=cv2.INTER_AREA), (W, H), interpolation=cv2.INTER_NEAREST).astype(np.float32) * (1 - g) + pic * g
    return np.clip((PAPER * (1 - c) + col * c) * m + (DARK * (1 - g) + pic * g) * (1 - m), 0, 255).astype(np.uint8)

def burst(x, y, n, speed=62., wide=330.):      # colour runs outward from where the ball hit
    return np.clip((n * speed - np.hypot(X - x, Y - y) + 130 * NOISE) / wide, 0, 1)
def tide(n, dur, wide=300.):                   # colour rises like water
    top = K.lerp(H + 420, -700, K.ease(n / dur)); return np.clip((Y - top - 46 * np.sin(X / 120 + n * .16) - 22 * np.sin(X / 47 - n * .23) + 60 * NOISE) / wide, 0, 1)

# ---- the ball ----
def arc(f, f0, f1, p0, p1, high):
    u = K.clamp((f - f0) / (f1 - f0)); return K.lerp(p0[0], p1[0], u), K.lerp(p0[1], p1[1], u) - high * 4 * u * (1 - u)

SIZE1, TY = 91, 372
w1 = K.width('Lunch break is boring', SIZE1); X1 = 540 - (w1 + 30) / 2; STOP = (X1 + w1 + 18, TY - 12)
HOPS = [(4, 590, 1210), (6, 300, 1290), (8, 700, 1240), (10, 380, 1180), (12, 170, 1330)]     # beat, x, y: where it lands
A1, A2, ASZ, AY = 'playtoki', 'app', 148, 700
aw1, aw2, gap = K.width(A1, ASZ), K.width(A2, ASZ), K.width('.', ASZ); AX = 540 - (aw1 + gap + aw2) / 2
DOT = (AX + aw1 + gap / 2, AY - 14); DOTR = 16
def letter(i): return AX + K.width(A1[:i], ASZ) + K.width(A1[i], ASZ) / 2
STEPS = [(29, letter(1), AY - 118), (30, letter(3), AY - 86), (31, letter(6), AY - 122), (32, DOT[0], DOT[1] - DOTR)]
R = 46.

def ball(f):
    """centre, radius, stretch (y over x)"""
    if f < B(2): return (*STOP, 13., 1.)
    if f < B(3): n = f - B(2); return STOP[0] + 5 * math.sin(n * 1.3) * n / 28, STOP[1] + n * .25, 13. + n * .12, 1.
    if f < B(4):
        u = (f - B(3)) / (B(4) - B(3)); y = K.lerp(STOP[1] + 7, HOPS[0][2] - R, u * u); return K.lerp(STOP[0], HOPS[0][1], u), y, K.lerp(16, R, K.out(u, 2)), 1 + .5 * u
    if f < B(12):
        for (b0, x0, y0), (b1, x1, y1) in zip(HOPS, HOPS[1:]):
            if f < B(b1):
                x, y = arc(f, B(b0), B(b1), (x0, y0 - R), (x1, y1 - R), 620 if b1 != 12 else 780); n = min(f - B(b0), B(b1) - f)
                return x, y, R, (.62 + .13 * n if n < 3 else 1.12)
    if f < B(16):                               # skates
        u = (f - B(12)) / (B(16) - B(12)); return K.lerp(170, 905, u ** 1.25), 1330 - R - 90 * math.sin(u * math.pi) * .4, R, 1.
    return None

def draw_ball(s, x, y, r, sy=1., ring=True):
    s.c.save(); s.c.translate(x, y + r * (1 - sy)); s.c.scale(1 / math.sqrt(sy), sy)
    if ring: s.c.drawCircle(0, 0, r + max(2, r * .13), K.P(INK))
    s.c.drawCircle(0, 0, r, K.P(YEL)); s.c.restore()

# ---- the jar: the ball bursts into portholes, each with a game, and they pile up ----
GAMES = [g for g in ('marble-yard-s0', 'thaw-s1', 'lowtide-s1', 'upshot-s4', 'marble-yard-s3', 'marble-yard-s1') if g in K.CLIPS]
NB = 25
def simulate():
    rs = np.random.RandomState(11); r = np.array([205, 190, 178] + [K.lerp(84, 158, v) for v in rs.rand(NB - 3)]); t0 = np.array([i * .8 for i in range(10)] + [26 + i * 8 for i in range(NB - 10)])
    p = np.stack([rs.uniform(200, 880, NB), -r - 60], 1); v = np.stack([rs.uniform(-5, 5, NB), np.full(NB, 20.)], 1)
    p[:10] = (860, 1180); v[:10] = np.stack([rs.uniform(-40, 4, 10), rs.uniform(-62, -26, 10)], 1);     # thrown out of the hit
    spin = np.zeros(NB); path = []
    n0, n1 = 0, B(29) - B(16); fall = B(26) - B(16); up = -1600
    for f in range(n1):
        path.append((p.copy(), spin.copy()))
        for _ in range(5):
            on = t0 <= f; v[on, 1] += 1.15 / 5; p[on] += v[on] / 5
            for _ in range(3):
                d = p[:, None] - p[None]; L = np.hypot(d[..., 0], d[..., 1]) + 1e-6; need = r[:, None] + r[None] + 8; hit = (L < need) & on[:, None] & on[None] & ~np.eye(NB, dtype=bool)
                if hit.any():
                    nrm = d / L[..., None]; m = r ** 2; share = m[None] / (m[:, None] + m[None])
                    p += (nrm * ((need - L) * share * hit)[..., None]).sum(1) * .6
                    rel = ((v[:, None] - v[None]) * nrm).sum(-1); imp = np.where(hit & (rel < 0), -rel * 1.12 * share, 0); v += (nrm * imp[..., None]).sum(1) * .5
                for k, (lo, hi) in enumerate(((0, W), (up, H))):
                    a = p[:, k] < lo + r; b = p[:, k] > hi - r
                    if k == 1 and f >= fall: b[:] = False
                    p[a, k] = lo + r[a]; v[a, k] = abs(v[a, k]) * .4; p[b, k] = (hi - r)[b]; v[b, k] = -abs(v[b, k]) * .34
            v *= .9985
        if f > 40: v[on] *= .97
        if f >= fall: v[:, 1] += 2.2
        spin += v[:, 0] / r * 18
    return r, t0, path
RAD, BORN, PATH = simulate()

def jar(s, f):
    n = f - B(16); pos, spin = PATH[min(n, len(PATH) - 1)]
    for k in range(NB):
        x, y = pos[k]; r = RAD[k]
        if n < BORN[k] or y - r > H or y + r < 0: continue
        name = GAMES[k % len(GAMES)]; im = K.small(name, f + k * 17, 320 if r > 150 else 240, crop=(60, 560, 960) if k % 2 else (110, 640, 860))
        s.c.drawCircle(x, y, r, K.P(YEL)); circle = skia.Path(); circle.addCircle(x, y, r - 9)
        s.put(im, x - r, y - r, 2 * r, path=circle, angle=max(-14, min(14, spin[k])))

# ---- the film ----
def frame(f):
    b = ball(f)
    if f < B(4):
        n = f + 140; pic = halftone(K.zoom(K.foot('marble-yard-s0', n), 1.0 + .0006 * f))
        s = K.Stage(pic); s.box(0, 0, W, 470, INK); s.box(0, 470, W, 12, YEL)
        K.text(s, 'Lunch break is boring', X1, TY, SIZE1, YEL, log=False); K.note('Lunch break is boring.', X1, TY - 74, w1 + 30, 90)
    elif f < B(8):
        n = f - B(4); p = K.foot('marble-yard-s0', f + 140); s = K.Stage(halftone(p, burst(590, 1200, n)) if n < 30 else p)
        up = K.inn(n / 9, 2) * 520                 # the headline plate is thrown off by the hit
        if n < 9: s.box(0, -up, W, 470, INK); s.box(0, 470 - up, W, 12, YEL); K.text(s, 'Lunch break is boring', X1, TY - up, SIZE1, YEL, log=False)
        plate(s, 'Add a marble.', f, B(4) + 9, B(8) - 3)
    elif f < B(12):
        n = f - B(8); p = K.foot('lowtide-s1', n + 170)
        if n < 34: a = K.foot('marble-yard-s0', f + 140); s = K.Stage(mixed(a, p, tide(n, 34)))
        else: s = K.Stage(p)
        plate(s, 'Or a tide.', f, B(8) + 12, B(12) - 3)
    elif f < B(16):
        n = f - B(12); p = K.foot('thaw-s1', n + 150)
        if n < 26: a = K.foot('lowtide-s1', f - B(8) + 170); s = K.Stage(mixed(a, p, np.clip((n * 100 - Y + 120 * NOISE - 200) / 330, 0, 1)))
        else: s = K.Stage(p)
        K.say(s, 'Or a frozen lake.', f, B(12) + 10, B(16) - 2, y=TY, size=112)
        pts = [ball(q) for q in range(B(12), f + 1)]   # the scratch it leaves in the ice
        if len(pts) > 2:
            path = skia.Path(); path.moveTo(pts[0][0], pts[0][1] + R)
            for q in pts[1:]: path.lineTo(q[0], q[1] + R)
            s.c.drawPath(path, K.P((215, 240, 255), .85, stroke=5)); s.c.drawPath(path, K.P((215, 240, 255), .35, blur=9, stroke=14))
    elif f < B(27):
        n = f - B(16); s = K.Stage(INK)
        flash = K.hit(f, B(16), 4)
        if n < 16:                                  # thaw goes back to print and falls apart into its dots
            h = halftone(K.foot('thaw-s1', f - B(12) + 150)); k = K.out(n / 16, 3); cv2.addWeighted(h, 1 - k, np.full_like(h, INK), k, 0, dst=h); s.px[..., :3] = h
        s.c.drawCircle(905, 1290, 60 + 900 * K.out(n / 14), K.P(YEL, flash, stroke=60 * flash + 1))
        jar(s, f)
        for t, a, z in (('Nothing to install.', 17, 21.5), ("It's all free.", 21.75, 26)): plate(s, t, f, B(a), B(z))
    else:
        s = K.Stage(INK)
        if f < B(28): jar(s, f)
        address(s, f); return s.done()
    if b: draw_ball(s, *b, ring=f >= B(3))
    return s.done()

def mixed(a, c, t):
    """a is printed where the new colour arrives, then its dots swell into c"""
    q = np.clip(t * 2.4, 0, 1)[..., None] if t.ndim == 2 else t
    old = cv2.convertScaleAbs(a); edge = halftone(c, np.clip(t * 1.25 - .25, 0, 1)); m = np.clip(t * 14, 0, 1)[..., None]
    return (old * (1 - m) + edge * m).astype(np.uint8)

def plate(s, t, f, at, until):
    """a printed label that snaps on, ink with yellow edge, and is pulled off sideways"""
    if not at <= f < until: return
    size = min(112, 112 * 880 / K.width(t, 112)); w = K.width(t, size) + 96; k = K.spring(f - at + 2, .55, .66); gone = K.inn((f - until + 7) / 7, 2) * 1200
    y0 = TY - 128; s.c.save(); s.c.translate(540 + gone, TY - 38); s.c.scale(k, 1); s.c.translate(-540, -TY + 38)
    s.box(540 - w / 2, y0, w, 180, INK); s.box(540 - w / 2, y0 + 168, w, 12, YEL); s.c.restore()
    if f - at > 2 and gone < 900: K.text(s, t, 540 - w / 2 + 48 + gone, TY, size, K.WHITE, a=1. if gone < 1 else .7)

def address(s, f):
    white = K.WHITE
    for i, ch in enumerate(A1 + A2):
        q = i < len(A1); x = AX + K.width(A1[:i], ASZ) if q else AX + aw1 + gap + K.width(A2[:i - len(A1)], ASZ)
        k = K.spring(f - B(27) - 4 - i * 1.6, .5, .6); sink = 0
        for bt, bx, _ in STEPS[:3]:
            if abs(bx - x - K.width(ch, ASZ) / 2) < 30: sink = 26 * K.hit(f, B(bt), 4)
        if k > 0: K.text(s, ch, x, AY + 420 * (1 - k) + sink, ASZ, white, log=False)
    n = f - B(32)
    if n < 0:
        pts = [(28, AX + 20, -120)] + STEPS
        for (b0, x0, y0), (b1, x1, y1) in zip(pts, pts[1:]):
            if B(b0) <= f < B(b1):
                u = (f - B(b0)) / (B(b1) - B(b0)); r = R if b1 < 32 else K.lerp(R, DOTR, K.ease(u))
                x, y = (K.lerp(x0, x1, u), K.lerp(y0, y1 - R, u * u)) if b0 == 28 else arc(f, B(b0), B(b1), (x0, y0 - R), (x1, y1 - (R if b1 < 32 else -DOTR)), 240)
                draw_ball(s, x, y, r, 1.1, ring=False)
    else:
        draw_ball(s, *DOT, DOTR * (1 + .5 * K.hit(f, B(32), 3)), ring=False)
        if n < 24: s.c.drawCircle(*DOT, 20 + 700 * K.out(n / 24), K.P(YEL, (1 - n / 24) * .9, stroke=1 + 26 * (1 - n / 24)))
        K.note('playtoki.app', AX, AY - 110, aw1 + gap + aw2, 150)
        k = K.spring(n, .4, .6); u = 22 * k
        if u > 1: K.mark(s, 540 - 8 * u, 985 - 8.5 * u, u)
        K.say(s, 'Free browser games', f, B(32) + 5, y=1250, size=64)

K.main(frame, beats=36)
