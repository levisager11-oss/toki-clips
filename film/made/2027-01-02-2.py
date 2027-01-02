"""Please do not touch: a tiny factory painting on a huge silent museum wall. One poke and the belts climb out of the frame."""
import sys, math
sys.path.insert(0, '../../film')
import numpy as np, cv2, skia
import kit as K
from kit import B, W, H, rnd, lerp

PLASTER, SHADE, INKY, CARD_W = (238, 235, 228), (196, 190, 180), (34, 32, 38), (255, 254, 250)
GOLD = [(122, 78, 22), (214, 158, 52), (255, 222, 128), (176, 116, 34)]
FLOOR = 1700
bt = lambda f: (f / K.FPS - K.GRID['offset']) * 160 / 60

# ------------------------------------------------ pixel things cut out of today's factory
def cutouts():
    a = K.foot('fabric-s4', 0).copy(); got = []
    for x, y in ((684, 1416), (684, 1204), (540, 54), (396, 530), (826, 800), (684, 1348)):
        p = a[max(0, y - 40):y + 40, x - 40:x + 40]; hi, lo = p.max(2).astype(int), p.min(2).astype(int)
        m = ((hi > 140) & ((hi - lo > 75) | (lo > 120))).astype(np.uint8) * 255
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)); got.append(K.image(np.dstack([p * (m[..., None] > 0), m])))
    return got
LOOT = None
def loot():
    global LOOT
    LOOT = LOOT or cutouts(); return LOOT
def sprite(c, im, x, y, size, turn=0):
    c.save(); c.translate(x, y); c.rotate(turn); c.drawImageRect(im, K.rect(-size / 2, -size / 2, size, size), skia.SamplingOptions(skia.FilterMode.kLinear)); c.restore()

HAND = ["....##........", "...#oo#.......", "...#oo#.......", "...#oo#.......", "...#oo###.....", "...#oo#oo###..", "...#oo#oo#oo##", ".###oo#oo#oo#o#",
        "#oo#oooooooo#o#", "#ooooooooooooo#", ".#oooooooooooo#", "..#ooooooooooo#", "..#oooooooooo#.", "...#ooooooooo#.", "...#oooooooo#..", "....#yyyyyyy#..", "....#yyyyyyy#..", "....#########.."]
def hand(c, x, y, u, lean=0):
    """the browser's own pointing hand; (x, y) is the fingertip"""
    c.save(); c.translate(x, y); c.rotate(lean)
    for dx, dy, dark in ((u * 1.1, u * 1.6, 1), (0, 0, 0)):
        ps = {k: skia.Path() for k in '#oy'}
        for j, row in enumerate(HAND):
            for i, k in enumerate(row):
                if k != '.': ps[k].addRect(K.rect((i - 5) * u + dx, j * u + dy, u + .6, u + .6))
        for k, col in (('#', INKY), ('o', (255, 255, 255)), ('y', K.YEL)): c.drawPath(ps[k], K.P(INKY, .16) if dark else K.P(col))
    c.restore()

# ------------------------------------------------ the four pictures
OW, OH, RIM = 1000, 1250, 88
HOME, DECK, SALE, PAD_ = (0, 0), (-4600, 0), (-4600, -5600), (0, -5600)
def canvas(which, f):
    b = bt(f)
    if which == 'fab':
        a = K.foot('fabric-s4', (f * 1.1 if b < 18 else 60 + (f - B(18)) * .8))[255:1605].copy()
        for at, big in ((15, 1.), (43, .5)):
            t = f - B(at)
            if 0 <= t < 60: a = ripple(a, t, big)
        return a
    if which == 'dos': return K.foot('dos-s4', 140 + max(0, f - B(20)) * 1.1)[120:1470]
    if which == 'lot': return K.foot('lot-47-s3', 176 + max(0, f - B(22)) * .7)[150:1500]
    return K.foot('wattage-s3', min(418, 228 + max(0, f - B(24)) * .95))[300:1650]
