"""Music and sound for showpieces.

    python3 ../../film/sound.py grid music.mp3 128     -> grid.json: exact beat grid and the energy of every beat
    python3 ../../film/sound.py mix                    -> mix.wav from music.mp3 + sound.json

sound.json (written with the film) places sounds on beats:
    {"beats": 36, "music": [[0, 0, 16], [16, 24, 12]],     film beat, beat in the track, number of beats (leave out: plays through)
     "duck": [16, 24],                                     beats where the music makes room for a hit
     "fx": [{"b": 3, "s": "thud", "g": 0.6, "pan": -0.2}, {"b": 6, "s": "blip", "n": 2}, ...]}
Sounds: thud (f), blip (n = note 0-7 of a scale without thirds on `root`), sweep (d, up/down), tick, storm (many blips over d
seconds), chord, engine (d), or any file in assets/sfx (pop, whoosh, impact, riser, slam, chime, tick, whoosh2).
"""
import sys, os, json, subprocess, math
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
SFX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx')


def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(np.float64)


def band(y, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), y)


def grid(path, bpm):
    """The tempo is what the prompt asked for, give or take 3 %; the offset is where the kick falls."""
    y = read(path).mean(0); hop = 120; d = 0
    for lo, hi in ((35, 130), (2000, 9000)):                     # the body and the click of the kick
        x = band(y, lo, hi); e = np.log1p(50 * np.sqrt(np.add.reduceat(x ** 2, np.arange(0, len(x), hop)) / hop)); u = np.maximum(0, np.diff(e, prepend=0)); d = d + u / (u.mean() + 1e-9)
    t = np.arange(len(d)) * hop / SR; dur = len(y) / SR
    best = (-1, bpm, 0)
    for b in np.arange(bpm * .97, bpm * 1.03, .05):
        T = 60 / b
        for o in np.arange(0, T, .008):
            s = np.interp(np.arange(o, dur - .5, T), t, d).mean()
            if s > best[0] * 1.0005: best = (s, b, o)
    _, b, o = best; o = max(0., o - .005); T = 60 / b                # the envelope rises a little after the attack
    if abs(b - round(b)) < .11: b = float(round(b)); T = 60 / b
    n = int((dur - o) / T); rms = [float(np.sqrt((y[int((o + i * T) * SR):int((o + (i + 1) * T) * SR)] ** 2).mean())) for i in range(n)]; top = max(rms) or 1
    c = np.zeros(12); S = np.abs(np.fft.rfft(y * np.hanning(len(y)))); fr = np.fft.rfftfreq(len(y), 1 / SR); ok = (fr > 60) & (fr < 1000)
    np.add.at(c, np.round(12 * np.log2(fr[ok] / 261.626)).astype(int) % 12, S[ok] ** 2)
    return {'bpm': round(float(b), 3), 'offset': round(float(o), 4), 'seconds': round(dur, 2), 'root': int(c.argmax()), 'energy': [round(r / top, 2) for r in rms]}


