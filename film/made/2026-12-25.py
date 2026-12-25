"""They can't agree: one screen sawn in two. The cut bites, pivots, curls into a yin-yang and at last closes on an address."""
import sys, math
sys.path.insert(0, '../../film')
import numpy as np, cv2, skia
import kit as K
from kit import B, W, H

CALM, WILD, NIGHT, CREAM = (72, 205, 214), (255, 84, 62), (24, 18, 38), (255, 246, 226)
beat = lambda f: (f / K.FPS - K.GRID['offset']) * K.GRID['bpm'] / 60

# ---- who plays on which side: quiet (q) and chaos (c) ----
def boss_at(i):                                            # the ink boss walks down the road: follow its face
    t = i / 60; return 165 + (t - 4.6) * 120, 560 + (t - 4.6) * 78
def pic(who, f):
    b = beat(f)
    if who == 'q':
        if b < 8: return look('debtdrifter-s2', 60 + f * .8, 540, 960, 1.45 + .02 * b, (540, 620))
        if b < 16: return look('coastr-s1', 180 + (f - B(8)), 560, 900, 1.5, (470, 800))
        if b < 32: return look('debtdrifter-s2', slow(f), 540, 960, 1.25, (540, 900))
        return look('coastr-s1', 255 + (f - B(32)) * .66, 460, 905, 1.6, (500, 300))
    if b < 8:
        i = 282 + f * .56; x, y = boss_at(i); p = 1 + .07 * max(K.hit(f, B(n), 7) for n in (2, 5, 7))
        return look('popline-s1', i, x, y, 3.3 * p, (560, 1165))
    if b < 16: return look('popline-s3', 180 + (f - B(8)), 790, 285, 3.0, (690, 860))
    if b < 32: return look('popline-s3', slow(f), 540, 700, 1.3, (540, 760))
    return look('popline-s3', 178 + (f - B(32)), 690, 285, 2.1, (540, 1183), 700)
