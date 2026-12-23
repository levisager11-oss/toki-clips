"""One push: a table of dominoes. Their hidden backs are pieces of gameplay; toppled, they are one playing picture."""
import sys, math
sys.path.insert(0, '../../film')
import numpy as np, cv2, skia
import kit as K
from kit import B, W, H

FELT, IVORY, GOLD, DOT = (214, 58, 44), (250, 243, 226), K.YEL, (30, 26, 34)
SS = 1.5                                                   # drawn larger, then shrunk: skia's meshes have no smooth edges
COLS, ROWS, DW, DD, TALL, THICK = 12, 12, 90., 160., 200., 15.
REST = math.pi / 2 - math.asin(THICK / DD)                # a fallen one leans on the next
FOC = 2500.

# ---- the table: three pictures wide, four long. The middle column is the story. ----
#        name, frame of the clip when film frame = `ref`, ref
LEFT = ['blocktown-s3', 'apex-s1', 'popline-s2', 'apex-s0', 'apex-s1']
RIGHT = ['popline-s2', 'blocktown-s3', 'apex-s1', 'popline-s2', 'blocktown-s3']
HIT = [B(8), B(16), B(21)]                                 # the moment in game 0, 1, 2 that knocks over the next field
FROM = [(450, 1600), (870, 1300), (170, 1665)]            # and where in the picture it happens
MID = [('apex-s3', 322, HIT[0]), ('popline-s2', 228, HIT[1]), ('lot-47-s1', 96, HIT[2]), ('blocktown-s3', 60, B(22)), ('apex-s0', 60, 0)]      # the last entry lies behind the first (k = -1)

def clip(k, side, f):
    if side == 0:
        n, at, ref = MID[k]
        if not (k < 3 and f >= B(23.5)): return K.foot(n, max(0, at + f - ref))
        return third(n, at + f - ref)                      # small in the picture by then, and it has to go on playing
    n = (LEFT if side < 0 else RIGHT)[k]; return third(n, f - B(20) + 60 + 37 * k)

_thirds = {}
def third(name, f):
    """whole clips kept in memory at a third of the size; they run forth and back"""
    if name not in _thirds:
        c = K._Clip(name); _thirds[name] = [cv2.resize(c(i), (360, 640), interpolation=cv2.INTER_AREA) for i in range(0, c.n, 3)]
    a = _thirds[name]; m = 2 * len(a) - 2; i = int(f // 3) % m; return a[min(i, m - i)]

# ---- one strip of paint under every picture: domino faces with pips and plain colours ----
def pips(c, x, y, w, h, n, ink=DOT):
    c.drawRect(K.rect(x + w * .14, y + h / 2 - 2, w * .72, 4), K.P(ink, .8))
    spots = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, 1), (-1, 1), (1, -1)], 5: [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)], 6: [(-1, -1), (1, 1), (-1, 1), (1, -1), (-1, 0), (1, 0)]}
    for half_, k in ((.25, n % 6 + 1), (.75, (n * 5 + 2) % 6 + 1)):
        for i, j in spots[k]: c.drawCircle(x + w / 2 + i * w * .25, y + h * half_ + j * h * .13, w * .092, K.P(ink))
def paint_strip():
    s = K.Stage(IVORY); c = s.c
    for n in range(8):
        x = n * 130; g = n == 7; c.drawRect(K.rect(x, 0, 130, 290), K.P(GOLD if g else IVORY))
        c.drawRect(K.rect(x + 2, 2, 126, 286), K.P((190, 172, 140) if not g else (220, 160, 20), 1, stroke=5)); pips(c, x + 8, 8, 114, 274, n if not g else 4)
    for i, q in enumerate((IVORY, GOLD, (0, 0, 0))): c.drawRect(K.rect(i * 60, 300, 60, 50), K.P(q))
    s.flush(); return s.px[:360, :, :3].copy()
STRIP = paint_strip(); STRIP3 = cv2.resize(STRIP, (360, 120), interpolation=cv2.INTER_AREA)