def mix():
    g, s = json.load(open('grid.json')), json.load(open('sound.json')); T = 60 / g['bpm']; B = lambda b: g['offset'] + b * T
    N = int(round(B(s['beats']) * 60) / 60 * SR); m = read('music.mp3'); rng = np.random.default_rng(3)
    music = np.zeros((2, N + SR)); fade = int(.006 * SR)
    for film, src, n in s.get('music') or [[0, 0, s['beats'] + 2]]:
        a = int(B(film) * SR) if film else 0; b = int(B(src) * SR) if film or src else 0; L = int(n * T * SR) + (int(g['offset'] * SR) if not film and not src else 0)
        seg = m[:, max(0, b - fade if film else b):b + L].copy()
        if film: seg[:, :fade] *= np.linspace(0, 1, fade); a -= fade
        seg[:, -fade:] *= np.linspace(1, 0, fade); e = min(music.shape[1], a + seg.shape[1]); music[:, a:e] += seg[:, :e - a]
    music = music[:, :N]; fx = np.zeros((2, N + 3 * SR)); root = 261.626 * 2 ** (g['root'] / 12); scale = [root * 2 ** (k / 12) for k in (-5, 0, 2, 5, 7, 12, 14, 17)]
    env = lambda n, a, d: np.minimum(1, np.arange(n) / SR / a) * np.exp(-np.arange(n) / SR / d)

    def blip(f, d=.16, dec=.06):
        n = int(d * SR); ph = np.arange(n) * f / SR; y = np.where(ph % 1 < .25, 1., -1.) + .5
        return sosfilt(butter(2, min(9000, f * 9), fs=SR, output='sos'), y) * env(n, .002, dec) * .5
    def thud(f=70, d=.3):
        n = int(d * SR); t = np.arange(n) / SR
        return np.sin(2 * np.pi * (f * t + f * .048 * (1 - np.exp(-t / .03)))) * env(n, .001, .08) + .6 * band(rng.standard_normal(n), 900, 6000) * env(n, .0005, .006)
    def sweep(d=.35, up=True):
        n = int(d * SR); w = rng.standard_normal(n); y = np.zeros(n)
        for i in range(0, n, 480):
            p = i / n if up else 1 - i / n; fc = 500 * 10 ** p; q = max(0, i - 600); y[i:i + 480] = band(w[q:i + 480], fc * .7, min(20000, fc * 1.5))[-len(y[i:i + 480]):]
        t = np.linspace(0, 1, n); k = .8 if up else .2; return y * np.where(t < k, (t / k) ** 2, ((1 - t) / (1 - k)) ** 1.5)
    def engine(d=1.5):
        n = int(d * SR); t = np.arange(n) / SR; r = 70 * (1 + 1.5 * (t / d) ** .8); r[int(.55 * n):] *= .74; ph = np.cumsum(r) / SR
        y = np.tanh(1.6 * sosfilt(butter(2, 2600, fs=SR, output='sos'), sum(((ph * k) % 1 - .5) / k ** .6 for k in (1, 2, 3, 4.02)))); return .25 * y * np.minimum(1, t / .02) * np.minimum(1, (d - t) / .3)
    def add(y, at, gain, pan):
        y = np.atleast_2d(y); y = np.vstack([y[0], y[0]]) if len(y) == 1 else y; i = int(at * SR)
        if i < 0: y = y[:, -i:]; i = 0
        e = min(fx.shape[1], i + y.shape[1]); th = (pan + 1) * np.pi / 4
        if e > i: fx[0, i:e] += y[0, :e - i] * gain * np.cos(th) * 1.414; fx[1, i:e] += y[1, :e - i] * gain * np.sin(th) * 1.414
    for x in s.get('fx', []):
        at, k, gain, pan = B(x['b']), x['s'], x.get('g', .5), x.get('pan', 0); d = x.get('d')
        if k == 'thud': add(thud(x.get('f', 70)), at, gain, pan)
        elif k == 'blip': add(blip(scale[x.get('n', 1) % 8]), at, gain * .45, pan)
        elif k == 'tick' : add(thud(230, .05), at, gain * .5, pan)
        elif k == 'sweep': y = sweep(d or .35, x.get('up', True)); add(y, at - (.8 * len(y) / SR if x.get('up', True) else 0), gain, pan)   # an upward sweep peaks on its beat
        elif k == 'engine': add(engine(d or 1.5), at, gain, pan)
        elif k == 'chord': [add(blip(root * q, .7, .2), at + .012 * i, gain * .2, (-.4, .4, -.1, .1)[i]) for i, q in enumerate((1, 2, 3, 4))]
        elif k == 'storm': [add(blip(scale[int(rng.integers(8))] * 2, .05, .014), at + (i / 40) ** .7 * (d or 1.2), gain * .12, rng.uniform(-.9, .9)) for i in range(40)]
        else:
            y = read(os.path.join(SFX, k + '.mp3')); a = np.abs(y).max(0); y = y[:, max(0, int(np.argmax(a > .1 * a.max())) - 60):] / a.max(); add(y, at, gain * .8, pan)
    fx = fx[:, :N] * .62; music *= .12 / (np.sqrt((music ** 2).mean()) + 1e-9); t = np.arange(N) / SR; duck = np.ones(N)
    for b in s.get('duck', []): duck -= .3 * np.where(t >= B(b) - .004, np.exp(-np.maximum(0, t - B(b)) / .07), 0)
    y = music * np.maximum(.3, duck) + fx
    for _ in range(2):                                           # -14 LUFS comes from showpiece.mjs; this only tames peaks
        y *= .16 / np.sqrt((y ** 2).mean()); pk = np.abs(resample_poly(y, 4, 1, axis=1)).max(0)[:N * 4].reshape(-1, 4).max(1)
        y *= uniform_filter1d(minimum_filter1d(np.minimum(1, .8 / np.maximum(pk, 1e-9)), 481), 241)
    n = int(.1 * SR); y[:, -n:] *= np.linspace(1, 0, n) ** 2
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'pcm_s24le', 'mix.wav'], input=y.T.astype(np.float32).tobytes(), check=True)
    print(json.dumps({'seconds': N / SR}))


if __name__ == '__main__':
    if sys.argv[1] == 'grid':
        g = grid(sys.argv[2], float(sys.argv[3])); json.dump(g, open('grid.json', 'w')); print(f"{g['bpm']} BPM, first beat at {g['offset']} s, {g['seconds']} s. Energy per beat (4 beats a group):")
        print('\n'.join(f'beat {i:3d}: ' + ' '.join(f'{v:.2f}' for v in g['energy'][i:i + 4]) for i in range(0, len(g['energy']), 4)))
    else: mix()
