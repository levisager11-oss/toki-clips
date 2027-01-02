# "How long is one minute inside a video game?": a stopwatch next to the game's own time, a flight counted in weeks, a red
# light counted in hours, a sun that sets once in five months, two clocks side by side, and a scale that has to zoom out.
# The footage is filmed at the games' normal speed (games/patch.py in the run folder: their recording modes hold the sun
# still or hurry the weeks), and every number drawn here comes from what the games logged while they were filmed.
import sys; sys.path.insert(0, '../../film')
import math, json, datetime, skia
import long as L, kit as K

W, H, FPS = K.W, K.H, K.FPS
RED, GREY, SLATE, NIGHT = (240, 84, 72), (150, 158, 170), (52, 59, 68), (96, 128, 220)


def log(name):
    try: return json.load(open(name))['stats']['log']
    except Exception: return []


FLIGHT = log('raw-contrail-s1-7-wide.json')          # second, week, x, y, part of the way
CAR = [(10, 1090, 362), (10.9, 1078, 377), (20.5, 1075, 383), (21, 1052, 405)]        # the black car at the crossing: second, x, y


def shot(b, t):
    f = round((b['t0'] + t) * FPS); return next((x for x in reversed(b['shots']) if x['f0'] <= f), b['shots'][0]), f


def second(b, t):
    """The second of the footage that is on screen."""
    sh, f = shot(b, t); return sh['at'] + (f - sh['f0']) / FPS * sh['speed']


def when(word, b, d=99., n=0):
    k = [w[1] for w in b['words'] if w[0].lower().strip('.,!?:;\'"') == word]; return k[n] - b['t0'] if len(k) > n else d


def between(rows, q, cols):
    """A value from rows (second first) at second q."""
    if q <= rows[0][0]: return [rows[0][c] for c in cols]
    for a, z in zip(rows, rows[1:]):
        if q <= z[0]: u = (q - a[0]) / max(1e-6, z[0] - a[0]); return [K.lerp(a[c], z[c], u) for c in cols]
    return [rows[-1][c] for c in cols]


def ring(s, x, y, r, u, color=K.YEL):
    if u <= 0: return
    r = r * (1 + .5 * (1 - K.out(u, 3))); arc = skia.Path(); arc.addArc(K.rect(x - r, y - r, 2 * r, 2 * r), -90, 359.9 * K.out(u, 3))
    s.c.drawPath(arc, K.P((0, 0, 0), .35, stroke=13)); s.c.drawPath(arc, K.P(color, 1, stroke=7))


def tag(s, t, x, y, u, color=K.WHITE, size=44, like=None):
    """Words on a small plate; `like` keeps the plate's width steady while a number runs."""
    if u <= 0: return
    w = K.width(like or t, size) + 44; x = min(W - 70 - w, max(70, x)); a = K.ease(u); s.box(x, y - size * .95, w, size * 1.45, color, a, 12); K.text(s, t, x + 22, y + size * .16, size, K.BG, 'b', a, log=False)


def panel(s, x, y, w, h, u): s.box(x, y + 16 * (1 - K.out(u, 3)), w, h, K.BG, .88 * K.ease(u), 26)


def dial(s, x, y, r, turn, color=K.YEL, fill=None, hand=True):
    """A clock face; turn 1 = once round. fill: how much of the round is coloured."""
    s.c.drawCircle(x, y, r, K.P(SLATE)); box = K.rect(x - r, y - r, 2 * r, 2 * r)
    if fill:
        p = skia.Path(); p.moveTo(x, y); p.arcTo(box, -90, min(359.9, 360 * fill), False); p.close(); s.c.drawPath(p, K.P(color, .38))
    for i in range(12):
        a = i * math.pi / 6; k = .8 if i % 3 else .7; s.c.drawLine(x + math.sin(a) * r * k, y - math.cos(a) * r * k, x + math.sin(a) * r * .9, y - math.cos(a) * r * .9, K.P(K.WHITE, .8, stroke=max(2.5, r * .04)))
    if hand:
        a = turn * 2 * math.pi; p = K.P(color, 1, stroke=max(5, r * .085)); p.setStrokeCap(skia.Paint.kRound_Cap); s.c.drawLine(x, y, x + math.sin(a) * r * .66, y - math.cos(a) * r * .66, p); s.c.drawCircle(x, y, r * .1, K.P(color))


# ---------- the stopwatch and the game's own time ----------
def own(game, q):
    if game == 'apex': return f'0:{int(q):02d}' if q < 60 else '1:00'
    if game == 'blocktown': m = int((6 + q * .4) * 6) * 10 % 1440; return f'{m // 60}:{m % 60:02d}'
    if game == 'coastr': d = datetime.date(2001, 9, 1) + datetime.timedelta(int(q / 2))
    else: d = datetime.date(1986, 1, 1) + datetime.timedelta(7 * int(q / 2))
    return f'{d.day} {d:%b}'