# ---- when does each domino fall ----
def start(k, side):
    """frame of the fall for every domino (rows, cols) of a block"""
    j, i = np.mgrid[0:ROWS, 0:COLS]; x = (i + .5) * DW + side * W; y = j * DD
    if side == 0 and k == 0: return -60 + j * 6.2 + np.abs(i - 7) * 1.1
    if side == 0 and k < 0: return np.full(x.shape, -999.)
    if side == 0 and k < 3: x0 = FROM[k - 1][0]; return HIT[k - 1] + 13 + j * 4.7 + np.abs(x - x0) / DW * 1.5
    d = np.hypot((x - 170) * .8, y + (k - 3) * H * .9 + (0 if side == 0 else 0)); base = HIT[2] + 13
    return base + np.hypot(np.maximum(0, np.abs(x - 170) - 100) * .8, 0) / 26 + np.abs(y + (k - 3) * H) / (34 if k == 3 else 52) + (5 if side else 0)
START = {(k, s): start(k, s).astype(np.float32) for k in range(-1, 4) for s in (-1, 0, 1)}
LAST = (3, 0, 6, 6)                                        # the one that is missed: block 3, middle, row 6, column 6
START[(3, 0)][6, 6] = 1e6
LX, LY = 6.5 * DW, 3 * H + 6 * DD

def angle(n):
    n = np.maximum(0, n); a = REST * (n / 15.) ** 2.3; late = n > 15
    return np.where(late, REST - .10 * np.abs(np.sin((n - 15) * .5)) * np.exp(-(n - 15) / 5.), a)

# ---- the camera: looks at (x, y) on the table from the viewer's side, tilted back by `pitch` ----
KEYS = [  # beat, x, y, pitch, distance
    (-1, 560, 760, 47, .74), (0, 560, 800, 45, .78), (3.3, 540, 960, 0, 1), (8.5, 540, 960, 0, 1),
    (10.2, 540, 2080, 52, .98), (12, 540, 2880, 0, 1), (16.5, 540, 2880, 0, 1), (18, 540, 3960, 50, .98), (19.5, 540, 4800, 0, 1),
    (21.5, 540, 4800, 0, 1), (24.2, 540, 5000, 46, 2.6), (28, 540, 4500, 32, 3.7), (29.2, 540, 4600, 34, 3.6), (31.4, LX, LY - 40, 50, .46), (35, LX, LY - 30, 57, .36), (36, LX, LY + 98, 0, .088), (50, LX, LY + 98, 0, .088)]
def camera(f):
    b = (f / K.FPS - K.GRID['offset']) * K.GRID['bpm'] / 60
    for p, q in zip(KEYS, KEYS[1:]):
        if b < q[0]: break
    u = K.clamp((b - p[0]) / (q[0] - p[0])); u = K.out(u, 2.2) if p[0] < 0 or p[0] == 0 else u * u * (3 - 2 * u)
    x, y, t, d = (K.lerp(p[i], q[i], u) for i in (1, 2, 3, 4))
    for h in HIT:                                          # the table takes the blow
        if 0 <= f - h < 20 or 0 <= f - h - 13 < 12: d *= 1 - .012 * K.hit(f, h, 5)
    return x, y, math.radians(t), d * FOC
def project(P, cam):
    x, y, t, d = cam; X = P[..., 0] - x; Y = P[..., 1] - y; Z = P[..., 2] - THICK
    ct, st = math.cos(t), math.sin(t); depth = np.maximum(30, d - Y * st - Z * ct); up = Y * ct - Z * st
    return np.stack([(W / 2 + FOC * X / depth) * SS, (H / 2 + FOC * up / depth) * SS], -1), d - Y * st - Z * ct

