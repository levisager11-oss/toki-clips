# "Twenty games": a counter that fills, and in the end all twenty at once.
import sys; sys.path.insert(0, '../../film')
import math, cv2, numpy as np, skia
import long as L, kit as K

W, H, FPS = K.W, K.H, K.FPS
ORDER = [b['game'] for b in L.BEATS if b.get('data') and b['data'].get('n')]
START = {b['data']['n']: b['t0'] for b in L.BEATS if b.get('data') and b['data'].get('n')}
NAME = {b['data']['n']: b['data']['name'] for b in L.BEATS if b.get('data') and b['data'].get('n')}
TILE = {b['data']['n']: (b['shots'][-1]['clip'], b['data'].get('tile', b['shots'][-1]['at'])) for b in L.BEATS if b.get('data') and b['data'].get('n')}
GROUPS = [5, 4, 5, 4, 2]
END = L.BEATS[-2]['t0'] if L.BEATS else 0                      # "That's twenty."
PICK = L.at('So...') if L.BEATS else 0


def boxes(y=H - 58, q=26, gap=8, group=22):
    x, out = 96, []
    for g in GROUPS:
        for _ in range(g): out.append((x, y)); x += q + gap
        x += group
    return out


BOX = boxes()


def counter(s, t):
    """Twenty little squares: one lights up with every game."""
    first = L.BEATS[2]['t0']
    if t < first or t > END + .5: return
    a = 1 - K.ease((t - END) / .4); now = sum(1 for n in START if START[n] <= t + .02)
    for i, (x, y) in enumerate(BOX):
        k = K.spring((t - first - i * .045) * FPS, .6, .6) if t < first + 2 else 1
        if k <= 0: continue
        on = i < now; hot = K.hit(t * FPS, START[i + 1] * FPS, 5) if on and t >= START[i + 1] else 0
        g = 13 * (1 - min(1.1, k)) - 5 * hot
        s.box(x + g, y + g, 26 - 2 * g, 26 - 2 * g, K.YEL if on else K.WHITE, a * (1 if on else .28), 3)


def name(s, t, d, b):
    """07 Pushback, bottom left."""
    c = L.CHAPTERS[b['chapter']]; t0 = t - (L.CARD * .86 if c['title'] and abs(c['t0'] - b['t0']) < .01 else 0)
    if t0 < 0: return
    u = K.out(t0 / .35, 3); a = K.ease(t0 / .2); n = b['data']['n']
    L.shade(s, size=400, a=.88 * (a if t0 < .2 and n in (1, 6, 10, 15, 19) else 1))
    num = f'{n:02d}'; K.text(s, num, 96, H - 104, 74, K.YEL, 'px', a, log=False); x = 96 + K.width(num, 74, 'px') + 30
    K.text(s, b['data']['name'], x + 26 * (1 - u), H - 104, 88, K.WHITE, 'x', a, 6 * (1 - u) if u < .97 else 0)


def opening(s, t, d, b):
    k = t - (L.at('twenty') - b['t0'])
    if k < 0: return
    u = K.spring(k * FPS, .5, .58); s.box(0, 0, W, H, K.BG, .42 * K.ease(k / .15))
    size = 620 * (.72 + .28 * u); w = K.width('20', size, 'x'); K.text(s, '20', W / 2 - w / 2, H / 2 + size * .36, size, K.YEL, 'x', min(1, k * 12), log=False); K.note('20', W / 2 - w / 2, H / 2 - size * .4, w, size * .8)


_t = {}
def tile(n, t):
    """Three seconds of a game, small, back and forth."""
    if n not in _t:
        clip, at = TILE[n]; c = K._Clip(clip); _t[n] = [cv2.resize(c((at + i / 12) * FPS), (352, 198), interpolation=cv2.INTER_AREA) for i in range(30)]
    i = int(t * 12 + n * 7) % 58; return _t[n][i if i < 30 else 58 - i]


