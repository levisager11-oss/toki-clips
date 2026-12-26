# "This loop is cheating": five hidden rules. Each one is shown, then marked: rings that follow a thing in the footage,
# and a small gauge that shows the rule itself.
import sys; sys.path.insert(0, '../../film')
import math, skia
import long as L, kit as K

W, H, FPS = K.W, K.H, K.FPS
RED, GREEN, GREY = (240, 84, 72), (88, 214, 120), (150, 158, 170)


# ---------- following something in the footage ----------
# Places in the footage: second of the clip, x, y (1920x1080), radius.
TRACK = {
    'wing': [(13.7, 933, 742, 88), (13.9, 1018, 736, 86), (14.1, 1057, 727, 82), (14.3, 1060, 665, 76), (14.5, 1053, 634, 72), (14.8, 1053, 628, 70), (14.9, 1060, 610, 70), (15.2, 1046, 602, 72), (15.8, 1089, 644, 88)],
    'ahead': [(15.2, 988, 566, 42), (15.4, 984, 570, 42), (15.6, 985, 574, 42), (15.8, 976, 572, 44)],
    'waits': [(10.5, 767, 416, 62), (11, 750, 420, 62), (12.5, 702, 430, 62), (14, 652, 442, 62), (16, 588, 454, 62), (19, 492, 472, 62)],
    'riders': [(6.7, 1082, 640, 56), (6.9, 1055, 628, 56), (7.1, 1043, 612, 56), (7.3, 1028, 606, 56), (7.9, 1018, 606, 56), (8.1, 995, 598, 56), (8.6, 995, 598, 56)],
}


def shot(b, t):
    f = round((b['t0'] + t) * FPS); return next((x for x in reversed(b['shots']) if x['f0'] <= f), b['shots'][0]), f


def second(b, t):
    """The second of the footage that is on screen."""
    sh, f = shot(b, t); return sh['at'] + (f - sh['f0']) / FPS * sh['speed']


def seen(b, t, x, y, r=0):
    """From a place in the footage to a place on the screen (the shot may be zoomed)."""
    sh, _ = shot(b, t); z = sh.get('zoom', 1); fx, fy = sh.get('focus', [.5, .5]); w, h = W / z, H / z
    return (x - min(W - w, max(0, fx * W - w / 2))) * z, (y - min(H - h, max(0, fy * H - h / 2))) * z, r * z


def follow(b, t, name):
    k, q = TRACK[name], second(b, t)
    if q <= k[0][0]: p = k[0][1:]
    elif q >= k[-1][0]: p = k[-1][1:]
    else:
        i = next(i for i in range(1, len(k)) if q <= k[i][0]); u = (q - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); p = [K.lerp(k[i - 1][j], k[i][j], u) for j in (1, 2, 3)]
    return seen(b, t, *p)


def ring(s, x, y, r, u, color=K.YEL, a=1.):
    """A ring that closes round a thing (u 0..1)."""
    if u <= 0: return
    r = r * (1 + .5 * (1 - K.out(u, 3))); arc = skia.Path(); arc.addArc(K.rect(x - r, y - r, 2 * r, 2 * r), -90, 359.9 * K.out(u, 3))
    s.c.drawPath(arc, K.P((0, 0, 0), .35 * a, stroke=13)); s.c.drawPath(arc, K.P(color, a, stroke=7))


def tag(s, t, x, y, u, color=K.WHITE, ink=K.BG, size=44):
    """A word on a small plate."""
    if u <= 0: return
    w = K.width(t, size) + 44; a = K.ease(u); s.box(x, y - size * .95, w, size * 1.45, color, a, 12); K.text(s, t, x + 22, y + size * .16, size, ink, 'b', a)


def panel(s, x, y, w, h, u): s.box(x, y + 16 * (1 - K.out(u, 3)), w, h, K.BG, .88 * K.ease(u), 26)


def when(word, b, d=99., n=0):
    """Second inside the beat where a word is spoken."""
    k = [w[1] for w in b['words'] if w[0].lower().strip('.,!?:;') == word]
    return k[n] - b['t0'] if len(k) > n else d