SHADE = {'top': 1.0, 'front': .93, 'edge': 1.06, 'side': .66}
def block(c, k, side, f, cam):
    """all dominoes of one picture as one mesh"""
    x0, y0 = side * W, k * H
    # is any of it in view?
    corner = np.array([[x0 + a * W, y0 + b * H, z] for a in (0, .5, 1) for b in np.linspace(0, 1, 7) for z in (0, TALL)]); p, dep = project(corner, cam)
    ok = dep > 60
    if not ok.any(): return
    q = p[ok] / SS
    if ok.all() and (q[:, 0].max() < 0 or q[:, 0].min() > W or q[:, 1].max() < 0 or q[:, 1].min() > H): return
    n = f - START[(k, side)]; a = angle(n); j, i = np.mgrid[0:ROWS, 0:COLS]
    if k == 3 and side == 0: a = a.copy(); a[6, 6] = last_angle(f)
    lift = np.zeros_like(a)
    if side == 0 and k < 3 and f >= HIT[k]:                # the blow runs through the fallen picture
        r = np.hypot((i + .5) * DW - FROM[k][0], (j + .5) * DD - FROM[k][1]); w = (f - HIT[k]) * 62. - r
        lift = 95 * np.exp(-(w / 150.) ** 2) * np.exp(-r / 1500)
    sa, ca = np.sin(a), np.cos(a); g = 1.2
    xl, xr = x0 + i * DW + g, x0 + (i + 1) * DW - g; hy = y0 + j * DD
    def at(b, h): return hy - b * ca + h * sa, b * sa + h * ca + lift       # b behind the hinge, h up the body
    fb, ft, bb, bt = at(0, 0), at(0, TALL), at(THICK, 0), at(THICK, TALL)
    tex = clip(k, side, f); pic_h = tex.shape[0]; s = pic_h / H
    order = np.argsort(np.where(n > 17, -1e5 - j, j).ravel(), kind='stable')
    faces = []; ey = cam[1] + cam[3] * math.sin(cam[2]); ez = THICK + cam[3] * math.cos(cam[2])
    def faces_eye(p, ny, nz): return (ey - p[0]) * ny + (ez - p[1]) * nz > 0
    def quad(p1, p2, u0, u1, v0, v1, col, seen):           # p1 = lower edge (y, z), p2 = upper edge
        P = np.stack([np.stack([xl, *p1], -1), np.stack([xr, *p1], -1), np.stack([xr, *p2], -1), np.stack([xl, *p2], -1)], 2)
        T = np.stack([np.stack([u0, v0], -1), np.stack([u1, v0], -1), np.stack([u1, v1], -1), np.stack([u0, v1], -1)], 2)
        faces.append((P, T, np.broadcast_to(col, a.shape), seen))
    one = np.ones_like(a); L = lambda v: one * v * s
    gold = np.zeros_like(a, bool)
    if k == 3 and side == 0: gold[6, 6] = True
    face = np.where(gold, 7, (i * 5 + j * 3 + k * 2 + side) % 7)
    sw = np.where(gold, 90., 30.); swv = pic_h + 325 * s
    # solid sides, seen from the middle outwards
    camx = cam[0]
    left = xl > camx; xs = np.where(left, xl, xr); seen = np.where(left, xl - camx, camx - xr) > 0
    P = np.stack([np.stack([xs, *q_], -1) for q_ in (fb, ft, bt, bb)], 2); T = np.stack([np.stack([sw * s, one * swv], -1)] * 4, 2); faces.append((P, T, np.broadcast_to(.62, a.shape), seen))
    # back: the piece of the picture
    quad(bb, bt, (i * DW + g) * s, ((i + 1) * DW - g) * s, L(1) * 0 + j * DD * s, np.minimum(j * DD + TALL, H) * s, .5 + .5 * sa, faces_eye(bb, -ca, sa))
    if gold.any():                                         # the last one is yellow on both sides
        faces[-1][1][gold] = (90 * s, swv)
    # front with pips
    quad(fb, ft, (face * 130 + 2) * s, (face * 130 + 128) * s, one * (pic_h + 288 * s), one * (pic_h + 2 * s), .97 - .5 * sa, faces_eye(fb, ca, -sa))
    # upper edge
    quad(ft, bt, sw * s - 5 * s, sw * s + 5 * s, one * (swv - 5 * s), one * (swv + 5 * s), 1.0 - .12 * sa, faces_eye(ft, sa, ca))
    PP = np.stack([q_[0] for q_ in faces], 2).reshape(ROWS * COLS, 4, 4, 3)[order]; TT = np.stack([q_[1] for q_ in faces], 2).reshape(-1, 4, 4, 2)[order]
    CC = np.stack([q_[2] for q_ in faces], 2).reshape(-1, 4)[order]; VV = np.stack([q_[3] for q_ in faces], 2).reshape(-1, 4)[order]
    S, dep = project(PP, cam)
    # shadows on the felt (or on nothing, when it lies)
    keep = VV & (dep > 14).all(-1) & (S[..., 0].max(-1) > 0) & (S[..., 0].min(-1) < W * SS) & (S[..., 1].max(-1) > 0) & (S[..., 1].min(-1) < H * SS)
    h_ = np.clip(TALL * ca, 0, None); sh = np.stack([np.stack([xl, hy - THICK, one * 0], -1), np.stack([xl + h_ * .75, hy - THICK - h_ * .32, one * 0], -1), np.stack([xr + h_ * .75, hy - THICK - h_ * .32, one * 0], -1), np.stack([xr, hy, one * 0], -1)], 2).reshape(-1, 4, 3)
    sp, sd = project(sh, cam); path = skia.Path()
    for q_ in sp[(sd > 60).all(-1) & (sp[..., 1].max(-1) > 0) & (sp[..., 1].min(-1) < H * SS)]: path.addPoly([skia.Point(*map(float, z)) for z in q_], True)
    path.setFillType(skia.PathFillType.kWinding); c.drawPath(path, K.P((90, 12, 14), .5))
    if not keep.any(): return
    tri = [0, 1, 2, 0, 2, 3]; V = S[keep][:, tri].reshape(-1, 2).tolist(); U = TT[keep][:, tri].reshape(-1, 2).tolist()
    col = np.repeat((np.clip(CC[keep], 0, 1) * 255).astype(np.int64), 6); col = (0xFF000000 | col << 16 | col << 8 | col).tolist()
    tex = np.vstack([tex, STRIP if s == 1 else STRIP3]); im = K.image(tex); Pt = skia.Point
    sh_ = im.makeShader(skia.TileMode.kClamp, skia.TileMode.kClamp, skia.SamplingOptions(skia.FilterMode.kLinear))
    p_ = skia.Paint(Shader=sh_); c.drawVertices(skia.Vertices(skia.Vertices.kTriangles_VertexMode, [Pt(*v) for v in V], [Pt(*v) for v in U], col), p_, skia.BlendMode.kModulate)

