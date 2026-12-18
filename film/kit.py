"""The film kit for showpieces (SHOWPIECE.md): parts, not a template.

A showpiece is a runs/<date>/film.py written for that one video. It imports this file, defines
frame(f) and ends with K.main(frame, beats=...). Everything here is a tool a film may or may not
use; a film draws whatever else its idea needs with skia, cv2 and numpy.

    import sys; sys.path.insert(0, '../../film')       # film.py runs inside its run folder
    import kit as K
    def frame(f):                                      # f = frame number at 60 fps
        s = K.Stage(K.foot('coastr-s1', f + 40))       # or K.Stage(K.BG)
        K.say(s, 'You built this.', f, at=K.B(2), y=330)
        return s.done()
    K.main(frame, beats=36)

    python3 film.py stills 0,40,90 out.jpg             # look at frames (rows of 6)
    python3 film.py render out.mp4 [first last]        # what src/showpiece.mjs calls
"""
import sys, os, json, math, re, subprocess
import numpy as np, cv2, skia

cv2.setNumThreads(1)
W, H, FPS = (int(v) for v in re.split('[x@]', os.environ.get('KIT_FRAME', '1080x1920@60')))     # long.py sets 1920x1080@30
HERE = os.path.dirname(os.path.abspath(__file__))
RUN = os.getcwd()
BG, YEL, WHITE, INK = (16, 19, 23), (255, 210, 63), (255, 255, 255), (16, 19, 23)
SAFE = dict(top=180, bottom=1500, right=920, right_from=760)       # the Shorts / Reels interface


def _json(name, default):
    try:
        with open(os.path.join(RUN, name)) as fh: return json.load(fh)
    except Exception: return default


PLAN = _json('plan.json', {})
GRID = _json('grid.json', {'bpm': 128, 'offset': 0.0})             # made from the music by sound.py


def B(beat):
    """Beat -> frame. Put cuts, hits and arrivals on beats."""
    return round((GRID['offset'] + beat * 60 / GRID['bpm']) * FPS)


# ---------- easing: every one takes 0..1 (or frames, for spring) ----------
def clamp(x): return min(1., max(0., x))
def lerp(a, b, t): return a + (b - a) * t
def ease(x): x = clamp(x); return x * x * (3 - 2 * x)
def out(x, p=4): return 1 - (1 - clamp(x)) ** p
def inn(x, p=3): return clamp(x) ** p
def span(f, a, b): return clamp((f - a) / max(1, b - a))            # progress of frame f between two frames
def hit(f, at, fade=5.): return math.exp(-(f - at) / fade) if f >= at else 0.   # 1 on the beat, then decays
def spring(n, w=.42, z=.62):
    """n frames after the start: 0 -> 1 with a small overshoot."""
    if n <= 0: return 0.
    wd = w * math.sqrt(1 - z * z); return 1 - math.exp(-z * w * n) * (math.cos(wd * n) + z * w / wd * math.sin(wd * n))
def mix(a, b, t): return tuple(int(lerp(a[i], b[i], clamp(t))) for i in range(3))
def rnd(*k):
    """Stable random 0..1 from any numbers (never use random(): two workers render the film)."""
    x = math.sin(sum(v * c for v, c in zip(k, (127.1, 311.7, 74.7, 19.19)))) * 43758.5453; return x - math.floor(x)


# ---------- footage ----------
CLIPS = {f"{c['game']}-s{c['scene']}": c for c in PLAN.get('clips', []) if c.get('ok', True)}
TITLE = {g['slug']: g['title'] for g in PLAN.get('games', [])}
LEAD = PLAN.get('games', [{}])[0].get('slug')
_open = {}


class _Clip:
    def __init__(s, name):
        s.cap = cv2.VideoCapture(os.path.join(RUN, CLIPS[name]['src'])); s.pos = -1; s.img = None
        s.rate = s.cap.get(cv2.CAP_PROP_FPS) / FPS; s.n = int(s.cap.get(cv2.CAP_PROP_FRAME_COUNT))
    def __call__(s, f):
        i = int(min(s.n - 1, max(0, round(f * s.rate))))
        if i == s.pos: return s.img
        if i < s.pos or i > s.pos + 60: s.cap.set(cv2.CAP_PROP_POS_FRAMES, i); s.pos = i - 1
        while s.pos < i: ok, im = s.cap.read(); s.pos += 1
        im = cv2.cvtColor(im, cv2.COLOR_BGR2RGB)
        if im.shape[:2] != (H, W): im = cv2.resize(im, (W, H), interpolation=cv2.INTER_CUBIC)
        s.img = im; return im


