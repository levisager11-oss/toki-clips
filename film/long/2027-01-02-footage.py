"""Three games at their NORMAL speed with their own clock showing (the recording modes hold the sun still or hurry the weeks).
Copies in the run folder only: the repositories of the games stay as they are."""
import re
def sub(f, pairs):
    s=open(f).read()
    for a,b in pairs:
        assert s.count(a)==1,(f,a,s.count(a)); s=s.replace(a,b)
    open(f,'w').write(s)
sub('blocktown/src/record.ts',[
 ("      showHour = (time) => 18.8 + time * 0.12; // sunset, then night within 10 seconds\n","      city.hours = Math.floor(city.hours / 24) * 24 + 24 + 6;\n"),
 ("      city.hours = Math.floor(city.hours / 24) * 24 + 8;\n      showHour = (time) => 9.5 + time * 0.02;\n","      city.hours = Math.floor(city.hours / 24) * 24 + 24 + 8;\n"),
 ("      const along = Math.atan2(best.dx, best.dz);\n","""      const along = Math.atan2(best.dx, best.dz);
      let cross: any = null, top = -1;
      for (const nd of city.roads.nodes.values() as any) {
        const ctl = (city.traffic as any).ctls.get(nd.id); if (!ctl || !ctl.lights) continue;
        let n = 0; for (const a of city.traffic.agents) if (Math.hypot(a.x - nd.x, a.z - nd.z) < 70) n++;
        n -= Math.hypot(nd.x - centre.x, nd.z - centre.z) * 0.01; if (n > top) { top = n; cross = nd; }
      }
      if (cross) { best.x = cross.x; best.z = cross.z; (rec.stats as any).cross = [cross.x, cross.z, top]; }
"""),
 ("shot = (time) => ({ x: best.x + best.dx * (time - 30) * 2.2, z: best.z + best.dz * (time - 30) * 2.2, dist: mix(95, 150, ease(time / 60)), yaw: along + Math.PI / 2 * spin + time * 0.02 * spin, pitch: 0.42 });",
  "shot = (time) => ({ x: best.x, z: best.z, dist: 120, yaw: along + 0.6 + time * 0.002, pitch: 0.95 });"),
 ("    rec.stats = { pop:","""    if (rec.ready && t - lastLog >= 0.2) {
      lastLog = t; const v = view.camera.position.clone(); const row: any = { t: +t.toFixed(2), h: +city.hours.toFixed(3), a: [] };
      if (scene.name === "traffic") for (const a of city.traffic.agents) { v.set(a.x, a.y + 1, a.z).project(view.camera); if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) { if (!(a as any).tag) (a as any).tag = ++tags; row.a.push([(a as any).tag, Math.round((v.x + 1) * 960), Math.round((1 - v.y) * 540), +a.v.toFixed(1)]); } }
      logs.push(row);
    }
    rec.stats = { log: logs as any, pop:"""),
 ("  let last = performance.now();\n  const loop","  let lastLog = -1, tags = 0; const logs: any[] = [];\n  let last = performance.now();\n  const loop"),
])
sub('coastr/game/js/record.js',[
 ("look.dark = 0; filming();","look.dark = null; filming();"),
 ("    const x0 = S.ent.x + 0.5;\n","    const x0 = S.ent.x + 0.5;\n    const log = []; stats.log = log; let lastLog = -1;\n    const note = (time) => { if (time - lastLog > 0.2) { lastLog = time; const c = bigCoaster(sceneId === 1 ? 'launch' : undefined) || bigCoaster(); log.push([+time.toFixed(2), +S.time.toFixed(2), c && c.runs && c.runs[0] ? +c.runs[0].t.toFixed(2) : -1, c ? +c.sim.T.toFixed(1) : 0]); } };\n"),
 ("      update = (time) => { watch(time); stats.guests = S.guests.length; stats.speed","      S.time = 1800;\n      update = (time) => { note(time); watch(time); stats.guests = S.guests.length; stats.speed"),
 ("      look.dark = 0.25;\n      S.time = 0;","      S.time = 1800;"),
 ("        look.dark = mix(0.25, 1, ease(time / 7));\n        if (time > 5 && !S.fw) { S.fw = 999;","        note(time);\n        if (false) { S.fw = 999;"),
 ("        if (time < 34 || !ui.followPos) {\n          const u = clamp01(time / 34);","        if (true) {\n          const u = clamp01(time / 300) * 0.12;"),
 ("x0 + Math.sin(time * 0.1) * 5,","x0 + Math.sin(time * 0.006) * 1.5,"),
 ("    if (ui.followId && t >= 34) ui.follow = ui.followId;\n",""),
])
sub('contrail/src/record/record.ts',[
 ("g, wps: 2.6, planeSpeed: 3, rivals: false,","g, wps: 0.5, planeSpeed: 1, rivals: false,"),
 ('const year = r.int(1982, 1992), hub = cityIndex(r.pick(HUBS_BIG));','const year = 1985, hub = cityIndex("lon");'),
 ("      warmStart(g, re, 52);\n      let next = 0;",'''      warmStart(g, re, 30);
      const long = addService(g, re, { route: { a: hub, b: cityIndex("nyc") }, ready: 0 }); void long;
      while (g.week % 52 !== 0) { tick(g); g.fx = []; while (g.cards.length) g.cards.pop(); upkeep(g, re); }
      let next = 0;'''),
 ("camera: (t) => ({ x: cityX(hub) + 0.004 * Math.sin(sway + t / 9000), y: cityY(hub) - 0.006, z: 2.5 - 0.5 * clamp(t / 50000, 0, 1) }),",
  "camera: (t) => ({ x: (cityX(hub) + cityX(cityIndex('nyc'))) / 2 + 0.003 * Math.sin(sway + t / 9000), y: yOf(46), z: 3.2 }),"),
 ("const FOCUS_Y = 440;","const FOCUS_Y = 270;"),
 ("    const age = performance.now() - eraAt;","    const age = 1e9;"),
 ("      rec.stats.year = yearOf(g.week);","""      {
        const tt = (performance.now() - t0) / 1000, L = ((rec.stats as any).log ??= []);
        if (!L.length || tt - L[L.length - 1][0] > 0.1) {
          const r = me.routes.find((q) => (q.a === cityIndex("lon") && q.b === cityIndex("nyc")) || (q.b === cityIndex("lon") && q.a === cityIndex("nyc")));
          if (r) {
            const mm = map as any, p = arc(r.a, r.b), sh = mm.arcShift(p), segs = p.length / 2 - 1, dur = 5200 + r.dist * 1.6;
            const raw = mm.tPlanes / dur + (r.id * 0.37) % 1; let u = raw % 2; const back = u > 1; if (back) u = 2 - u;
            const f = u * segs, i0 = Math.min(segs - 1, Math.floor(f)), q = f - i0;
            const wx = p[i0 * 2] + (p[i0 * 2 + 2] - p[i0 * 2]) * q + sh, wy = p[i0 * 2 + 1] + (p[i0 * 2 + 3] - p[i0 * 2 + 1]) * q;
            L.push([+tt.toFixed(2), g.week, Math.round(((wx - mm.x) * mm.k + mm.w / 2) * 2), Math.round(mm.sy(wy) * 2), +u.toFixed(3), back ? 1 : 0, r.a === cityIndex("lon") ? 1 : 0, Math.round(r.dist), me.planes.length]);
          } else if (!L.length) L.push([tt, g.week, "no route"]);
        }
      }
      rec.stats.year = yearOf(g.week);"""),
])
