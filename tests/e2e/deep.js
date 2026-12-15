// Browser test of the Deep: a swim through three districts of the drowned city.
//   node tests/e2e/deep.js [--port 9061] [--q medium] [--w 1280 --h 720] [--shots shots/deep]
// The run: start with nothing of the Deep built, in the marionette quarter; wait for streaming to
// build it; swim north down the steps into the opera's Arrival, up the Opera Street to the stalls, back and east along
// the cabaret lane into the cabaret's square and on past it. Along the way:
//   - each district is built before the swimmer reaches it, and the ones left far behind are
//     dropped again (the streamer's log), the building done in slices;
//   - every picture drawn stays within the budget at this quality (draw calls, triangles);
//   - the music plays: real sound comes out of the deep music's output, and the nearest
//     district's performance is the loudest;
//   - the console stays clean.
// With --shots, it also takes a picture from every bookmark of every district (and checks each
// against the budget too).
// Fails (exit code 1) on any broken check or any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 9061)), q = arg('q', 'medium'), W = Number(arg('w', 1280)), H = Number(arg('h', 720)), shotDir = arg('shots', null);
const BUDGET = { medium: { calls: 300, tris: 600000 }, low: { calls: 300, tris: 600000 }, high: { calls: 600, tris: 1500000 }, ultra: { calls: 900, tris: 3000000 } }[q];
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);

// ------------------------------------------------------------------ helpers living in the page
await ev(() => {
  const g = window.__game, G = g.game, D = G.deep;
  const T = (window.__t = { frames: [], visited: new Set() });
  // sound: started as a click would; a meter on the deep music's own output
  G.audio.start({ music: false });
  T.rms = () => {
    if (!D.music.out) return 0;
    if (!T.an) { T.an = D.music.ctx.createAnalyser(); T.an.fftSize = 2048; D.music.out.connect(T.an); T.buf = new Float32Array(T.an.fftSize); }
    T.an.getFloatTimeDomainData(T.buf); let s = 0; for (const v of T.buf) s += v * v; return Math.sqrt(s / T.buf.length);
  };
  // listen for `ms` of real time at the camera's place: the game runs at about 60 frames a
  // second meanwhile (the music is scheduled from the sound card's clock, as in play)
  T.listen = async (ms) => {
    let peak = 0; const end = performance.now() + ms;
    while (performance.now() < end) { G.update(1 / 60); await new Promise((r) => setTimeout(r, 16)); peak = Math.max(peak, T.rms()); }
    return { peak, levels: D.music.levels().sort((a, b) => b.gain - a.gain).slice(0, 3), sounding: D.music.sounding, running: D.music.ctx ? D.music.ctx.state : null };
  };
  // one picture: draw it and read the renderer's count of draw calls and triangles
  T.frame = () => { G.render(); const i = g.info(); return { calls: i.calls, tris: i.tris, zone: G.world.current ? G.world.current.name : null, drawn: D.drawn }; };
  // swim the camera along points (eye positions) at `speed` m/s, looking ahead; a picture
  // every `every` seconds of swimming
  T.swim = (pts, speed = 3.2, dt = 1 / 30, every = 2.5) => {
    let since = 0;
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(len / (speed * dt)));
      for (let k = 1; k <= n; k++) {
        const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        g.look(p, [p[0] + (b[0] - a[0]) / len, p[1] + (b[1] - a[1]) / len * 0.5, p[2] + (b[2] - a[2]) / len]);
        G.update(dt);
        if (G.world.current) T.visited.add(G.world.current.name);
        since += dt;
        if (since >= every) { since = 0; const f = T.frame(); f.at = p.map((v) => Math.round(v)); f.loaded = [...D.loaded]; T.frames.push(f); }
      }
    }
    return { frames: T.frames.length, stats: D.stats() };
  };
});

// ------------------------------------------------------------------ 1. nothing built, then the marionette quarter streams in
const start = [0, -33.4, 24];
let r = await ev((p) => { const g = window.__game, G = g.game; g.look(p, [p[0], p[1], p[2] - 10]); G.update(1 / 30); return G.deep.stats(); }, start);
check(r.loaded.length === 0 && r.inside, 'at the start nothing of the Deep is built, and the camera is in its water', JSON.stringify({ loaded: r.loaded, building: r.building }));
r = await ev(() => { const g = window.__game, G = g.game; let n = 0; while (!G.deep.loaded.includes('deep.marionette') && n < 3000) { G.update(1 / 30); n++; } return Object.assign(G.deep.stats(), { frames: n }); });
check(r.loaded.includes('deep.marionette'), 'streaming builds the district the swimmer is in, a slice a frame', `${r.frames} frames, longest slice ${r.maxSliceMs} ms`);
let lis = await ev(() => window.__t.listen(2500));
check(lis.peak > 1e-3 && lis.levels[0] && lis.levels[0].kind === 'marionette', 'the music plays: the music box is the loudest in the marionette quarter', `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain]))}  notes ${lis.sounding}  ${lis.running}`);