def watch(s, t, d, b):
    """Real time on the dial, the game's time next to it."""
    q = min(60., second(b, t)); first = b['i'] == 0 or L.BEATS[b['i'] - 1]['chapter'] != b['chapter']
    u = K.clamp((t - L.CARD) / .35) if first else 1.; x, y, w, h = W - 84 - 560, 64, 560, 232; panel(s, x, y, w, h, u)
    if u < 1: return
    dial(s, x + 116, y + 116, 88, q / 60, K.YEL, q / 60)
    K.text(s, 'real time', x + 232, y + 54, 30, GREY, 'b', log=False); K.text(s, f'0:{int(q):02d}' if q < 60 else '1:00', x + 400, y + 54, 34, K.WHITE, 'b', log=False)
    K.text(s, 'in the game', x + 232, y + 104, 30, GREY, 'b', log=False); K.text(s, own(b['game'], q), x + 232, y + 186, 84, K.YEL, 'x', log=False)


# ---------- the flight ----------
LEAVES = 11.25


def flight(s, t, d, b):
    q = second(b, t); x, y = between(FLIGHT, q, (2, 3)); u = K.clamp((t - .1) / .4) if b['i'] == 0 else 1; ring(s, x, y, 46, u)
    n = max(0, int((q - LEAVES) / 2 + .02)); n = min(7, n)
    tag(s, 'day 1' if n == 0 else f'{n} week' + ('s' if n > 1 else ''), x - 90, y - 78, K.clamp((t - .5) / .25) if b['i'] == 0 else 1, K.YEL if n == 7 else K.WHITE, 52, '7 weeks')


# ---------- the red light ----------
STOPS, GOES = 10.9, 20.6          # it stands between these seconds of the footage


def red(s, t, d, b):
    q = second(b, t)
    if q > 20.9: return
    x, y = between(CAR, q, (1, 2)); sh, _ = shot(b, t); z = sh.get('zoom', 1); fx, fy = sh.get('focus', [.5, .5]); w, h = W / z, H / z
    x, y = (x - min(W - w, max(0, fx * W - w / 2))) * z, (y - min(H - h, max(0, fy * H - h / 2))) * z; first = L.BEATS[b['i'] - 1]['draw'] != ['red']; ring(s, x, y, 62, K.clamp((t - when('this', b, .5)) / .4) if first else 1)
    m = max(0, min(GOES, q) - STOPS) * 24; txt = f'{int(m // 60)} h {int(m % 60) // 10 * 10:02d}'
    tag(s, txt, x + 88, y - 26, K.clamp((t - when('waiting', b, 1.)) / .25) if first else 1, K.YEL if m > 220 else K.WHITE, 54, '4 h 00')


# ---------- the sun of the theme park ----------
def sun(s, t, d, b):
    """Five months go by on the calendar; the sun makes one round."""
    q = second(b, t); u = K.clamp((t - .3) / .35) if q < 6 and b['shots'][0]['at'] < .1 else 1.; x, y, w, h = 84, 700, 1180, 296; panel(s, x, y, w, h, u)
    if u < 1: return
    m = min(5., q / 6); names = ['Sep', 'Oct', 'Nov', 'Dec', 'Jan']
    for i, n in enumerate(names):
        bx = x + 44 + i * 122; k = K.clamp(m - i); s.box(bx, y + 84, 108, 108, SLATE, 1, 14)
        if k > 0: s.c.save(); s.c.clipPath(skia.Path.RRect(K.rect(bx, y + 84, 108, 108), 14, 14), True); s.box(bx, y + 84 + 108 * (1 - k), 108, 108 * k, K.YEL); s.c.restore()
        K.text(s, n, bx + 54 - K.width(n, 40) / 2, y + 152, 40, K.BG if k > .45 else K.WHITE, 'b')
    K.text(s, 'the calendar', x + 44, y + 248, 34, GREY, 'b'); K.text(s, 'the sun', x + 740, y + 248, 34, GREY, 'b')
    # up at 0, under the horizon at two thirds of the round, as darkness() in the game has it
    p = (q * 10 % 300) / 300 if q < 30 else 0.999; cx, cy, R = x + 920, y + 176, 122; s.c.save(); s.c.clipRect(K.rect(x + 720, y + 20, 420, 156))
    arc = skia.Path(); arc.addArc(K.rect(cx - 170, cy - R, 340, 2 * R), 180, 180); s.c.drawPath(arc, K.P(SLATE, 1, stroke=5)); a = math.pi * (1 - p / .67)
    if p < .76: s.c.drawCircle(cx + 170 * math.cos(a), cy - R * math.sin(a), 30, K.P(K.YEL))
    s.c.restore(); s.box(x + 740, cy, 360, 5, K.WHITE)
    if p > .955: s.c.save(); s.c.clipRect(K.rect(x + 720, y + 20, 420, 156)); s.c.drawCircle(cx - 168, cy + 30 - 62 * K.ease((p - .955) / .045), 30, K.P(K.YEL)); s.c.restore()
    elif p >= .7: K.text(s, 'down', cx - K.width('down', 54, 'x') / 2, cy - 30, 54, NIGHT, 'x', K.clamp((p - .7) / .03))