def last_angle(f):
    if f < B(31): return 0.
    a = 0.
    for b, z in ((31, .05), (32, .08), (33, .13), (34, .20)):          # it cannot make up its mind
        n = f - B(b)
        if 0 <= n < 26: a = z * math.sin(n / 25.7 * math.pi * 2) * (1 - n / 40)
    if f >= B(35): a = .02 + 1.45 * K.inn((f - B(35)) / (B(36) - B(35) - 5), 2)
    return min(REST, max(-.16, a))

_big = [None]
def table(f):
    cam = camera(f); w, h = int(W * SS), int(H * SS)
    if _big[0] is None: _big[0] = np.empty((h, w, 4), np.uint8)
    px = _big[0]; surf = skia.Surface.MakeRasterDirect(skia.ImageInfo.Make(w, h, skia.kRGBA_8888_ColorType, skia.kPremul_AlphaType), px, w * 4); c = surf.getCanvas()
    grad = skia.GradientShader.MakeRadial(skia.Point(w / 2, h * .55), h * .75, [skia.Color(*FELT), skia.Color(150, 28, 30)]); c.drawPaint(skia.Paint(Shader=grad))
    for k in range(-1, 4):
        if k < 0 and f > B(3): continue
        for side in (-1, 1, 0): block(c, k, side, f, cam)
    surf.flushAndSubmit(); return cv2.resize(px[..., :3], (W, H), interpolation=cv2.INTER_AREA), cam