// ------------------------------------------------------------------ 2. the swim: steps, Arrival, Opera Street, cabaret lane, the square
const legs = [
  [[0, -33.4, 24], [0, -33.4, 0], [0, -33.4, -40], [0, -35.4, -80], [0, -36.3, -100], [0, -36.3, -112]],
  [[0, -36.3, -112], [-1, -36.6, -138], [-0.8, -37.4, -168]],
  [[-0.8, -37.4, -168], [-1, -36.6, -138], [9, -37, -140.5], [30, -40.4, -145], [56, -45.4, -152]],
  [[56, -45.4, -152], [80, -46.3, -158], [128, -46.3, -168], [140, -46.3, -192], [132, -46.3, -205], [100, -46.3, -205]],
];
r = await ev((p) => window.__t.swim(p), legs[0]);
r = await ev((p) => window.__t.swim(p), legs[1]);
lis = await ev(() => window.__t.listen(2000));
check(lis.peak > 1e-3 && lis.levels[0].kind === 'opera', 'in the Opera Street, among the stalls, the soprano is the loudest (40 m off, muffled)', `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain, l.cutoff]))}`);
r = await ev((p) => window.__t.swim(p), legs[2]);
r = await ev((p) => window.__t.swim(p), legs[3]);
lis = await ev(() => window.__t.listen(2000));
check(lis.peak > 1e-3 && lis.levels[0].kind === 'cabaret', 'in the cabaret its band is the loudest', `peak ${lis.peak.toFixed(4)}  ${JSON.stringify(lis.levels.map((l) => [l.kind, l.gain]))}`);
const S = r.stats;
const res = await ev(() => ({ frames: window.__t.frames, visited: [...window.__t.visited] }));
const loads = S.log.filter((e) => e.what === 'load').map((e) => e.zone), unloads = S.log.filter((e) => e.what === 'unload').map((e) => e.zone);
console.log('      streaming log:', S.log.map((e) => `${e.what} ${e.zone}${e.buildMs !== undefined ? ' (' + e.buildMs + ' ms)' : ''}`).join(', '));
for (const z of ['deep.marionette', 'deep.opera', 'deep.cabaret']) check(res.visited.includes(z), `swam through ${z}`);
check(['deep.shaft', 'deep.opera', 'deep.cabaret'].every((z) => loads.includes(z)), 'each district was built on the way (the shaft over the Arrival too)', loads.join(', '));
check(unloads.includes('deep.marionette') && !S.loaded.includes('deep.marionette'), 'the districts left far behind were dropped again', `unloaded: ${unloads.join(', ')}; built now: ${S.loaded.join(', ')}`);
check(S.maxSliceMs < 120, 'building happened in slices (no single step longer than 120 ms on this software renderer)', `longest ${S.maxSliceMs} ms`);
const worst = res.frames.reduce((a, f) => ({ calls: Math.max(a.calls, f.calls), tris: Math.max(a.tris, f.tris) }), { calls: 0, tris: 0 });
check(res.frames.length >= 20 && worst.calls <= BUDGET.calls && worst.tris <= BUDGET.tris, `every view on the way within budget at q=${q} (${BUDGET.calls} calls, ${BUDGET.tris} triangles)`, `${res.frames.length} views, worst ${worst.calls} calls, ${worst.tris} triangles`);
for (const f of res.frames.filter((_, i) => i % 6 === 0)) console.log(`      at ${f.at.join(',')}  ${f.zone}  calls ${f.calls}  tris ${f.tris}  cells drawn ${f.drawn}  built: ${f.loaded.join(' ')}`);

// ------------------------------------------------------------------ 3. pictures from every bookmark
if (shotDir) {
  for (const zone of ['deep.shaft', 'deep.opera', 'deep.cabaret', 'deep.marionette']) {
    const marks = await ev((z) => window.__game.marks(z), zone);
    for (const m of marks) {
      const out = await ev(([z, mk]) => { const g = window.__game; g.mark(z, mk); g.step(3); g.game.post.snapAdapt = true; g.step(1); const i = g.info(), s = g.stats(); return { url: g.shot(), calls: i.calls, tris: i.tris, mean: s.mean, dark: s.dark }; }, [zone, m]);
      fs.writeFileSync(path.resolve(root, shotDir, `${zone}-${m}.png`), Buffer.from(out.url.split(',')[1], 'base64'));
      check(out.calls <= BUDGET.calls && out.tris <= BUDGET.tris, `bookmark ${zone} ${m} within budget`, `calls ${out.calls}  tris ${out.tris}  mean ${out.mean}  dark ${out.dark}%`);
    }
  }
}

check(logs.length === 0, 'console clean', logs.slice(0, 10).join('\n'));
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