# ---------- 1: the loop ----------
def loop(s, t, d, b):
    """A marble goes round a loop: its speed falls, meets the line, and is held there."""
    u = K.clamp(t / .35); x, y, w, h = W - 84 - 640, 600, 640, 400; panel(s, x, y, w, h, u)
    if u < 1: return
    R, cx, cy = 118, x + 172, y + 206; s.c.drawCircle(cx, cy, R + 14, K.P((222, 78, 124), 1, stroke=12))
    push = when('pushes', b, 3.); T = max(1.2, d - 1.2); k = K.clamp((t - .35) / T)
    # it slows down on the way up; from "pushes" on it is held at the line
    v = lambda q: max(.36, 1 - 1.15 * q) if q < .56 else .36
    ang = sum(v(k * i / 40) for i in range(40)) * k / 40 * 2 * math.pi * 1.95; held = t >= push
    a = math.pi / 2 - ang; mx, my = cx + math.cos(a) * (R - 14), cy + math.sin(a) * (R - 14)
    if held:
        q = .5 + .5 * math.sin((t - push) * 9); tx, ty = math.sin(a), -math.cos(a)
        for i in (1, 2, 3): s.c.drawCircle(mx - tx * (22 + 15 * i), my - ty * (22 + 15 * i), 8 - 1.7 * i, K.P(K.YEL, .45 + .5 * q))
    s.c.drawCircle(mx, my, 21, K.P(K.YEL if held else K.WHITE))
    # the gauge
    gx, gy, gh = x + 372, y + 62, 270; now = max(.36, 1 - (1 - .36) * K.clamp((t - .35) / max(.5, push - .35)))
    s.box(gx, gy, 54, gh, (52, 59, 68), 1, 12); s.box(gx, gy + gh * (1 - now * .92), 54, gh * now * .92, K.YEL if held else K.WHITE, 1, 12)
    ly = gy + gh * (1 - .36 * .92); s.box(gx - 16, ly - 3, 86, 6, RED)
    K.text(s, 'speed', gx + 78, gy + 36, 36, GREY, 'b'); K.text(s, 'needed to', gx + 78, ly - 4, 34, K.WHITE, 'b'); K.text(s, 'stay on', gx + 78, ly + 34, 34, K.WHITE, 'b')


# ---------- 2: the cracks ----------
SCREENS = [(735 + 125.6 * i, 493) for i in range(8)]


def cracks(s, t, d, b):
    t0 = when('cracked', b, 1.) - .15
    for i, (x, y) in enumerate(SCREENS):
        n = t - t0 - i * .17
        if n <= 0: continue
        X, Y, _ = seen(b, t, x, y); g = 26 * (1 - K.out(n / .22, 3)); w, h = 166 + g, 110 + g
        s.c.drawPath(skia.Path.RRect(K.rect(X - w / 2, Y - h / 2, w, h), 14, 14), K.P(K.YEL, K.ease(n / .12), stroke=7))


def pixels(s, t, d, b):
    """The crack, very large: three pixels on a small screen."""
    q = 74; w, h = 6 * q, 3 * q; x, y = 250, 170; u = K.clamp(t / .3); a = K.ease(u)
    s.box(x - 34, y - 34, w + 68, h + 68, (58, 58, 63), a, 18); s.box(x, y, w, h, (17, 19, 26), a)
    t0 = when('three', b, .6)
    for i, (cx, cy) in enumerate([(1, 0), (2, 1), (2, 2)]):
        n = K.spring((t - t0 - i * .24) * FPS, .5, .62) if t > t0 + i * .24 else 0
        if n > 0: g = q * .5 * (1 - min(1.08, n)); s.box(x + cx * q + g, y + cy * q + g, q - 2 * g, q - 2 * g, K.YEL)


def quote(s, t, d, b):
    u = K.clamp(t / .3); x, y, w, h = 330, 120, 1260, 250; panel(s, x, y, w, h, u)
    if u < 1: return
    K.text(s, 'Old ThinkPad', x + 56, y + 96, 58, K.YEL, 'x'); t0 = when('the', b, 1.4, 1); line = 'The screen is broken, so technically it\'s a server.'; n = int(K.clamp((t - t0) / 3.) * len(line))
    if n > 0: K.text(s, line[:n], x + 56, y + 180, 45, K.WHITE, 'm', log=n == len(line))


# ---------- 3: the wing ----------
OPEN = 14.83


def wing(s, t, d, b):
    x, y, r = follow(b, t, 'wing'); first = second(b, 0) < 14.5; ring(s, x, y, r, K.clamp((t - .15) / .4) if first else 1)
    if second(b, t) < OPEN: tag(s, 'shut', x + r + 24, y, K.clamp((t - .5) / .2) if first else 1)
    else: tag(s, 'open', x + r + 24, y, 1, K.YEL)


def ahead(s, t, d, b):
    """The car in front, and how close it has to be."""
    x, y, r = follow(b, t, 'ahead'); ring(s, x, y, r, K.clamp((t - when('somebody', b, 1.)) / .4)); tag(s, 'under 1 second ahead', x - r - 20 - K.width('under 1 second ahead', 44) - 44, y, K.clamp((t - when('less', b, 2.)) / .25), K.YEL)