# ---- the commentator: every letter is a small domino of its own ----
def tiles_say(s, lines, f, at, until, y=236, full=None):
    if not at <= f < until + 16: return
    tw, th = 92, 128; count = 0; x_min, x_max = W, 0
    for r, t in enumerate(lines):
        x = W / 2 - (len(t) * tw - t.count(' ') * 44) / 2
        for ch in t:
            k = K.spring(f - at - count * .9, .5, .58) if f < until else 1 - K.inn((f - until - count * .7) / 7, 2)
            if ch != ' ' and k > .02:
                top = y + r * (th + 12); s.c.save(); s.c.translate(0, top + th); s.c.scale(1, k); s.c.translate(0, -top - th)
                s.box(x + 7, top + 9, tw - 6, th, (0, 0, 0), .38, 14); s.box(x + 3, top, tw - 6, th, (196, 178, 146), 1, 14); s.box(x + 3, top, tw - 6, th - 9, IVORY, 1, 14)
                K.text(s, ch, x + tw / 2 - K.width(ch, 98, 'x') / 2, top + 93, 98, DOT, 'x', log=False); s.c.restore(); x_min, x_max = min(x_min, x), max(x_max, x + tw)
            x += tw - (44 if ch == ' ' else 0); count += 1
    if at + count * .9 + 5 < f < until: K.note(full, x_min, y, x_max - x_min, len(lines) * (th + 12))

def ending(f):
    """the last one, flat on the lens"""
    n = f - B(36); s = K.Stage(GOLD); k = 1 + .10 * math.exp(-n / 5) * math.cos(n * .7); c = s.c
    c.translate(W / 2, H / 2); c.scale(k, k); c.translate(-W / 2, -H / 2)
    s.box(-60, -60, W + 120, H + 120, (222, 160, 22)); s.box(26, 26, W - 52, H - 52, GOLD, 1, 90)
    s.box(110, 790, W - 220, 16, DOT, 1, 8)
    for q, (x, y) in enumerate(((240, 980), (510, 1215), (780, 1450), (780, 980), (240, 1450))):
        u = K.spring(n - 3 - q * 3, .5, .55); name = ('apex-s3', 'popline-s2', 'blocktown-s3', 'lot-47-s1', 'apex-s1')[q]; R = 128
        c.drawCircle(x, y, R, K.P(DOT))
        if u > .02:
            p = skia.Path(); p.addCircle(x, y, (R - 9) * min(1.03, u)); im = K.small(name, max(0, f - B(36) + 30), 300, crop=((60, 640, 900), (60, 1200, 560), (100, 500, 900), (20, 330, 380), (60, 800, 900))[q]); s.put(im, x - R, y - R, 2 * R, path=p)
    a = 'playtoki.app'; size = 142; w = K.width(a, size, 'x'); K.text(s, a, 540 - w / 2, 480, size, DOT, 'x'); t = 'Free browser games'; z = 78
    if n > 10: K.text(s, t, 540 - K.width(t, z) / 2, 630, z, DOT, 'b', a=K.clamp((n - 10) / 8))
    return s.done()

SAY = [(['One push.'], 'One push.', -.3, 5), (['Down goes', 'the next.'], 'Down goes the next.', 8.8, 13), (['And the', 'next.'], 'And the next.', 16.8, 20), (['Oh no.'], 'Oh no.', 22.5, 27), (['Missed', 'one.'], 'Missed one.', 30.5, 33), (['Your turn.'], 'Your turn.', 33.6, 35.6)]

def flat(f):
    """while the camera looks straight down at a finished picture, the footage itself"""
    for k, a, b in ((0, B(3.3), HIT[0]), (1, B(12), HIT[1]), (2, B(19.5), HIT[2])):
        if a <= f < b: return k, K.clamp((f - a) / 14)
    return None

def frame(f):
    if f >= B(36): return ending(f)
    z = flat(f)
    if z and z[1] >= 1: pic = clip(z[0], 0, f)
    else:
        pic, cam = table(f)
        if z: pic = cv2.addWeighted(clip(z[0], 0, f), z[1], pic, 1 - z[1], 0)
    s = K.Stage(pic)
    for lines, full, a, b in SAY: tiles_say(s, lines, f, B(a), B(b), full=full)
    return s.done()

if __name__ == '__main__': K.main(frame, beats=44)