def foot(name, f):
    """Frame f (at 60 fps, from the start of the clip) of 'slug-sN' as a 1080x1920 RGB array. Copy before you change it."""
    if name not in _open: _open[name] = _Clip(name)
    return _open[name](f)


def length(name): foot(name, 0); return int(_open[name].n / _open[name].rate)


_small = {}
def small(name, f, size=96, crop=(90, 560, 900)):
    """A square piece of a clip, shrunk once and kept: for walls, grids and icons with many games at once."""
    k = (name, size, crop)
    if k not in _small:
        c = _Clip(name); x, y, s = crop
        n = min(int(c.n / c.rate), 240)
        _small[k] = np.array([cv2.resize(c(i)[y:y + s, x:x + s], (size, size), interpolation=cv2.INTER_AREA) for i in range(0, n, 2)])
    a = _small[k]; return a[(int(f) // 2) % len(a)]


# ---------- pictures (RGB arrays in, RGB arrays out) ----------
def coarse(a, cell):
    """The picture in square pixels of `cell`. Cut between two games on the coarsest frame."""
    if cell < 2: return a
    h, w = a.shape[:2]; s = cv2.resize(a, (max(1, round(w / cell)), max(1, round(h / cell))), interpolation=cv2.INTER_AREA)
    return cv2.resize(s, (w, h), interpolation=cv2.INTER_NEAREST)


def tiles(a, b, t, org=(W // 2, H // 2), cell=60, edge=YEL, order=None):
    """b replaces a tile by tile, outward from org (or by order(i, j) -> 0..1), with a hot edge."""
    g = a.copy(); far = max(math.hypot(x - org[0], y - org[1]) for x in (0, W) for y in (0, H))
    for j in range(H // cell):
        for i in range(W // cell):
            d = order(i, j) if order else math.hypot((i + .5) * cell - org[0], (j + .5) * cell - org[1]) / far + .05 * rnd(i, j)
            k = (clamp(t) * 1.25 - d) / .16
            if k <= 0: continue
            s = np.s_[j * cell:(j + 1) * cell, i * cell:(i + 1) * cell]
            if k >= 1: g[s] = b[s]
            elif k < .6 and edge is not None:
                m = int(cell * .5 * (1 - out(k * 1.4, 2))); g[j * cell + m:(j + 1) * cell - m, i * cell + m:(i + 1) * cell - m] = edge
            else: g[s] = cv2.addWeighted(b[s], clamp((k - .6) / .4), g[s], 1 - clamp((k - .6) / .4), 0) if edge is None else cv2.addWeighted(b[s], (k - .6) / .4, np.full_like(b[s], edge), 1 - (k - .6) / .4, 0)
    return g


def slide(a, b, t, cuts=(0, H), lag=.35, axis='x', direction=1):
    """b pushes a out in strips (cuts = strip borders in px) that start one after another, blurred by their speed."""
    if t <= 0: return a
    if t >= 1: return b
    if axis == 'y': return np.ascontiguousarray(slide(a.transpose(1, 0, 2), b.transpose(1, 0, 2), t, cuts, lag, 'x', direction).transpose(1, 0, 2))
    a, b = np.ascontiguousarray(a), np.ascontiguousarray(b); g = np.empty_like(a); w = a.shape[1]; n = len(cuts) - 1
    for k in range(n):
        u = clamp((t - lag * k / max(1, n)) / (1 - lag)); d = int(w * ease(u)); v = int(6 * u * (1 - u) * w / 15) | 1
        y0, y1 = cuts[k], cuts[k + 1]; strip = np.empty((y1 - y0, w, 3), np.uint8)
        if direction > 0: strip[:, d:] = a[y0:y1, :w - d]; strip[:, :d] = b[y0:y1, w - d:]
        else: strip[:, :w - d] = a[y0:y1, d:]; strip[:, w - d:] = b[y0:y1, :d]
        g[y0:y1] = cv2.blur(strip, (v, 1)) if v > 3 else strip
    return g


def zoom(a, k, centre=(W // 2, H // 2), angle=0.):
    """Push into (k > 1) the picture around a point that stays where it is. k >= 1 keeps the frame full."""
    m = cv2.getRotationMatrix2D(centre, angle, k); return cv2.warpAffine(a, m, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def dim(a, k): return cv2.convertScaleAbs(a, alpha=k)
def blur(a, r): return cv2.resize(cv2.GaussianBlur(cv2.resize(a, (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), max(.1, r / 4)), (W, H), interpolation=cv2.INTER_LINEAR)


# ---------- the stage: one frame as a numpy array and a skia canvas over the same memory ----------
def P(c, a=1., blur=0, stroke=0):
    p = skia.Paint(Color4f=skia.Color4f(c[0] / 255, c[1] / 255, c[2] / 255, clamp(a)), AntiAlias=True)
    if blur: p.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, blur))
    if stroke: p.setStyle(skia.Paint.kStroke_Style); p.setStrokeWidth(stroke)
    return p


def rect(x, y, w, h): return skia.Rect.MakeXYWH(x, y, w, h)


def image(a):
    a = np.ascontiguousarray(a)
    if a.shape[2] == 3: a = cv2.cvtColor(a, cv2.COLOR_RGB2RGBA)
    return skia.Image.fromarray(a, colorType=skia.kRGBA_8888_ColorType, copy=True)


_texts, _now = {}, [0]


class Stage:
    """s.px = the picture (H, W, 4), s.c = skia canvas. Pass a picture or a colour."""
    def __init__(s, base=BG):
        s.px = np.empty((H, W, 4), np.uint8); s.px[..., 3] = 255; s.px[..., :3] = base
        s.surf = skia.Surface.MakeRasterDirect(skia.ImageInfo.Make(W, H, skia.kRGBA_8888_ColorType, skia.kPremul_AlphaType), s.px, W * 4)
        s.c = s.surf.getCanvas()
    def put(s, a, x=0, y=0, w=None, h=None, alpha=1., path=None, radius=0, angle=0.):
        """Draw a picture: scaled to w x h, turned by angle (degrees), cut to a path or rounded corners."""
        im = image(a); w = w or im.width(); h = h or im.height() * w / im.width(); r = rect(x, y, w, h)
        s.c.save()
        if angle: s.c.rotate(angle, x + w / 2, y + h / 2)
        if path is not None: s.c.clipPath(path, True)
        if radius: s.c.clipPath(skia.Path.RRect(r, radius, radius), True)
        s.c.drawImageRect(im, r, skia.SamplingOptions(skia.CubicResampler.Mitchell()), skia.Paint(Alphaf=clamp(alpha), AntiAlias=True)); s.c.restore()
    def box(s, x, y, w, h, color=BG, a=1., radius=0): s.c.drawPath(skia.Path.RRect(rect(x, y, w, h), radius, radius), P(color, a))
    def flush(s): s.surf.flushAndSubmit()
    def done(s): s.flush(); return s.px[..., :3]


# ---------- type: Toki's own faces ----------
_face = {k: skia.Typeface.MakeFromFile(os.path.join(HERE, 'fonts', v + '.ttf')) for k, v in dict(m='sg500', s='sg600', b='sg700', x='sg800', px='silk').items()}
def font(k='b', size=100):
    f = skia.Font(_face[k], size); f.setSubpixel(True); f.setEdging(skia.Font.Edging.kAntiAlias); f.setHinting(skia.FontHinting.kNone); return f
def width(t, size=100, k='b'): return font(k, size).measureText(t)
def glyphs(t, size=100, k='b', x=0, y=0):
    """The text as a path: play a game inside it (Stage.put(..., path=...)), cut it out, take it apart."""
    p = skia.Path(); f = font(k, size); ids = f.textToGlyphs(t)
    for g, q in zip(ids, f.getPos(ids, skia.Point(x, y))):
        one = f.getPath(g)
        if one: p.addPath(one, q.x(), q.y())
    return p


def note(t, x, y, w, h, a=1.):
    """Tell the checks that a readable line stands here (say() does it for you; call it for text drawn by hand)."""
    if a > .8: _texts.setdefault(t, []).append((_now[0], round(x), round(y), round(w), round(h)))


def text(s, t, x, y, size=100, color=WHITE, k='b', a=1., blur=0, log=True):
    s.c.drawString(t, x, y, font(k, size), P(color, a, blur))
    if log: note(t, x, y - size * .78, width(t, size, k), size, a)


def say(s, t, f, at=0, until=10 ** 6, y=338, size=None, color=WHITE, k='b', x=W // 2, hot=None, step=3, dx=14, most=920):
    """One centred line, word by word: each resolves a small shift and blur in ~9 frames on its final place.
    hot = (word index, strength 0..1) tints a word yellow. The size is chosen to fit `most` px unless given."""
    if f < at or f >= until: return 0
    size = size or min(132, int(100 * most / max(1, width(t, 100, k)))); ws = t.split(' ')
    sp = width(' ', size, k); w = [width(q, size, k) for q in ws]; total = sum(w) + sp * (len(ws) - 1); cx = x - total / 2
    for i, q in enumerate(ws):
        n = f - at - i * step
        if n >= 0:
            u = out((n + 1) / 9, 3); c = mix(color, YEL, hot[1]) if hot and hot[0] == i else color
            text(s, q, cx + dx * (1 - u), y, size, c, k, min(1, .35 + .65 * u), 5 * (1 - u) if u < .98 else 0, log=False)
        cx += w[i] + sp
    if f - at - (len(ws) - 1) * step > 4: note(t, x - total / 2, y - size * .78, total, size)
    return total


# ---------- Toki's things ----------
_svg = open(os.path.join(HERE, '..', 'remotion', 'assets', 'toki-logo.svg')).read()
BODY = {(int(a), int(b)) for a, b in re.findall(r'<rect x="(\d+)" y="(\d+)" width="1" height="1"/>', _svg)}   # the 16x16 gamepad
PAD = [(5, 7), (5, 6), (6, 7), (5, 8), (4, 7)]          # its holes: centre, up, right, down, left
KEYS = [(12, 6), (13, 7), (12, 8), (11, 7)]             # up, right, down, left


def mark(s, x, y, u, color=YEL, a=1.):
    """The gamepad, u px per pixel; its picture is 16u wide (columns 1-14 are used, rows 4-12)."""
    p = skia.Path()
    for i, j in BODY: p.addRect(rect(x + i * u, y + j * u, u + .02, u + .02))
    s.c.drawPath(p, P(color, a))


def browser(s, tabs, active=0, y=400, url=None, f=0, opened=None):
    """A generic browser: tab strip and address bar, 206 px high from y, full width. tabs = [(title, openness 0..1)]."""
    s.c.drawPath(skia.Path.RRect(rect(0, y, W, 160), 28, 28), P((30, 35, 41))); s.box(0, y + 102, W, 104, (52, 59, 68))
    w = min(330, (W - 108) / max(1, sum(k for _, k in tabs))); x = 12
    for i, (t, k) in enumerate(tabs):
        q = w * k
        if q > 3:
            on = i == active; heat = hit(f, opened[i]) if opened else 0
            s.box(x + 3, y + 16, q - 6, 86 if on else 76, mix((52, 59, 68), YEL, heat) if on else (40, 46, 54), 1, 18)
            s.c.save(); s.c.clipRect(rect(x + 3, y + 16, q - 18, 86)); ix = x + 18 if q > 100 else x + q / 2 - 22
            s.box(ix, y + 34, 44, 44, BG, 1, 9); mark(s, ix + 3, y + 37, 38 / 16)
            if q > 130: text(s, t, ix + 58, y + 67, 32, WHITE if on else (150, 160, 171), 's', log=False)
            s.c.restore()
        x += q
    s.box(24, y + 119, W - 48, 70, (22, 26, 31), 1, 35); u = 'playtoki.app'
    text(s, u, 60, y + 166, 36, WHITE, 's', log=False); text(s, url or '', 60 + width(u, 36, 's'), y + 166, 36, (150, 160, 171), 'm', log=False)


def wall(s, f, cam, games, born=None, size=96, skip=None, swap=0):
    """A grid of playing games seen by a camera (cx, cy, px per cell; the centre of the frame looks at cx, cy).
    born(i, j) -> frame a cell appears; skip(x, y, s) -> 0..1 shrinks cells (e.g. to keep room for a line)."""
    cx, cy, q = cam; ox, oy = W / 2 - cx * q, H / 2 - cy * q
    for i in range(math.floor(-ox / q), math.ceil((W - ox) / q)):
        for j in range(math.floor(-oy / q), math.ceil((H - oy) / q)):
            n = f - (born(i, j) if born else -99)
            if n < 0: continue
            x, y = ox + i * q, oy + j * q; k = min(1.05, spring(n + 1, .6, .6)) * (skip(x, y, q) if skip else 1)
            if k <= .02: continue
            g = q * (.028 + (1 - k) / 2); name = games[int(rnd(i, j, swap) * len(games)) % len(games)]
            s.put(small(name, f + int(rnd(i, j, 5) * 120), size), x + g, y + g, q - 2 * g)
            if n < 12: s.box(x + g, y + g, q - 2 * g, q - 2 * g, YEL, math.exp(-n / 3))


def address(s, y, typed=99, go=0., w=740, x=W // 2, h=120, size=72, press=1.):
    """The address bar: `typed` letters of playtoki.app, go 0..1 turns it yellow (enter). Every film ends on the address."""
    u = 'playtoki.app'; s.c.save(); s.c.translate(x, y + h / 2); s.c.scale(press, press); s.c.translate(-x, -y - h / 2)
    s.box(x - w / 2, y, w, h, mix((52, 59, 68), YEL, go), 1, h / 2); x0 = x - width(u, size) / 2; t = u[:int(typed)]
    text(s, t, x0, y + h / 2 + size * .34, size, mix(WHITE, INK, go), log=False); s.c.restore()
    if go < .5 and w > 300: s.box(x0 + width(t, size) + 5, y + h * .23, 5, h * .54, YEL)
    if t == u: note(u, x0, y, width(u, size), h)


def wordmark(s, y, size=210, x=W // 2, color=WHITE, letters=4):
    x0 = x - width('toki', size, 'px') / 2; text(s, 'toki'[:letters], x0, y, size, color, 'px', log=letters == 4)


# ---------- running a film ----------
def _render(frame, path, a, b):
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-g', '60',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', path], stdin=subprocess.PIPE)
    for f in range(a, b): _now[0] = f; ff.stdin.write(np.ascontiguousarray(frame(f)).tobytes())
    ff.stdin.close()
    if ff.wait(): sys.exit('ffmpeg failed')
    with open(path + '.texts.json', 'w') as fh: json.dump(_texts, fh)


def main(frame, beats):
    """beats = where the film ends. Frames must depend on f alone: two workers render it in halves."""
    end = B(beats); a = sys.argv[1:]
    if not a or a[0] == 'info': print(json.dumps({'frames': end, 'seconds': end / FPS})); return
    if a[0] == 'stills':
        ims = []
        for f in [int(x) for x in a[1].split(',')]:
            _now[0] = f; im = np.ascontiguousarray(frame(f)).copy(); im = cv2.resize(im, (300, 533) if H > W else (640, 360), interpolation=cv2.INTER_AREA)
            cv2.putText(im, f'{f}  {f / FPS:.2f}s', (6, 20), cv2.FONT_HERSHEY_SIMPLEX, .55, (255, 60, 60), 2); ims.append(im)
        row = 6 if H > W else 3
        while len(ims) % row and len(ims) > row: ims.append(np.zeros_like(ims[0]))
        n = min(row, len(ims)); cv2.imwrite(a[2], cv2.cvtColor(np.vstack([np.hstack(ims[i:i + n]) for i in range(0, len(ims), n)]), cv2.COLOR_RGB2BGR)); return
    if a[0] == 'render': _render(frame, a[1], int(a[2]) if len(a) > 2 else 0, int(a[3]) if len(a) > 3 else end)