def slow(f): return 88 + min(f - B(16), B(23) - B(16)) + max(0, f - B(23)) * .5
def look(name, i, x, y, k, to, low=0):
    """the clip enlarged k times with its point (x, y) lying at `to`; never past its edges (low: how far its top may hang down, behind something else)"""
    tx, ty = min(0, max(W - W * k, to[0] - x * k)), min(low + 400 if low else 0, max(H - H * k, to[1] - y * k))
    return cv2.warpAffine(K.foot(name, i), np.float32([[k, 0, tx], [0, k, ty]]), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

# ---- the cut: where it lies, how it leans, how long its teeth are, how far it is curled ----
def keyed(b, keys, snap=.42):
    """hold a value, then throw it to the next one on its beat, a little too far"""
    v = keys[0][1]
    for at, to in keys[1:]:
        if b >= at: v = K.lerp(v, to, K.spring((b - at) * 30, .30, .5))
    return v
def cut(f):
    b = beat(f)
    y = keyed(b, [(-9, 900), (-.35, 925), (2, 650), (4, 1060), (5, 700), (6, 1030), (7, 860), (8, 930), (31.6, 640)])
    x = keyed(b, [(-9, 540), (8, 540), (10, 720), (12, 330), (13, 700), (14, 400), (15, 540)])
    a = keyed(b, [(-9, 16), (-.35, -9), (2, 8), (4, -7), (5, 9), (6, -5), (7, 0), (8, -66), (10, -58), (12, -72), (14, -60)])
    teeth = keyed(b, [(-9, 90), (-.3, 58), (2, 80), (4, 58), (7, 125), (8, 66), (15, 130), (16, 0)])
    curl = K.ease(K.span(b, 16, 18.5)) * (1 - K.ease(K.span(b, 30, 31.4)))
    if b >= 16: a = -60 - 750 * K.ease(K.span(b, 16, 23)) ** 1.15 + (90 * K.ease(K.span(b, 30, 31.4)))
    if 23 <= b < 30: a += 7 * math.exp(-(b - 23) * 1.6) * math.sin((b - 23) * 9)
    if 7 <= b < 8 or 15 <= b < 16: x += 7 * math.sin(f * 2.1)       # clenched, trembling
    return x, y, a, max(0, teeth), curl

def disc(f):
    """radius of the wheel, and how much of the world outside it has gone dark"""
    b = beat(f); u = K.ease(K.span(b, 17, 20)) * (1 - K.inn(K.span(b, 30.2, 31.6), 2))
    return 455 + 12 * K.hit(f, B(23), 6), u

def seam(f, x, y, a, teeth, curl, R):
    u = np.arange(-2100, 2101, 6.) if curl else np.arange(-2100, 2101, 37.5); v = np.zeros_like(u)
    if teeth: v += teeth * (np.abs(((u + f * 1.1) / 150) % 2 - 1) * 2 - 1)
    if curl:
        r = R / 2; q = np.abs(u) < R; v[q] += curl * np.sign(u[q]) * np.sqrt(np.maximum(0, r * r - (np.abs(u[q]) - r) ** 2))
    ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
    to = lambda p, q: (x + p * ca - q * sa, y + p * sa + q * ca)
    line = [skia.Point(*to(float(p), float(q))) for p, q in zip(u, v)]
    edge, half = skia.Path(), skia.Path(); edge.addPoly(line, False)
    half.addPoly(line + [skia.Point(*to(2100, 2600)), skia.Point(*to(-2100, 2600))], True); return edge, half, to

BLOWS = [0, 2, 4, 5, 6, 7, 8, 10, 12, 13, 14, 15]
def splinters(c, f, to):
    for n, b in enumerate(BLOWS):
        t = f - B(b)
        if not 0 <= t < 26: continue
        for i in range(26):
            u = (K.rnd(i, n) - .5) * 1500; side = 1 if i % 2 else -1; far = (60 + 420 * K.rnd(i, n, 2)) * K.out(t / 26, 3)
            px, py = to(u + (K.rnd(i, n, 3) - .5) * far, side * far); z = (10 + 26 * K.rnd(i, n, 4)) * (1 - t / 26); g = K.rnd(i, n, 5) * 6 + t * .2
            p = skia.Path(); p.addPoly([skia.Point(px + z * m * math.cos(g + w), py + z * m * math.sin(g + w)) for w, m in ((0, 1.5), (2.3, .8), (4.1, .9))], True)
            c.drawPath(p, K.P(NIGHT, 1, stroke=6)); c.drawPath(p, K.P(CREAM if i % 3 == 0 else WILD if side > 0 else CALM))

# ---- the argument ----
def balloon(s, t, f, at, until, wild, y, x=540, size=104):
    n = f - B(at); m = B(until) - f
    if n < 0 or m <= 0: return
    k = K.spring(n + 1, .55, .55) * (K.out(m / 6, 2) if m < 6 else 1)
    if k < .03: return
    face = 'x' if wild else 's'; w = K.width(t, size, face); h = size * 1.62; c = s.c; p = skia.Path(); a, b = w / 2 + 62, h / 2 + 8
    if wild:                                              # shouted: a burst that bristles
        q = []; N = 30; step = f // 5
        for i in range(N):
            z = 2 * math.pi * i / N; e = 1.05 + (.17 + .07 * K.rnd(i, step)) * (i % 2); cs, sn = math.cos(z), math.sin(z)
            q.append(skia.Point(x + a * e * math.copysign(abs(cs) ** .55, cs), y + b * e * 1.05 * math.copysign(abs(sn) ** .55, sn)))
        p.addPoly(q, True); tail = [(x - 130, y - b + 14), (x - 20, y - b - 88), (x - 34, y - b + 14)]
    else:                                                 # said: a smooth pill
        p.addRoundRect(K.rect(x - a, y - b, 2 * a, 2 * b), b, b); tail = [(x + 34, y + b - 8), (x + 26, y + b + 74), (x + 126, y + b - 8)]
    tp = skia.Path(); tp.addPoly([skia.Point(*z) for z in tail], True); p = skia.Op(p, tp, skia.kUnion_PathOp)
    c.save(); c.translate(x, y); c.scale(k, k); c.translate(-x, -y)
    c.save(); c.translate(9, 13); c.drawPath(p, K.P(NIGHT, .45)); c.restore()
    c.drawPath(p, K.P(WILD if wild else CREAM)); c.drawPath(p, K.P(NIGHT, 1, stroke=9))
    K.text(s, t, x - w / 2, y + size * .35, size, CREAM if wild else NIGHT, face, log=False); c.restore()
    if n > 5 and m > 5: K.note(t, x - w / 2, y - size * .5, w, size)

TALK = [('I want quiet.', -.4, 3.6, 0, 300), ('I want chaos.', 2, 6.8, 1, 1425), ('Build it.', 8.2, 11.4, 0, 300), ('Break it.', 11, 15.6, 1, 1390),
        ('Mine.', 16.4, 19.2, 0, 300), ('Mine.', 19, 22.8, 1, 1390), ('Is yours free?', 24, 26.2, 0, 300), ('Yes. Yours?', 26, 28.2, 1, 1450), ('Same.', 28, 29.8, 0, 300)]

def wheel(s, f, x, y, a, half, R, dark):
    """the two rivals chasing each other, each with a piece of the other inside"""
    c = s.c; b = beat(f); out = skia.Path(); out.addRect(K.rect(-10, -10, W + 20, H + 20)); grow = 1 + 1.6 * K.inn(K.span(b, 30.2, 31.6), 2); big = R * grow
    out.addCircle(x, y, big); out.setFillType(skia.PathFillType.kEvenOdd); c.drawPath(out, K.P((14, 78, 92), dark)); c.save(); c.clipPath(out, True); c.drawPath(half, K.P((142, 34, 40), dark))
    for r0 in range(int(big) + 90, 1400, 120): c.drawCircle(x, y, r0 + 120 * ((b * .5) % 1), K.P(NIGHT, .16 * dark, stroke=44))
    c.restore()
    for i in range(24):                                    # what the spin throws off
        z = math.radians(a * .6 + i * 15); l = 46 + 60 * K.rnd(i); r0 = big + 34 + 40 * K.rnd(i, 2); arc = skia.Path(); arc.addArc(K.rect(x - r0, y - r0, 2 * r0, 2 * r0), math.degrees(z), l * .24)
        c.drawPath(arc, K.P(CALM if i % 2 else WILD, dark * .85 * K.clamp((23.4 - b) * 2), stroke=10))
    c.drawCircle(x, y, big, K.P(CREAM, dark, stroke=16))
    ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a)); pop = K.spring((b - 18) * 30, .4, .5) * (1 - K.span(b, 30, 30.8))
    if pop <= .02: return
    i = 285 + .4 * max(0, f - B(17)); bx, by = boss_at(i); eye = lambda n, i, px, py, z: K.foot(n, i)[int(py - z):int(py + z), int(px - z):int(px + z)]
    for side, im, rim in ((1, eye('popline-s1', i, max(120, bx), by, 118), WILD), (-1, eye('debtdrifter-s2', slow(f), 540, 960, 200), CALM)):
        speak = max([K.hit(f, B(v), 14) for v in ((24, 28) if side < 0 else (26,))] + [0]); r = R * .23 * pop * (1 + .4 * speak); ex, ey = x + side * R / 2 * ca, y + side * R / 2 * sa
        p = skia.Path(); p.addCircle(ex, ey, r); s.put(im, ex - r, ey - r, 2 * r, path=p); c.drawCircle(ex, ey, r, K.P(rim, 1, stroke=13))