# ---------- why two clocks ----------
def keepup(s, t, d, b):
    t0 = when('eighty-eight', b, 3.); u = K.clamp((t - t0 + 1.6) / .35); x, y, w, h = 84, 740, 1010, 250; panel(s, x, y, w, h, u)
    if u < 1: return
    k = K.ease((t - t0) / 1.6); v = 61 * (88100 / 61) ** k
    K.text(s, 'a car that keeps up with the sun', x + 48, y + 68, 36, GREY, 'b'); K.text(s, f'{int(v) if v < 1000 else int(v / 100) * 100:,} km/h', x + 48, y + 186, 118, K.YEL if k >= 1 else K.WHITE, 'x', log=False)


def clocks(s, t, d, b):
    T = b['t0'] + t; t0, t1 = L.at('calendar', 1), L.at('slow'); start = next(q for q in L.BEATS if 'clocks' in q['draw'])['t0']
    x, y, w, h = 84, 640, 1080, 360; panel(s, x, y, w, h, K.clamp((T - start - .2) / .35))
    for cx, at, turn, name, col in ((x + 250, t0 - .5, (T - start) * 1.1, 'the calendar', K.YEL), (x + 780, t1 - .4, (T - start) / 60 * 2, 'everything that moves', K.WHITE)):
        k = K.clamp((T - at) / .3)
        if k <= 0: continue
        s.c.save(); s.c.translate(cx, y + 142); g = K.spring((T - at) * FPS, .42, .75); s.c.scale(g, g); dial(s, 0, 0, 104, turn, col)
        if col == K.YEL:            # a hand too fast to see: its trail
            for i in range(1, 9): a = (turn - i * .022) * 2 * math.pi; s.c.drawLine(0, 0, math.sin(a) * 68, -math.cos(a) * 68, K.P(col, .5 - i * .055, stroke=9))
        s.c.restore(); K.text(s, name, cx - K.width(name, 42) / 2, y + 314, 42, K.WHITE, 'b', k)


# ---------- the answer: one scale for all four ----------
ROWS = [('The race', '1 minute', 1.), ('The city', '1 day', 1440.), ('The theme park', '1 month', 43200.), ('The airline', '7 months', 302400.)]


def scale(s, t, d, b):
    """Every bar is true to the same scale: each new one makes those above it shrink."""
    T = b['t0'] + t; start = next(q for q in L.BEATS if 'scale' in q['draw'])['t0']; s.box(0, 0, W, H, K.BG, .84 * K.ease((T - start) / .4)); last = L.BEATS[next(q['i'] for q in L.BEATS if 'scale' in q['draw']) + 1]
    w0 = last['t0']; ts = [w0 + when(k, last, e) for k, e in (('minute', .3), ('day', 1.2), ('month', 2.), ('seven', 3.))]; full = 0.
    for (a, n, m), q in zip(ROWS, ts): full = m if full == 0 else math.exp(K.lerp(math.log(full), math.log(m), K.ease((T - q + .25) / .55)))
    for i, ((a, n, m), q) in enumerate(zip(ROWS, ts)):
        k = K.clamp((T - q + .2) / .3); y = 250 + i * 180
        if k <= 0: continue
        bw = max(4, 900 * min(1, m / full)); K.text(s, a, 130, y + 20, 54, K.WHITE, 'b', k); s.box(600, y - 40, bw * (K.out(k, 3) if i == 0 else 1), 84, K.YEL, k, min(16, bw / 2)); K.text(s, n, 600 + bw + 28, y + 20, 54, K.WHITE, 'x', k)


def address(s, t, d, b):
    T = b['t0'] + t; at = L.at('playtoki.app'); u = K.out((T - at + .5) / .4, 3)
    if u > 0: K.address(s, H - 190 + 50 * (1 - u), max(0, (T - at + .1) / .07), K.ease((T - at - 1.2) / .15), w=700, h=116, size=64)


def thumb(s):
    """A stopwatch at one minute, and what the game made of it."""
    z = 2.3; s.put(K.foot('contrail-s1', 18.2 * FPS), -300 * z, -270 * z, W * z); L.shade(s, 'left', 1500, .8)
    K.text(s, '1 MINUTE', 84, 300, 232, K.WHITE, 'x'); K.text(s, '= 7 MONTHS', 84, 560, 232, K.YEL, 'x'); s.c.drawCircle(1600, 800, 222, K.P(K.YEL)); s.c.drawCircle(1600, 800, 196, K.P(K.WHITE))
    for i in range(12): a = i * math.pi / 6; s.c.drawLine(1600 + math.sin(a) * 150, 800 - math.cos(a) * 150, 1600 + math.sin(a) * 176, 800 - math.cos(a) * 176, K.P(K.BG, 1, stroke=10))
    s.c.drawLine(1600, 800, 1600, 672, K.P(RED, 1, stroke=18)); s.c.drawCircle(1600, 800, 20, K.P(RED))


if __name__ == '__main__':
    L.main(thumb=thumb, draw=dict(watch=watch, flight=flight, red=red, sun=sun, keepup=keepup, clocks=clocks, scale=scale, address=address))
