"""The engine of the long videos (LONG.md): 1920x1080, 30 fps. It turns timeline.json (src/long.mjs) into
pictures and sound; a run's film.py adds whatever this one episode needs.

    import sys; sys.path.insert(0, '../../film')
    import long as L, kit as K
    def paths(s, t, d, b):                  # s = K.Stage with the footage on it, t = seconds into the beat, d = its length
        ...draw with s.c (skia), K.text, cv2...
    L.main(draw={'paths': paths})           # used by every beat with "draw": "paths"

main() also takes: over(s, f) drawn on every frame, thumb(s) the thumbnail, label=False to switch the game's name off.
`at(word)` gives the second of the film where a word is spoken, so a drawing can follow the voice.

    python3 film.py stills 12.5,40,61 look/a.jpg       frames at these SECONDS
    python3 film.py stills all look/all.jpg            the middle of every beat
    python3 film.py thumb thumb.jpg | sound mix.wav | render part0.mp4 0 900 | info
"""
import os, sys, json, math, subprocess
os.environ.setdefault('KIT_FRAME', '1920x1080@30')
import numpy as np, cv2
import kit as K

FPS, W, H = K.FPS, K.W, K.H
TL = K._json('timeline.json', {'beats': [], 'chapters': [], 'frames': 0})
BEATS, CHAPTERS, N = TL['beats'], TL['chapters'], TL['frames']
SR = 48000
CARD = 1.5                                                      # seconds a chapter's title stands


def beat(f):
    """The beat at frame f."""
    lo, hi = 0, len(BEATS) - 1
    while lo < hi:
        m = (lo + hi + 1) // 2
        if BEATS[m]['f0'] <= f: lo = m
        else: hi = m - 1
    return BEATS[lo]


def at(word, n=0):
    """Second of the film where the n-th occurrence of a word starts."""
    bare = lambda x: x.lower().strip('.,!?:;\'"')
    k = [w for b in BEATS for w in b['words'] if bare(w[0]) == bare(word)]
    if len(k) <= n: sys.exit(f'"{word}" is not spoken {n + 1} time(s)')
    return k[n][1]


def footage(b, f):
    """The footage of beat b at frame f: the shot that is on, at its speed, with its framing."""
    sh = next((x for x in reversed(b['shots']) if x['f0'] <= f), b['shots'][0]); t = (f - sh['f0']) / FPS
    im = K.foot(sh['clip'], (sh['at'] + t * sh['speed']) * FPS)
    z = sh.get('zoom', 1) + sh.get('push', 0) * t
    if z > 1.001:
        x, y = sh.get('focus', [.5, .5]); w, h = W / z, H / z; x0 = min(W - w, max(0, x * W - w / 2)); y0 = min(H - h, max(0, y * H - h / 2))
        m = np.float32([[z, 0, -x0 * z], [0, z, -y0 * z]]); im = cv2.warpAffine(im, m, (W, H), flags=cv2.INTER_LINEAR)
    return im


def shade(s, side='bottom', size=420, a=.72):
    """A quiet dark edge, so that white type stays readable on any game."""
    import skia
    r, p0, p1 = (K.rect(0, H - size, W, size), (0, H - size), (0, H)) if side == 'bottom' else (K.rect(0, 0, size, H), (size, 0), (0, 0))
    g = skia.GradientShader.MakeLinear([skia.Point(*p0), skia.Point(*p1)], [skia.Color4f(.063, .074, .09, 0).toColor(), skia.Color4f(.063, .074, .09, a).toColor()])
    s.c.drawRect(r, skia.Paint(Shader=g))


def label(s, b, f):
    """The game's name, when it comes up for the first time in a chapter."""
    n = f - b['label_f0']
    if b.get('label') and 0 <= n < FPS * 4.5:
        a = K.ease(n / 9) * (1 - K.ease((n - FPS * 4) / 12)); dx = 24 * (1 - K.out(n / 14, 3))
        shade(s, size=300, a=.6 * a); K.mark(s, 84 - dx, H - 160, 4.2, K.YEL, a); K.text(s, b['label'], 168 - dx, H - 104, 54, K.WHITE, 'b', a)


def card(s, c, f):
    """A chapter's title, large, over its first picture."""
    n = f - c['f0']; d = int(CARD * FPS)
    if c.get('title') and 0 <= n < d:
        out = K.ease((n - d + 8) / 8); s.box(0, 0, W, H, K.BG, .62 * (1 - out))
        size = min(150, int(100 * 1500 / K.width(c['title'], 100, 'b'))); K.say(s, c['title'], n, at=1, y=H / 2 + size * .36, size=size, until=d - 4, most=1500)


def frame(f, draw, over, names):
    b = beat(f); s = K.Stage(footage(b, f)) if b['shots'] else K.Stage(K.BG)
    for k in b.get('draw') or []: draw[k](s, f / FPS - b['t0'], b['t1'] - b['t0'], b)
    if names: label(s, b, f)
    for c in CHAPTERS: card(s, c, f)
    if over: over(s, f)
    return s.done()


# ---------- sound ----------
def _read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(np.float32)


