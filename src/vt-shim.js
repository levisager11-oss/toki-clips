// Virtual time for recording. Injected before any page script runs. The page's clocks
// (performance.now, Date, timers, requestAnimationFrame) only move when the recorder calls
// window.__vt.step(ms), so every frame is exactly 1/fps apart however slow the machine is.
(() => {
  const EPOCH = 1767268800000; // a fixed date, so a seed always gives the same picture
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  let rafs = new Map();
  const RealDate = Date;
  class VDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(EPOCH + now); else super(...a); }
    static now() { return EPOCH + now; }
  }
  window.Date = VDate;
  performance.now = () => now;
  const add = (fn, ms, args, every) => {
    const id = nextId++;
    timers.set(id, { fn, at: now + Math.max(0, Number(ms) || 0), args, every: every ? Math.max(1, Number(ms) || 0) : 0 });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, args, true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = nextId++; rafs.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };
  window.requestIdleCallback = (fn) => add(() => fn({ didTimeout: false, timeRemaining: () => 8 }), 1, [], false);
  window.cancelIdleCallback = window.clearTimeout;
  const call = (fn, args) => { try { typeof fn === 'function' ? fn(...args) : (0, eval)(String(fn)); } catch (e) { console.error(e); } };
  window.__vt = {
    get now() { return now; },
    step(ms) {
      const end = now + ms;
      for (let guard = 0; guard < 10000; guard++) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        now = Math.max(now, t.at);
        if (t.every) t.at += t.every; else timers.delete(id);
        call(t.fn, t.args);
      }
      now = end;
      const due = rafs; rafs = new Map();
      for (const fn of due.values()) call(fn, [now]);
    },
  };
})();
