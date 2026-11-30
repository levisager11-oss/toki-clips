// NOT IN USE. A probe from 2026-11-30: DeepSub's compiled Godot build loads under the recorder and
// takes key presses, but the dive crashes headless Chromium (memory, software WebGL) after ~10 s and
// opens on a mostly black screen. DeepSub needs a recording mode in its Godot source (see README).
// Driver for the compiled DeepSub Godot export: plays it with keyboard events on the canvas.
(() => {
  const q = new URLSearchParams(location.search);
  const scene = +(q.get('scene') || 0);
  const SC = [
    { id: 0, name: 'dive', about: 'Start dive 1 and pilot the dark' },
    { id: 1, name: 'training', about: 'Training mode' },
  ];
  const R = window.__record = { ready: false, canvas: null, scene: SC[scene] || SC[0], scenes: SC, moments: [], stats: {} };
  const KC = { y: ['KeyY', 89], t: ['KeyT', 84], w: ['KeyW', 87], a: ['KeyA', 65], s: ['KeyS', 83], d: ['KeyD', 68], g: ['KeyG', 71], Enter: ['Enter', 13], ' ': ['Space', 32], Escape: ['Escape', 27], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], p: ['KeyP', 80], e: ['KeyE', 69], q: ['KeyQ', 81], f: ['KeyF', 70], r: ['KeyR', 82], '1': ['Digit1', 49], '2': ['Digit2', 50], '3': ['Digit3', 51] };
  let t0 = 0;
  const cv = () => document.getElementById('canvas');
  function ev(type, k) {
    const [code, kc] = KC[k] || ['Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0)];
    const e = new KeyboardEvent(type, { key: k, code, keyCode: kc, which: kc, bubbles: true, cancelable: true });
    cv().dispatchEvent(e);
  }
  const press = (k, hold = 120) => { ev('keydown', k); setTimeout(() => ev('keyup', k), hold); };
  const at = (s, f) => setTimeout(f, s * 1000);
  const mark = (kind, text) => R.moments.push({ t: +((performance.now() - t0) / 1000).toFixed(2), kind, text });
  window.__drv = { press, at, ev, mark };
  const iv = setInterval(() => {
    const c = cv();
    if (c && c.width > 300 && !document.getElementById('status')) {
      clearInterval(iv); R.canvas = c; c.focus(); t0 = performance.now(); R.ready = true;
      play(scene);
    }
  }, 100);
  function play(s) {
    if (s === 0) { at(0.3, () => press('y')); at(1.5, () => press('Enter'));  }
    if (s === 1) { at(0.3, () => press('t')); }
  }
})();