# ---- the thing they agree on ----
def closing(s, f, y):
    b = beat(f)
    if b < 31.7: return
    c = s.c; k = K.spring((b - 31.8) * 30, .4, .6); tall = 190 * k
    off = 0 if b >= 34 else keyed(b, [(-9, 1300), (32, 420), (33, -150)]) * (1 - K.inn(K.span(b, 33.72, 34), 2)); hit = K.hit(f, B(34), 6)
    size = 150; t = 'playtoki.app'; w = K.width(t, size, 'x'); base = y + size * .27; done = K.out(K.span(f, B(34), B(34) + 16), 3)
    s.box(0, y - tall, W, tall + 1, CREAM); s.box(0, y, W, tall * (1 + .32 * done), NIGHT)
    s.box(0, y, W, tall * (1 + .32 * done) * done, CREAM)
    s.box(0, y - tall - 14, W, 14, CALM); s.box(0, y + tall * (1 + .32 * done), W, 14, WILD)
    for up, d, ink in ((1, off, NIGHT), (0, -off, NIGHT if done > .25 else CREAM)):
        c.save(); c.clipRect(K.rect(0, y - 400, W, 400) if up else K.rect(0, y, W, 400)); c.translate(W / 2 + d, y); c.scale(1 + .06 * hit, 1 + .06 * hit); c.translate(-W / 2, -y)
        K.text(s, t, W / 2 - w / 2, base, size, ink, 'x', log=False); c.restore()
    if b < 34: c.drawLine(0, y, W, y, K.P(WILD, 1, stroke=5))
    else: K.note(t, W / 2 - w / 2, y - size * .5, w, size)
    n = f - B(35)
    if n >= 0:
        u = 'Free browser games'; z = 68; K.text(s, u, 540 - K.width(u, z) / 2, y + 178 + 26 * (1 - K.out(n / 10, 3)), z, NIGHT, 'b', a=K.clamp(n / 8))

def frame(f):
    b = beat(f); x, y, a, teeth, curl = cut(f); R, dark = disc(f); q, c_ = pic('q', f), pic('c', f)
    s = K.Stage(q); c = s.c; edge, half, to = seam(f, x, y, a, teeth, curl, R)
    c.drawPath(edge, K.P(NIGHT, .55, blur=26, stroke=70)); c.drawPath(edge, K.P(CALM, 1, stroke=46)); s.put(c_, path=half)
    c.save(); c.clipPath(half, True); c.drawPath(edge, K.P(WILD, 1, stroke=46)); c.restore(); c.drawPath(edge, K.P(NIGHT, 1, stroke=12))
    if dark > 0 or 16 < b < 31.6: wheel(s, f, x, y, a, half, R, dark)
    splinters(c, f, to)
    for t, i, o, wild, ty in TALK: balloon(s, t, f, i, o, wild, ty)
    balloon(s, 'Deal.', f, 30, 31.75, 1, 900, size=190)
    closing(s, f, y); return s.done()

if __name__ == '__main__': K.main(frame, beats=40)