def sound(out):
    """Voice on its places, the music under it (repeated with a crossfade if it is shorter), effects from script.json."""
    n = int(N / FPS * SR); v = np.zeros((2, n + SR), np.float32); files = {}
    for b in BEATS:
        q = b.get('voice')
        if not q: continue
        if q['file'] not in files: files[q['file']] = _read(q['file'])
        seg = files[q['file']][:, int(q['from'] * SR):int(q['to'] * SR)].copy(); e = min(240, seg.shape[1] // 2)
        seg[:, :e] *= np.linspace(0, 1, e); seg[:, -e:] *= np.linspace(1, 0, e); i = int(q['at'] * SR); seg = seg[:, :v.shape[1] - i]; v[:, i:i + seg.shape[1]] += seg
    v = v[:, :n]; loud = np.abs(v).max(0) > .02
    if loud.any(): v *= .125 / np.sqrt((v[:, loud] ** 2).mean())
    m = np.zeros((2, n), np.float32)
    if os.path.exists('music.mp3'):
        a = _read('music.mp3'); x = int(2.5 * SR); pos = 0; first = True
        while pos < n:
            seg = a.copy()
            if not first: seg[:, :x] *= np.sin(np.linspace(0, np.pi / 2, x))
            if pos + seg.shape[1] < n: seg[:, -x:] *= np.cos(np.linspace(0, np.pi / 2, x))
            e = min(n, pos + seg.shape[1]); m[:, pos:e] += seg[:, :e - pos]; pos += seg.shape[1] - x; first = False
        m *= .1 / (np.sqrt((m ** 2).mean()) + 1e-9)
        # The music steps back while somebody speaks and comes forward in the pauses.
        hop = 480; on = np.array([np.abs(v[:, i:i + hop]).max() > .01 for i in range(0, n, hop)], np.float32); on = np.convolve(on, np.ones(35) / 35, 'same') > .02
        g = np.empty(len(on)); x = 1.
        for i, k in enumerate(on): x += ((.27 if k else .8) - x) * (.12 if k else .03); g[i] = x
        m *= np.interp(np.arange(n), np.arange(len(g)) * hop, g); tail = int(2.2 * SR); m[:, -tail:] *= np.linspace(1, 0, tail) ** 1.5
    fx = np.zeros((2, n + 3 * SR), np.float32); SFX = os.path.join(K.HERE, '..', 'assets', 'sfx')
    for q in TL.get('fx', []):
        y = _read(os.path.join(SFX, q['s'] + '.mp3')); y = y / np.abs(y).max() * .3 * q.get('g', .5); i = int(q['t'] * SR); e = min(fx.shape[1], i + y.shape[1])
        if 0 <= i < e: fx[:, i:e] += y[:, :e - i]
    y = v + m + fx[:, :n]; pk = np.abs(y).max()
    if pk > .95: y *= .95 / pk
    for name, z in ((out, y), ('voice.wav', v), ('under.wav', m + fx[:, :n])):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'pcm_s16le', name], input=z.T.astype(np.float32).tobytes(), check=True)


# ---------- running ----------
def _thumb(thumb):
    q = TL.get('thumbnail') or {}; s = K.Stage(K.foot(q['clip'], q['at'] * FPS) if q.get('clip') else K.BG)
    if thumb: thumb(s)
    else:
        shade(s, 'left', 1500, .9); y = H / 2 - 60 * (len(q.get('lines', [])) - 1)
        for i, t in enumerate(q.get('lines', [])):
            size = min(210, int(100 * 1050 / K.width(t, 100, 'x'))); K.text(s, t, 96, y + size * .36, size, K.YEL if i == q.get('hot', 99) else K.WHITE, 'x'); y += size * 1.04
        K.mark(s, 96, H - 190, 7)
    return s.done()


def main(draw=None, over=None, thumb=None, label=True):
    draw = draw or {}; a = sys.argv[1:] or ['info']; go = lambda f: frame(min(N - 1, max(0, int(f))), draw, over, label)
    if a[0] == 'info': print(json.dumps({'frames': N, 'seconds': N / FPS, 'draw': sorted(draw)}))
    elif a[0] == 'sound': sound(a[1])
    elif a[0] == 'thumb': cv2.imwrite(a[1], cv2.cvtColor(cv2.resize(_thumb(thumb), (1280, 720), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 92])
    elif a[0] == 'stills':
        ts = [(b['t0'] + b['t1']) / 2 for b in BEATS] if a[1] == 'all' else [float(x) for x in a[1].split(',')]; ims = []
        for t in ts:
            f = int(t * FPS); K._now[0] = f; im = cv2.resize(np.ascontiguousarray(go(f)), (480, 270) if a[1] == 'all' else (640, 360), interpolation=cv2.INTER_AREA)
            b = beat(f); cv2.putText(im, f"{b['i']}  {t:.1f}s", (8, 20), cv2.FONT_HERSHEY_SIMPLEX, .55, (0, 0, 0), 4); cv2.putText(im, f"{b['i']}  {t:.1f}s", (8, 20), cv2.FONT_HERSHEY_SIMPLEX, .55, (255, 90, 90), 2); ims.append(im)
        row = 4 if a[1] == 'all' else 3
        while len(ims) % row: ims.append(np.zeros_like(ims[0]))
        cv2.imwrite(a[2], cv2.cvtColor(np.vstack([np.hstack(ims[i:i + row]) for i in range(0, len(ims), row)]), cv2.COLOR_RGB2BGR))
    elif a[0] == 'render':
        f0, f1 = (int(a[2]), int(a[3])) if len(a) > 3 else (0, N); tmp = a[1].replace('.mp4', '.tmp.mp4')
        # The final picture, encoded once: the parts are joined without encoding again.
        ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
            '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-maxrate', '12M', '-bufsize', '24M', '-g', '60', '-bf', '2', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-video_track_timescale', '30000', tmp], stdin=subprocess.PIPE)
        for f in range(f0, f1): K._now[0] = f; ff.stdin.write(np.ascontiguousarray(go(f)).tobytes())
        ff.stdin.close()
        if ff.wait(): sys.exit('ffmpeg failed')
        os.rename(tmp, a[1])
        with open(a[1] + '.texts.json', 'w') as fh: json.dump(K._texts, fh)


if __name__ == '__main__': main()