# ---------- 4: the queue ----------
STOOD = 10.5


def patience(s, t, d, b):
    x, y, r = follow(b, t, 'waits'); ring(s, x, y, r, K.clamp((t - .2) / .4)); q = max(0, second(b, t) - STOOD); u = K.clamp((t - .7) / .3)
    if u <= 0: return
    px, py, pw = 96, 800, 900; panel(s, px, py, pw, 190, u)
    if u < 1: return
    K.text(s, f'{int(q)} s', px + 44, py + 112, 74, K.YEL, 'x', log=False); bx, bw = px + 220, 460; s.box(bx, py + 74, bw, 30, (52, 59, 68), 1, 15); s.box(bx, py + 74, max(30, bw * min(1, q / 20)), 30, K.YEL, 1, 15)
    K.text(s, 'waiting at red', bx, py + 150, 36, GREY, 'b'); k = K.ease((t - when('twenty', b, 4.)) / .3)
    if k > 0: s.box(bx + bw - 4, py + 56, 8, 66, RED, k); K.text(s, '20 s', bx + bw + 28, py + 88, 48, K.WHITE, 'x', k); K.text(s, 'it goes', bx + bw + 28, py + 134, 40, K.WHITE, 'b', k)


# ---------- 5: the arms ----------
def arms(s, t, d, b):
    x, y, r = follow(b, t, 'riders'); early = second(b, 0) < 7; ring(s, x, y, r, K.clamp((t - .1) / .4) if early else 1)
    if early: tag(s, 'arms up', x - r - 250, y, K.clamp((t - when('arms', b, .8)) / .2), K.YEL)
    elif second(b, t) > 8.05: tag(s, 'arms down', x - r - 310, y, K.clamp((t - when('arms', b, 2.4)) / .2))


def person(s, x, y, up, color):
    """A rider from the front; up 0..1 lifts the arms."""
    p = K.P(color, 1, stroke=13); p.setStrokeCap(skia.Paint.kRound_Cap); s.c.drawCircle(x, y - 62, 25, K.P(color)); s.box(x - 25, y - 30, 50, 76, color, 1, 18)
    for k in (-1, 1):
        a = K.lerp(1.15, -1.2, up); s.c.drawLine(x + k * 22, y - 20, x + k * (22 + 54 * math.cos(a)), y - 20 + 54 * math.sin(a), p)


def speed(s, t, d, b):
    """Speed goes up and down; the rider follows."""
    u = K.clamp(t / .3); x, y, w, h = 96, 720, 900, 270; panel(s, x, y, w, h, u)
    if u < 1: return
    v = 8 + 52 * (.5 - .5 * math.cos(K.clamp((t - .3) / max(1, d - .6)) * 2 * math.pi)); on = v > 32
    person(s, x + 130, y + 150, K.ease((v - 30) / 4), K.YEL if on else K.WHITE); bx, bw = x + 280, 560
    s.box(bx, y + 118, bw, 34, (52, 59, 68), 1, 17); s.box(bx, y + 118, bw * v / 66, 34, K.YEL if on else K.WHITE, 1, 17); lx = bx + bw * 32 / 66; s.box(lx - 4, y + 98, 8, 74, RED)
    K.text(s, '32 km/h', lx - K.width('32 km/h', 44, 'x') / 2, y + 78, 44, K.WHITE, 'x'); K.text(s, 'speed', bx, y + 212, 36, GREY, 'b')


# ---------- the end ----------
def address(s, t, d, b):
    T = b['t0'] + t; at = L.at('playtoki.app'); u = K.out((T - at + .5) / .4, 3)
    if u > 0: K.address(s, H - 190 + 50 * (1 - u), max(0, (T - at + .1) / .07), K.ease((T - at - 1.2) / .15), w=700, h=116, size=64)


def thumb(s):
    """The loop, large, on the right; the accusation on the left."""
    z = 1.62; s.put(K.foot('marble-yard-s0', 20.5 * FPS), W * .755 - .47 * W * z, H * .5 - .6 * H * z, W * z); L.shade(s, 'left', 1150, .93)
    for i, (t, c) in enumerate((('THIS', K.WHITE), ('LOOP', K.WHITE), ('CHEATS', K.YEL))): K.text(s, t, 84, 350 + i * 236, 236, c, 'x')


L.main(thumb=thumb, draw=dict(loop=loop, cracks=cracks, pixels=pixels, quote=quote, wing=wing, second=ahead, patience=patience, arms=arms, speed=speed, address=address))