YY, XX = np.mgrid[0:1350, 0:1080].astype(np.float32)
def ripple(a, t, big):
    d = np.hypot(XX - 540, YY - 675); push = big * (70 * math.exp(-t / 7) * np.exp(-(d / 210) ** 2) + 46 * math.exp(-t / 20) * np.sin((d - t * 26) / 46) * np.exp(-((d - t * 26) / 190) ** 2))
    k = push / np.maximum(d, 1); g = cv2.remap(a, XX + (XX - 540) * k, YY + (YY - 675) * k, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    lit = (150 * big * math.exp(-t / 9) * np.exp(-((d - t * 26) / 110) ** 2))[..., None] * np.float32([.15, .9, 1.]); return np.clip(g + lit, 0, 255).astype(np.uint8)

def painting(s, im, x, y, z, turn=0, blank=0):
    """a gold moulding with the running picture inside; x, y = its centre on the screen, z = scale"""
    R = (OW / 2 + RIM) * z; L = (OH / 2 + RIM) * z; far = math.hypot(R, L)
    if x + far < 0 or x - far > W or y + far < 0 or y - far > H: return
    c = s.c; c.save(); c.translate(x, y); c.rotate(turn); w, h, r = OW * z, OH * z, RIM * z
    c.drawRect(K.rect(-w / 2 - r + 14 * z, -h / 2 - r + 44 * z, w + 2 * r, h + 2 * r), K.P((40, 30, 24), .5, blur=max(1, 34 * z)))
    o = [(-w / 2 - r, -h / 2 - r), (w / 2 + r, -h / 2 - r), (w / 2 + r, h / 2 + r), (-w / 2 - r, h / 2 + r)]
    for lo, hi, tone in ((0, 1, (2, 1, 3, 1)), (.3, .72, (1, 3, 0, 3)), (.42, .62, (2, 2, 1, 1)), (.86, 1, (0, 0, 2, 2))):
        q = [[(px + math.copysign(r * e, -px), py + math.copysign(r * e, -py)) for px, py in o] for e in (lo, hi)]
        for i in range(4):
            j = (i + 1) % 4; p = skia.Path(); p.addPoly([skia.Point(*v) for v in (q[0][i], q[0][j], q[1][j], q[1][i])], True); c.drawPath(p, K.P(GOLD[tone[i]]))
    if z > .12:
        for px, py in o:
            ax, ay = px + math.copysign(r * .5, -px), py + math.copysign(r * .5, -py); c.drawCircle(ax, ay, r * .62, K.P(GOLD[0])); c.drawCircle(ax, ay, r * .54, K.P(GOLD[1])); c.drawCircle(ax - r * .1, ay - r * .12, r * .26, K.P(GOLD[2]))
    if blank < 1:
        if blank > 0: im = K.coarse(im, 8 + int(130 * blank))
        if z < .6: im = cv2.resize(im, (max(8, int(w * 1.25)), max(8, int(h * 1.25))), interpolation=cv2.INTER_AREA)
        s.put(im, -w / 2, -h / 2, w, h)
    else: c.drawRect(K.rect(-w / 2, -h / 2, w, h), K.P((222, 214, 198)))
    c.drawRect(K.rect(-w / 2, -h / 2, w, 20 * z), K.P((0, 0, 0), .35)); c.drawRect(K.rect(-w / 2, -h / 2, 14 * z, h), K.P((0, 0, 0), .25)); c.restore()

# ------------------------------------------------ belts that leave the picture and run over the plaster
TILE = 128
def belt(s, pts, head, f, see, seed=0):
    """a conveyor along world points, grown `head` units so far"""
    c = s.c; z = see(1, 0)[0] - see(0, 0)[0]; t = TILE * z; done = 0; roll = f * 9.
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        L = math.hypot(bx - ax, by - ay); ux, uy = (bx - ax) / L, (by - ay) / L; n = min(L, head - done)
        if n <= 0: break
        x, y = see(ax, ay); c.save(); c.translate(x, y); c.rotate(math.degrees(math.atan2(uy, ux))); e = n * z + t / 2
        c.drawRect(K.rect(-t / 2 + 8 * z, -t / 2 + 26 * z, e + t / 2, t), K.P((40, 30, 24), .3)); c.drawRect(K.rect(-t / 2, -t * .56, e + t / 2, t * 1.12), K.P((14, 13, 24)))
        c.drawRect(K.rect(-t / 2, -t / 2, e + t / 2, t), K.P((110, 128, 166))); c.drawRect(K.rect(-t / 2, -t * .42, e + t / 2, t * .84), K.P((42, 47, 73)))
        k = (roll - done) % 64 - 64; slats = skia.Path(); marks = skia.Path()
        while k < n:
            px = see(ax + ux * k, ay + uy * k)
            if k > -40 and -99 < px[0] < W + 99 and -99 < px[1] < H + 99: slats.addRect(K.rect(k * z, -t * .42, 9 * z, t * .84)); marks.addRect(K.rect((k + 32) * z, -t * .17, 8 * z, t * .34)); marks.addRect(K.rect((k + 24) * z, -t * .25, 8 * z, t * .1)); marks.addRect(K.rect((k + 24) * z, t * .15, 8 * z, t * .1))
            k += 64
        c.drawPath(slats, K.P((58, 66, 100))); c.drawPath(marks, K.P((92, 104, 142))); c.restore(); gap = 150; k = (roll - done) % gap
        m = math.floor((roll - done) / gap)
        while k < n:
            px, py = see(ax + ux * k, ay + uy * k)
            if -99 < px < W + 99 and -99 < py < H + 99: sprite(c, loot()[int(rnd(m, seed) * 6) % 6], px, py, 112 * z)
            k += gap; m -= 1
        done += L

ROAD = [(-540, -10), (-4600 + 560, -10)], [(-4600, -690), (-4600, -5600 + 690)], [(-4600 + 560, -5600), (-560, -5600)]
SPILL = [([(250, 680), (250, 1000), (-900, 1000), (-900, 2600)], 16.0), ([(540, 260), (980, 260), (980, -1500), (2600, -1500)], 16.15), ([(-250, -690), (-250, -1150), (420, -1150), (420, -3300)], 16.3), ([(540, -330), (1900, -330), (1900, 2000)], 16.45), ([(-250, 690), (-250, 2400)], 16.2), ([(-540, 380), (-1500, 380), (-1500, -2300)], 16.5)]

# ------------------------------------------------ the guard
def guard(c, x, y, k, wake=0., look=0., hat=0., nod=0., reach=None, brow=0.):
    """feet at x, y; k px per unit of his 1650; reach = where his finger goes, on the screen"""
    c.save(); c.translate(x, y); c.scale(k, k); P = K.P; navy, deep, skin = (38, 48, 84), (26, 33, 60), (236, 184, 148)
    c.drawOval(K.rect(-300, -40, 640, 90), P((40, 30, 24), .28, blur=26))
    for lx in (-130, 20): c.drawRect(K.rect(lx, -700, 118, 660), P(deep)); c.drawPath(skia.Path.RRect(K.rect(lx - 34, -70, 158, 70), 34, 34), P((22, 20, 26)))
    c.drawPath(skia.Path.RRect(K.rect(-215, -1240, 430, 640), 120, 120), P(navy)); c.drawRect(K.rect(-215, -760, 430, 60), P((22, 20, 26))); c.drawRect(K.rect(-36, -766, 72, 72), P(GOLD[1]))
    for i in range(3): c.drawCircle(0, -1090 + i * 110, 15, P(GOLD[2]))
    c.drawCircle(-120, -1110, 30, P(GOLD[1]))
    arm = P(deep, stroke=104); arm.setStrokeCap(skia.Paint.kRound_Cap); c.drawLine(190, -1140, 214, -760, arm); c.drawCircle(214, -690, 56, P(skin))
    if not reach: c.drawLine(-190, -1140, -214, -760, arm); c.drawCircle(-214, -690, 56, P(skin))
    c.save(); c.translate(0, -1235); c.rotate(nod); c.drawRect(K.rect(-60, -40, 120, 80), P((214, 160, 126))); c.drawPath(skia.Path.RRect(K.rect(-150, -330, 300, 320), 130, 130), P(skin))
    for e in (-1, 1):
        ex = e * 66 + look * 26; r = 20 + 26 * wake
        if wake > .08: c.drawOval(K.rect(ex - 44, -205 - 44 * wake, 88, 88 * wake), P((255, 255, 255))); c.drawCircle(ex + look * 18, -205, min(20, 44 * wake), P(INKY))
        else: a = skia.Path(); a.addArc(K.rect(ex - 40, -235, 80, 50), 20, 140); c.drawPath(a, P(INKY, stroke=13))
        c.drawLine(ex - 40, -272 - 34 * brow + 6 * e, ex + 40, -272 - 34 * brow - 6 * e, P((96, 66, 48), stroke=20))
    c.drawOval(K.rect(-34 + look * 34, -190, 68, 78), P((222, 150, 118))); m = skia.Path(); m.addRoundRect(K.rect(-112 + look * 20, -112, 224, 50), 25, 25); c.drawPath(m, P((96, 66, 48)))
    c.save(); c.translate(0, -290); c.rotate(hat); c.drawPath(skia.Path.RRect(K.rect(-176, -130, 352, 130), 56, 56), P(navy)); c.drawRect(K.rect(-160, -44, 320, 44), P((22, 20, 26))); c.drawPath(skia.Path.RRect(K.rect(-190 + look * 30, -14, 380, 36), 18, 18), P((22, 20, 26))); c.drawCircle(look * 40, -78, 30, P(GOLD[1])); c.restore(); c.restore(); c.restore()
    if reach:
        sx, sy = x - 190 * k, y - 1120 * k; a = P(deep, stroke=104 * k); a.setStrokeCap(skia.Paint.kRound_Cap); q = skia.Path(); q.moveTo(sx, sy); q.quadTo((sx + reach[0]) / 2, max(sy, reach[1]) + 130 * k, reach[0] + 95 * k, reach[1] + 20 * k); c.drawPath(q, a)
        c.drawCircle(reach[0] + 70 * k, reach[1] + 12 * k, 62 * k, P(skin)); a = P(skin, stroke=40 * k); a.setStrokeCap(skia.Paint.kRound_Cap); c.drawLine(reach[0] + 20 * k, reach[1], reach[0] + 70 * k, reach[1], a)

# ------------------------------------------------ rooms, labels, flying things
def room(s, cx, cy, z, sy, warm=1.):
    c = s.c; x, y = 540 - cx * z, sy - cy * z; fl = sy + (FLOOR - cy) * z
    g = skia.GradientShader.MakeRadial(skia.Point(x if abs(x - 540) < 1500 else 540, y - 60 if abs(y - 900) < 1500 else 800), 1250, [skia.Color(255, 253, 247), skia.Color(*PLASTER), skia.Color(*SHADE)], [0., .42, 1.]); p = skia.Paint(Shader=g); c.drawRect(K.rect(0, 0, W, H), p)
    if fl < H:
        g = skia.GradientShader.MakeLinear([skia.Point(0, fl), skia.Point(0, max(fl + 300, H))], [skia.Color(196, 152, 106), skia.Color(122, 86, 58)]); c.drawRect(K.rect(0, fl, W, H - fl), skia.Paint(Shader=g))
        for i in range(-9, 10): c.drawLine(x + i * 560 * z, fl, x + i * 560 * z * (1 + (H - fl) / 260), H, K.P((92, 62, 42), .45, stroke=3))
        for i in (1, 2.4, 4.6, 8): c.drawLine(0, fl + 62 * i, W, fl + 62 * i, K.P((92, 62, 42), .25, stroke=3))
        c.drawRect(K.rect(0, fl - 120 * z, W, 120 * z), K.P((250, 248, 243))); c.drawRect(K.rect(0, fl - 124 * z, W, 5), K.P((170, 164, 154))); c.drawRect(K.rect(0, fl, W, 7), K.P((70, 48, 34), .7))

def rope(c, cx, cy, z, sy, kick=0):
    at = lambda x, y: (540 + (x - cx) * z, sy + (y - cy) * z)
    for i, px in enumerate((-820, 0 - 0, 820)):
        if i == 1: continue
        a, b_ = at(px, FLOOR + 170), at(px, FLOOR - 560); c.drawLine(*a, *b_, K.P(GOLD[3], stroke=44 * z)); c.drawCircle(*b_, 46 * z, K.P(GOLD[2])); c.drawOval(K.rect(a[0] - 120 * z, a[1] - 34 * z, 240 * z, 68 * z), K.P(GOLD[1]))
    a, d, m = at(-820, FLOOR - 520), at(820, FLOOR - 520), at(0, FLOOR - 40); p = skia.Path(); p.moveTo(*a); p.quadTo(*m, *d); c.drawPath(p, K.P((158, 32, 44), stroke=42 * z))

def label(s, t, f, at, until, y=330, size=92):
    """a printed museum label: lands, stands still, is taken away"""
    n, m = f - B(at), B(until) - f
    if n < 0 or m <= 0: return
    c = s.c; w = K.width(t, size); k = K.spring(n + 2, .5, .62) * min(1, m / 4); x, h = 540 - w / 2, size * 1.75
    c.save(); c.translate(540, y); c.scale(k, k); c.translate(-540, -y); c.drawRect(K.rect(x - 52, y - h / 2 + 12, w + 104, h), K.P((40, 30, 24), .4, blur=14)); c.drawRect(K.rect(x - 52, y - h / 2, w + 104, h), K.P(CARD_W))
    c.drawRect(K.rect(x - 52, y - h / 2, w + 104, h), K.P((206, 198, 184), stroke=4)); K.text(s, t, x, y + size * .33, size, INKY, log=False); c.restore()
    if n > 4 and m > 4: K.note(t, x, y - size / 2, w, size)

INKS = [(176, 140, 255), (255, 104, 62), (130, 212, 42), (255, 210, 63)]
def playing_card(c, x, y, size, turn, n, flip=1.):
    w, h = size, size * 1.42; c.save(); c.translate(x, y); c.rotate(turn); c.scale(max(.08, abs(flip)), 1); c.drawPath(skia.Path.RRect(K.rect(-w / 2 + 6, -h / 2 + 12, w, h), w * .1, w * .1), K.P((20, 14, 20), .35))
    c.drawPath(skia.Path.RRect(K.rect(-w / 2, -h / 2, w, h), w * .1, w * .1), K.P(INKS[n % 4] if flip > 0 else (246, 244, 238))); flip > 0 or c.drawPath(skia.Path.RRect(K.rect(-w * .4, -h * .42, w * .8, h * .84), w * .07, w * .07), K.P(INKS[n % 4])); t = ('7', '2', '+2', '6', '1')[n % 5] if flip > 0 else ''; q = w * .62; c.drawString(t, -K.width(t, q, 'x') / 2, q * .36, K.font('x', q), K.P(INKY)); c.restore()
def coin(c, x, y, r, spin):
    k = max(.12, abs(math.cos(spin))); c.drawOval(K.rect(x - r * k, y - r, 2 * r * k, 2 * r), K.P(GOLD[0])); c.drawOval(K.rect(x - r * k * .88, y - r * .88, 1.76 * r * k, 1.76 * r), K.P(GOLD[1])); c.drawOval(K.rect(x - r * k * .5, y - r * .5, r * k, r), K.P(GOLD[2]))
def fountain(s, f, at, x, y, kind, n=26, life=75):
    for i in range(n):
        t = f - at - rnd(i, 7) * 26
        if not 0 < t < life: continue
        vx, vy = (rnd(i, 1, n) - .5) * 30, -16 - 22 * rnd(i, 2, n); px, py = x + (rnd(i, 3) - .5) * 300 + vx * t, y + vy * t + .62 * t * t
        if kind == 'card': playing_card(s.c, px, py, 150 + 90 * rnd(i, 4), t * (rnd(i, 5) - .5) * 14, i, math.cos(t * .12 + i))
        else: coin(s.c, px, py, 30 + 34 * rnd(i, 4), t * .2 + i)
def exhaust(c, x, y, z, f, power):
    """square fire under a picture that would like to leave"""
    for i in range(70):
        a = (f * (.9 + .5 * rnd(i)) / 26 + rnd(i, 2)) % 1; q = (150 * (1 - a) + 60) * z; px = x + (rnd(i, 3) - .5) * 760 * z * (.5 + a); py = y + a * 1500 * z * power
        col = K.mix((255, 244, 190), (255, 136, 30), a * 2.4) if a < .42 else K.mix((255, 120, 24), (120, 112, 116), (a - .42) * 3)
        c.drawRect(K.rect(px - q / 2, py - q / 2, q, q), K.P(col, (1 - a) ** .6))

# ------------------------------------------------ the camera: what the eye rests on, by beat
STOPS = [(0, 0, 0, 1.02, 1050), (.9, 0, 0, 1.0, 1050), (3.4, 0, 0, .2, 900), (11.99, 0, 0, .215, 900), (12, 0, 0, .9, 1090), (15, 0, 0, .95, 1090), (17.4, 0, 0, .62, 1040), (18.2, 0, 0, .6, 1000),
         (20, *DECK, .94, 1060), (21.3, *DECK, .9, 1060), (22, *SALE, .94, 1060), (23.3, *SALE, .9, 1060), (24, *PAD_, .9, 1000), (26, *PAD_, .8, 860), (28.2, 0, -8400, .5, 900)]
def camera(f):
    b = bt(f)
    if b >= 36: return 0, 0, .3, 1085
    for p, q in zip(STOPS, STOPS[1:]):
        if b < q[0]:
            t = K.span(b, p[0], q[0]); t = K.ease(t) if p[0] != .9 else K.out(t, 5) * K.ease(min(1, t * 6))
            z = math.exp(lerp(math.log(p[3]), math.log(q[3]), t)); far = math.hypot(q[1] - p[1], q[2] - p[2])
            if far > 900: z *= 1 - .45 * math.sin(math.pi * t)
            return lerp(p[1], q[1], t), lerp(p[2], q[2], t), z, lerp(p[4], q[4], t)
    return STOPS[-1][1:]

def fingertip(b):
    """tiptoe: it only moves on the beat, and freezes when somebody stirs"""
    if b < 12:
        k = sum(K.ease(K.span(b, n, n + .55)) for n in (4, 5, 6, 9, 10, 11)); hop = sum(math.sin(math.pi * K.span(b, n, n + .55)) for n in (4, 5, 6, 9, 10, 11))
        return lerp(-2900, -560, k / 6), lerp(1500, 620, k / 6) - 130 * hop
    if b < 15: u = K.ease(K.span(b, 12, 14)); j = 5 * K.span(b, 13.4, 14.8); w = K.ease(K.span(b, 14.45, 14.8)) * 110 - 230 * K.inn(K.span(b, 14.8, 15)); return lerp(-330, 0, u) + j * math.sin(b * 41), lerp(640, 130, u) + w + j * math.cos(b * 37)
    if b < 16: return 0, 15
    return -1500 * K.inn(K.span(b, 16, 17.6), 2), 15 + 2600 * K.inn(K.span(b, 16, 17.6), 2)

def gallery(f):
    b = bt(f); cx, cy, z, sy = camera(f); jolt = sum(K.hit(f, B(n), 6) for n in (16, 20, 22, 24, 26)) * (b < 29)
    if 24.8 < b < 28.5: jolt += .5
    sy += jolt * 20 * math.sin(f * 2.3); see = lambda x, y: (540 + jolt * 14 * math.sin(f * 1.7) + (x - cx) * z, sy + (y - cy) * z)
    s = K.Stage(PLASTER); c = s.c; room(s, cx, cy, z, sy)
    after = b >= 36
    if b < 19.5 or after: 
        if not after: rope(c, cx, cy, z, sy)
    if 16 <= b < 36:
        for i, (pts, at) in enumerate(SPILL): belt(s, pts, 5200 * K.span(b, at, at + 3) ** .8 * 1., f, see, i)
        for i, (pts, a0, a1) in enumerate(zip(ROAD, (16.1, 20.8, 22.8), (19.9, 21.95, 23.95))):
            if b > a0: L = math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]); belt(s, pts, L * (K.ease(K.span(b, a0 if i else 18.2, a1)) if i or b > 18.2 else 0) + (900 * K.out(K.span(b, 16.1, 18), 2) if not i else 0), f, see, 9 + i)
    if b > 23.5 and not after:                                  # the long wall above, fully hung: it goes by as the rocket leaves
        for i in range(18):
            px = (-1300, 1250, 30)[i % 3] + 160 * (rnd(i) - .5); py = -7350 - 1180 * (i // 3) - 330 * (i % 3); who = ('dos', 'lot', 'fab')[i % 3]
            if i % 3 == 2 and i < 6: continue
            painting(s, canvas(who, f), *see(px, py), z * .8, (rnd(i, 8) - .5) * 8 + 10 * jolt * math.sin(f * .5 + i))
    if b < 20 or after:
        t = f - B(36); painting(s, canvas('fab', f), *see(0, 0), z * (1 + .05 * K.hit(f, B(16), 7)), (13 * math.exp(-t / 50) * math.cos(t * .13) + 3.5) if after else 2.5 * math.sin(f * .9) * K.hit(f, B(16), 16))
    for who, at, place in (('dos', 20, DECK), ('lot', 22, SALE)):
        if 17 < b < 25 : painting(s, canvas(who, f), *see(*place), z * (1 + .07 * K.hit(f, B(at), 7)), 3 * K.hit(f, B(at), 14) * math.sin(f * .8), 1 if b < at - .12 else max(0, 1 - K.span(b, at - .12, at + .35)))
    if 22.5 < b < 36:
        up = K.inn(K.span(b, 25.9, 28.2), 2.); x, y = see(0, -5600 - 2800 * up); shake = K.span(b, 24.6, 26) * (1 - up * .6)
        if b > 24.7: exhaust(c, x, y + OH / 2 * z, z, f, .25 + .9 * K.span(b, 24.7, 26.4))
        painting(s, canvas('wat', f), x + 9 * shake * math.sin(f * 2.9), y, z, 2.4 * shake * math.sin(f * 1.9), 1 if b < 23.88 else max(0, 1 - K.span(b, 23.88, 24.35)))
    if 20 <= b < 23: fountain(s, f, B(20), *see(DECK[0], DECK[1] - 100), 'card')
    if 22 <= b < 25: fountain(s, f, B(22), *see(SALE[0], SALE[1] + 60), 'coin', 34)
    if b < 20:                                                   # the night watch
        peek = K.ease(K.span(b, 6.9, 7.1)) * (1 - K.ease(K.span(b, 8.5, 8.75))); gx, gy = see(1330, FLOOR + 110); boo = K.ease(K.span(b, 15, 15.3))
        guard(c, gx, gy, z, max(peek * .75, boo), -1 * max(peek, boo), -24 * boo, (3 + 5 * math.sin(f * .045)) * (1 - max(peek, boo)), None, max(peek * .5, boo))
    if 3.6 < b < 18: hx, hy = fingertip(b); hand(c, *see(hx, hy), 36 * z, -4 if b < 12 else 0)
    if 15 <= b < 17:
        t = f - B(15); x, y = see(0, 0); c.drawCircle(x, y, 60 + 900 * K.out(t / 34, 2), K.P((70, 226, 255), .8 * math.exp(-t / 11), stroke=16))
    if 16 <= b < 18.5:
        for i in range(44):                                       # loose parts burst over the moulding
            t = f - B(16) - rnd(i, 4) * 10; a = rnd(i) * 6.283; v = 12 + 26 * rnd(i, 2)
            if t > 0: x, y = see(0, 0); sprite(c, loot()[i % 6], x + math.cos(a) * v * t, y + math.sin(a) * v * t - 9 * t + .55 * t * t, 70 + 90 * rnd(i, 3), t * 9 * (rnd(i, 6) - .5))
    if after: aftermath(s, f, see, z)
    return s

def aftermath(s, f, see, z):
    b = bt(f); c = s.c
    for i in range(9): x, y = see(-1650 + 300 * i + 120 * rnd(i, 3), FLOOR + 200 + 260 * rnd(i, 2)); c.save(); c.translate(x, y); c.scale(1, .45); playing_card(c, 0, 0, 62, 360 * rnd(i, 9), i); c.restore()
    for i in range(12): x, y = see(-1500 + 2900 * rnd(i, 21), FLOOR + 150 + 420 * rnd(i, 22)); sprite(c, loot()[i % 6], x, y, 46, 360 * rnd(i, 23))
    look = -1 if b < 37.6 else K.lerp(-1, 1, K.ease(K.span(b, 38, 38.3))) if b < 39.5 else K.lerp(1, -1, K.ease(K.span(b, 39.5, 39.8)))
    go = K.ease(K.span(b, 41, 42.6)) - .2 * K.ease(K.span(b, 42.6, 42.85)) + .2 * K.inn(K.span(b, 42.85, 43)); back = K.ease(K.span(b, 44.2, 45)); gx, gy = see(1080, FLOOR + 110); tip = see(20, 20); rest = (gx - 214 * z, gy - 700 * z); u = go * (1 - back)
    guard(c, gx, gy, z * 1.02, K.lerp(1, .6, K.ease(K.span(b, 38, 41))), look, -17, 2 * math.sin(f * .05), (lerp(rest[0], tip[0], u), lerp(rest[1], tip[1], u)) if u > .01 else None, 1 - .6 * K.span(b, 38, 41))
    t = f - B(43)
    if t > 0: x, y = see(0, 0); c.drawCircle(x, y, 20 + 190 * K.out(t / 26, 2), K.P((40, 190, 230), math.exp(-t / 9), stroke=8)); d = min(t, 64); land = see(0, FLOOR + 190)[1]; fall = y - 9 * d + .33 * d * d; sprite(c, loot()[0], x - 3.4 * d, fall if fall < land else land - 26 * abs(math.sin((d - 54) * .32)) * (d < 63), 62, -9 * d)
    t = f - B(36)                                                # the last card takes its time
    if t < 190: y = min(1640, 250 + 7.4 * t); playing_card(c, 215 + 95 * math.sin(t * .055), y, 92, 24 * math.cos(t * .055), 2)

# ------------------------------------------------ one breath of everything
def storm(f):
    b = bt(f); t = f - B(28); u = K.span(b, 28, 35); far = K.zoom(K.foot('fabric-s3', 40 + t * 1.6), 2.5 - .9 * K.ease(u) + .1 * K.hit(f, B(32), 8), (540, 900), 0)
    if b < 29: far = K.tiles(gallery(f).done().copy(), far, K.span(b, 28, 29), (540, 900), 90, (70, 226, 255))
    s = K.Stage(far); c = s.c; cast = []
    for i in range(20):
        born = 28 + i * .16; k = K.spring((b - born) * 22.5, .3, .6)
        if b < born: continue
        a = i * 2.4 + t * .034 * (1 + .5 * u); deep = .5 + .5 * math.sin(a * 1. + i); r = 300 + 330 * rnd(i, 3) + 60 * math.sin(t * .05 + i); cast.append((deep, i, 540 + r * math.cos(a) * 1.0, 930 + r * 1.35 * math.sin(a), (.13 + .25 * deep) * k, 22 * math.sin(t * .06 + i * 2)))
    for deep, i, x, y, z, turn in sorted(cast):
        painting(s, canvas(('dos', 'wat', 'lot', 'fab')[i % 4], f), x, y, z, turn)
        for j in range(3):
            a = (t / 62 + rnd(i, j, 4)) % 1; w = rnd(i, j) * 6.283 + a * 2; q = 1100 * a ** 1.4; px, py = 540 + q * math.cos(w), 930 + q * math.sin(w) * 1.3
            if j == 0: playing_card(c, px, py, 60 + 190 * a, a * 500, i, math.cos(a * 9 + i))
            elif j == 1: coin(c, px, py, 14 + 50 * a, a * 12 + i)
            else: sprite(c, loot()[i % 6], px, py, 50 + 150 * a, a * 400)
    k = K.span(b, 33.6, 35.9)                                    # and the rocket comes straight at you
    if k > 0: z = .1 + 1.75 * K.inn(k, 2.4); x, y = 540 + 330 * (1 - k) * math.cos(k * 7), 960 + 420 * (1 - k) * math.sin(k * 7); exhaust(c, x, y + 600 * z, z, f, 1); painting(s, canvas('wat', f), x, y, z, 30 * (1 - k) * math.sin(k * 9))
    return s

def frame(f):
    b = bt(f); s = storm(f) if 28 <= b < 36 else gallery(f)
    label(s, 'Please do not touch.', f, .25, 8.6); label(s, 'Just one poke.', f, 9, 15); label(s, 'Oops.', f, 16.6, 19.6, size=130); label(s, 'Please touch.', f, 37, 39.6, size=104)
    if b >= 39.6:                                                # mounted letters, one after another
        t, z = 'playtoki.app', 150; x0 = 540 - K.width(t, z, 'x') / 2; n = f - B(39.6)
        for i, q in enumerate(t):
            k = K.out((n - i * 1.5 + 1) / 10, 3)
            if k > 0: x = x0 + K.width(t[:i], z, 'x'); K.text(s, q, x + 5, 420 + 9 - 40 * (1 - k), z, (40, 30, 24), 'x', .28 * k, 5, log=False); K.text(s, q, x, 420 - 40 * (1 - k), z, INKY, 'x', k, log=False)
        if n > 24: K.note(t, x0, 300, 1080 - 2 * x0, z)
        if b > 41: u = 'Free browser games'; w = K.width(u, 66); K.text(s, u, 540 - w / 2, 530, 66, (150, 98, 26), 'b', K.clamp((b - 41) * 3))
    return s.done()

if __name__ == '__main__': K.main(frame, beats=48)