def place(i):
    q, g = 352, 14; x0 = (W - 5 * q - 4 * g) / 2; return x0 + (i % 5) * (q + g), 36 + (i // 5) * (198 + g), q, 198


def all_of_them(s, t, d, b):
    """The last game shrinks to its place, the other nineteen come round it; then the address; then the choice."""
    T = b['t0'] + t; k = T - END; live = s.done().copy(); s.box(0, 0, W, H, K.BG)
    for i in range(20):
        n = i + 1; x, y, w, h = place(i)
        if n == 20:
            u = K.ease(k / .5); X, Y, WW = K.lerp(0, x, u), K.lerp(0, y, u), K.lerp(W, w, u); s.put(tile(20, T) if u > .98 else live, X, Y, WW, WW * 9 / 16, radius=10 * u); p = u
        else:
            p = K.spring((k - .18 - .035 * math.hypot(4 - i % 5, (3 - i // 5) * 1.3)) * FPS, .55, .66)
            if p <= 0: continue
            g = (1 - min(1.04, p)) * 60; s.put(tile(n, T), x + g, y + g * .56, w - 2 * g, radius=10, alpha=min(1, p * 1.5))
        a = K.ease((k - .7) / .3)
        if a > 0:
            s.c.save(); s.c.clipPath(skia.Path.RRect(K.rect(x, y, w, h), 10, 10), True); sh = skia.GradientShader.MakeLinear([skia.Point(0, y + h - 78), skia.Point(0, y + h)], [skia.Color4f(0, 0, 0, 0).toColor(), skia.Color4f(0, 0, 0, .82 * a).toColor()])
            s.c.drawRect(K.rect(x, y + h - 78, w, 78), skia.Paint(Shader=sh)); s.c.restore(); K.text(s, NAME[n], x + 16, y + h - 16, 27, K.WHITE, 'b', a, log=False)
    # The address, typed as it is said.
    at = L.at('playtoki')
    if T > at - .5:
        u = K.out((T - at + .5) / .4, 3); y = H - 158 + 40 * (1 - u); typed = max(0, (T - at + .1) / .07); K.address(s, y, typed, K.ease((T - at - 1.35) / .15), w=640, h=104, size=58)
        if T > at + 2.2: pass
    # "Which one did you pick?": the light cannot decide, then it can.
    m = T - PICK
    if m > 0:
        steps = [0, .16, .32, .5, .7, .93, 1.2, 1.55]; j = max(i for i, v in enumerate(steps) if v <= m); path = [6, 12, 3, 17, 9, 0, 13, 7]; x, y, w, h = place(path[j])
        s.c.drawPath(skia.Path.RRect(K.rect(x - 5, y - 5, w + 10, h + 10), 14, 14), K.P(K.YEL, 1, stroke=8))


def over(s, f): counter(s, f / FPS)


def thumb(s):
    """A leaning wall of the games, and the number."""
    s.box(0, 0, W, H, K.BG); q, g = 560, 16; s.c.save(); s.c.translate(W / 2, H / 2); s.c.rotate(-7); s.c.translate(-W / 2, -H / 2)
    for i, n in enumerate([13, 8, 20, 16, 5, 2, 10, 19, 14, 1, 11, 3, 12, 15, 17, 18]):
        x = (i % 4) * (q + g) - 190; y = (i // 4) * (q * 9 / 16 + g) - 130; clip, at = TILE[n]; s.put(K.foot(clip, at * FPS), x, y, q, radius=12)
    s.c.restore(); s.flush(); s.px[..., :3] = cv2.convertScaleAbs(s.px[..., :3], alpha=.5); L.shade(s, 'left', 1500, .75)
    K.text(s, 'I MADE', 110, 400, 250, K.WHITE, 'x'); w = K.width('20', 520, 'x'); K.text(s, '20', 96, 880, 520, K.YEL, 'x'); K.text(s, 'GAMES', 96 + w + 50, 880, 270, K.WHITE, 'x')


L.main(draw=dict(name=name, opening=opening, all=all_of_them), over=over, thumb=thumb, label=False)
