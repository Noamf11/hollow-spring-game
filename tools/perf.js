// What one frame costs, counted in the numbers that decide speed on a real graphics card.
//
// This machine draws without a graphics card (SwiftShader), so its frame times say little about a
// player's laptop. What does carry over is the work itself: how many pictures are drawn per frame
// (the scene, shadow maps, probes, reflections, each post effect), how many pixels they cover,
// how many draw calls and triangles all of them add up to, how many real lights every lit shader
// loops over, how many shaders are compiled and textures uploaded (each one a stall), and how
// long the game's own JavaScript takes per frame. This tool prints those, so a change can be
// judged before and after.
//
//   node tools/perf.js --zone greatHall --q medium --marks all --port 8601
//   node tools/perf.js --zone kursaal --q medium --root /path/to/other/checkout --port 8602
//   node tools/perf.js --zone kursaal --q medium --startup 30 --fps 30 --w 480 --h 270 --dpr 1
//
// --w/--h/--dpr: the window, in CSS pixels, and the screen's pixel ratio. The default 1470x956 at
//   2 is a 13-inch Apple Silicon laptop with a retina screen; the game decides its own render size
//   from these (quality.js: scale and maxDpr), exactly as it would there.
// --startup S: instead of bookmarks, play S seconds from the moment the game is ready, moving the
//   camera through every bookmark of the zone the way a player looks around, and report the work
//   of every frame (shaders compiled, textures uploaded, bounce-light probes drawn). Stalls show
//   up here: one frame with many compiles is a frame the player sees freeze. --raytrace still plays
//   with ray tracing "when still" (the tracing itself only counted, its JavaScript run for real).
// --root DIR: serve another checkout (e.g. a branch's files), measured read-only.
// --extra 'a=1&b=2': more address switches; --json FILE: write every number as JSON as well.
// --rt: also time the ray tracer's first preparation (the freeze when the player first stands still).
// --rtframe: the ray tracer's default mode as the player meets it: its JavaScript while moving, and
//   what it draws per frame once the view stands still.
// --gi: one frame of a live bounce-light re-bake (what switching lamps starts in a zone without a bake).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const flag = (name) => process.argv.includes('--' + name);
const root = path.resolve(arg('root', here));
const q = arg('q', 'medium'), zone = arg('zone', 'greatHall'), marks = arg('marks', 'all');
const W = Number(arg('w', 1470)), H = Number(arg('h', 956)), DPR = Number(arg('dpr', 2));
const port = Number(arg('port', 8601)), startup = Number(arg('startup', 0)), fps = Number(arg('fps', 60));
const extra = arg('extra', ''), jsonOut = arg('json', null);

// ---- counting inside the page --------------------------------------------------------------------
// Installed before the game loads: every WebGL call that matters is counted where it happens, so
// nothing the game or three.js does can slip past (draws inside shadow maps and probes included).
function glHooks() {
  const P = (window.__perfGL = { draws: 0, tris: 0, compiles: 0, links: 0, uploads: 0, upPx: 0, mips: 0, reads: 0, syncs: 0, lost: 0 });
  // a lost picture (the graphics process gave up) would make every later frame cost nothing: say so
  window.addEventListener('webglcontextlost', () => { P.lost++; console.error('perf: the WebGL context was lost at ' + (performance.now() / 1000).toFixed(1) + ' s'); }, true);
  window.addEventListener('webglcontextrestored', () => console.error('perf: the WebGL context came back at ' + (performance.now() / 1000).toFixed(1) + ' s'), true);
  const tri = (mode, count, inst) => {
    P.draws++;
    const n = inst === undefined ? 1 : inst;
    if (mode === 4) P.tris += Math.floor(count / 3) * n; else if (mode === 5 || mode === 6) P.tris += Math.max(0, count - 2) * n;
  };
  const size = (s) => (s ? (s.width || s.videoWidth || s.displayWidth || 0) * (s.height || s.videoHeight || s.displayHeight || 0) : 0);
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!C) continue;
    const p = C.prototype;
    const wrap = (name, f) => { const o = p[name]; if (typeof o !== 'function') return; p[name] = function (...a) { f(a); return o.apply(this, a); }; };
    wrap('drawArrays', (a) => tri(a[0], a[2]));
    wrap('drawElements', (a) => tri(a[0], a[1]));
    wrap('drawArraysInstanced', (a) => tri(a[0], a[2], a[3]));
    wrap('drawElementsInstanced', (a) => tri(a[0], a[1], a[4]));
    wrap('drawRangeElements', (a) => tri(a[0], a[3]));
    // Software drawing falls far behind a long synchronous loop (the bounce-light bake at loading
    // draws tens of thousands of probe pictures), and every command not yet drawn waits in memory:
    // enough to take the browser's graphics process past this machine's memory. Waiting for it to
    // catch up now and then keeps that bounded; it changes none of the counts. (Not counted as a
    // sync below: the game did not ask for it.)
    let binds = 0;
    const oBind = p.bindFramebuffer, oFinish = p.finish;
    if (oBind) p.bindFramebuffer = function (...a) { if (++binds % 300 === 0) oFinish.call(this); return oBind.apply(this, a); };
    wrap('compileShader', () => P.compiles++);
    wrap('linkProgram', () => P.links++);
    wrap('texImage2D', (a) => { P.uploads++; P.upPx += typeof a[3] === 'number' && a.length >= 8 ? a[3] * a[4] : size(a[5]); });
    wrap('texSubImage2D', (a) => { P.uploads++; P.upPx += typeof a[4] === 'number' && a.length >= 8 ? a[4] * a[5] : size(a[6]); });
    wrap('texImage3D', (a) => { P.uploads++; P.upPx += a[3] * a[4] * a[5]; });
    wrap('texSubImage3D', (a) => { P.uploads++; P.upPx += a[5] * a[6] * a[7]; });
    wrap('compressedTexImage2D', (a) => { P.uploads++; P.upPx += a[3] * a[4]; });
    wrap('generateMipmap', () => P.mips++);
    wrap('readPixels', () => P.reads++);
    // calls that make the page wait for the graphics card to catch up
    wrap('getProgramParameter', () => P.syncs++);
    wrap('getShaderParameter', () => P.syncs++);
    wrap('clientWaitSync', () => P.syncs++);
    wrap('finish', () => P.syncs++);
  }
}

// After the game is ready: labels for every picture drawn, per frame.
function perfInstall() {
  const G = window.__game, g = G.game, R = g.renderer, P = window.__perfGL;
  const names = new Map();
  for (const k of Object.keys(g.post)) { const v = g.post[k]; if (v && v.isShaderMaterial) names.set(v, k.replace(/^m/, '')); }
  const stack = [], open = [];
  let rec = null;
  const enter = () => open.push({ d: P.draws, t: P.tris, nd: 0, nt: 0 });
  const leave = (label, px, size) => {
    const f = open.pop(), d = P.draws - f.d, t = P.tris - f.t;
    if (open.length) { open[open.length - 1].nd += d; open[open.length - 1].nt += t; }
    if (rec) rec.passes.push({ label, px, size, calls: d - f.nd, tris: t - f.nt });
  };
  const label = (obj, key, text) => {
    if (!obj || typeof obj[key] !== 'function') return;
    const o = obj[key];
    obj[key] = function (...a) { stack.push(text); try { return o.apply(this, a); } finally { stack.pop(); } };
  };
  label(g.gi, '_bake', 'bounce-light probes');
  label(g.envProbe, 'capture', 'reflection cube');
  if (g.water && g.water.mirror) label(g.water.mirror, 'render', 'pool mirror');
  label(g.raytrace, 'frame', 'ray tracer');
  const oRender = R.render;
  R.render = function (scene, camera) {
    const rt = R.getRenderTarget();
    const w = rt ? rt.width : R.domElement.width, h = rt ? rt.height : R.domElement.height;
    let l;
    if (scene === g.post.scn) l = 'post ' + (names.get(g.post.quad.material) || '?');
    else if (stack.length) l = stack[stack.length - 1];
    else if (scene === g.scene && camera === g.camera) {
      const m = camera.layers.mask;
      l = m & 1 ? 'scene' : m === 2 ? 'scene: water' : m === 4 ? 'scene: layer 2 (see-through)' : 'scene: layers ' + m;
    } else l = (scene.name || scene.type) + ' / ' + (camera.name || camera.type);
    enter();
    try { return oRender.call(this, scene, camera); } finally { leave(l, w * h, w + 'x' + h); }
  };
  const SM = R.shadowMap, oShadow = SM.render;
  SM.render = function (lights, scene, camera) {
    if (SM.enabled === false || (SM.autoUpdate === false && SM.needsUpdate === false) || !lights.length) return oShadow.call(this, lights, scene, camera);
    const up = lights.filter((x) => x.shadow && (x.shadow.autoUpdate || x.shadow.needsUpdate));
    if (!up.length) return oShadow.call(this, lights, scene, camera);
    const px = up.reduce((s, x) => s + x.shadow.mapSize.x * x.shadow.mapSize.y * (x.isPointLight ? 6 : 1), 0);
    enter();
    try { return oShadow.call(this, lights, scene, camera); } finally { leave('shadow map: ' + up.map((x) => x.name || x.type).join(' + '), px, up.map((x) => x.shadow.mapSize.x).join('+')); }
  };
  // the game's JavaScript per part (each part's own update), to see which one costs
  const parts = {};
  const timed = (obj, key, name) => {
    if (!obj || typeof obj[key] !== 'function') return;
    const o = obj[key];
    obj[key] = function (...a) { const t = performance.now(); try { return o.apply(this, a); } finally { parts[name] = (parts[name] || 0) + performance.now() - t; } };
  };
  for (const k of ['net', 'player', 'world', 'play', 'hide', 'attendant', 'water', 'lamps', 'env', 'lightmaps', 'gi', 'audio', 'ui', 'systems', 'physics', 'shadows']) timed(g[k], 'update', k);
  timed(g.dust, 'update', 'dust'); timed(g.raytrace, 'frame', 'raytrace'); timed(g.post, 'render', 'post+scene (submit)');
  const oUpdate = g.update, oFrame = g.render;
  g.update = function (dt) { const t = performance.now(); try { return oUpdate.call(this, dt); } finally { if (rec) rec.upd += performance.now() - t; } };
  g.render = function () { const t = performance.now(); try { return oFrame.call(this); } finally { if (rec) rec.ren += performance.now() - t; } };

  const glKeys = ['draws', 'tris', 'compiles', 'links', 'uploads', 'upPx', 'mips', 'reads', 'syncs'];
  const lights = () => {
    const c = { point: 0, spot: 0, dir: 0, hemi: 0, grids: 0, shadowed: 0 };
    g.scene.traverseVisible((o) => {
      if (o.isPointLight) c.point++; else if (o.isSpotLight) c.spot++; else if (o.isDirectionalLight) c.dir++; else if (o.isHemisphereLight) c.hemi++;
      if (o.isLight && o.castShadow) c.shadowed++;
      if (/LightProbeGrid/.test(o.constructor && o.constructor.name)) c.grids++;
    });
    return c;
  };
  window.__perf = {
    begin() { for (const k in parts) delete parts[k]; rec = { passes: [], upd: 0, ren: 0, gl: Object.fromEntries(glKeys.map((k) => [k, P[k]])) }; },
    parts() { return Object.fromEntries(Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +v.toFixed(3)])); },
    end() {
      const r = rec; rec = null;
      const gl = Object.fromEntries(glKeys.map((k) => [k, P[k] - r.gl[k]]));
      // passes of the same kind and size drawn several times (6 cube faces, many probes) as one row
      const rows = new Map();
      for (const p of r.passes) {
        const k = p.label + '|' + p.size;
        const e = rows.get(k) || { label: p.label, size: p.size, n: 0, px: 0, calls: 0, tris: 0 };
        e.n++; e.px += p.px; e.calls += p.calls; e.tris += p.tris; rows.set(k, e);
      }
      return { passes: r.passes.length, rows: [...rows.values()], px: r.passes.reduce((s, p) => s + p.px, 0), upd: r.upd, ren: r.ren, gl,
        programs: R.info.programs ? R.info.programs.length : 0, gi: g.gi && g.gi.job ? `${g.gi.job.pass}:${g.gi.job.next}` : (g.gi && g.gi.pending.size ? 'pending' : '') };
    },
    lights,
    status() {
      return { canvas: [R.domElement.width, R.domElement.height], baked: !!(g.lightmaps && g.lightmaps.active),
        bakedZones: g.lightmaps && g.lightmaps.zones ? [...g.lightmaps.zones.keys()] : [], liveGI: !!(g.gi && g.gi.enabled),
        grids: g.gi ? [...g.gi.grids.entries()].map(([n, e]) => `${n}:${e.fixed ? 'baked' : 'live'}${e.total ? '(' + e.total + ')' : ''}`) : [],
        programs: R.info.programs ? R.info.programs.length : 0, textures: R.info.memory.textures, parallelCompile: R.extensions.has('KHR_parallel_shader_compile'),
        q: g.Q, timings: g.timings || null };
    },
  };
  return true;
}

// ---- the run -------------------------------------------------------------------------------------
const server = spawn(process.execPath, [path.join(here, 'tools/serve.js'), String(port), root], { stdio: 'ignore' });
let browser = null;
const finish = async (code) => { try { if (browser) await browser.close(); } catch (e) { /* closing anyway */ } server.kill(); process.exit(code); };
process.on('SIGINT', () => finish(130));
await new Promise((r) => setTimeout(r, 400));

browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
const page = await ctx.newPage();
await page.addInitScript(glHooks);
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|ReadPixels/.test(t)) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
// warm=1: the loading warm-up the real game does (tests skip it); --nowarm measures without it
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}${flag('nowarm') ? '' : '&warm=1'}${extra ? '&' + extra : ''}`);
try { await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 }); } catch (e) { console.log('TIMEOUT waiting for the game'); }
const ok = await page.evaluate(() => !!(window.__game && window.__game.ready));
if (!ok) { for (const l of logs.slice(0, 30)) console.log(l.slice(0, 800)); await finish(1); }
await page.evaluate(perfInstall);
const st = await page.evaluate(() => window.__perf.status());
const loadGL = await page.evaluate(() => ({ ...window.__perfGL }));
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s · q=${q} · window ${W}x${H} at ${DPR}x · drawn at ${st.canvas.join('x')} · baked light ${st.baked ? 'ON for ' + st.bakedZones.join(',') : 'off'} · grids ${st.grids.join(' ')}`);
console.log(`while loading: ${loadGL.links} shaders linked, ${loadGL.uploads} texture uploads (${(loadGL.upPx / 1e6).toFixed(1)} Mpx), ${loadGL.mips} mip builds, parallel shader compile ${st.parallelCompile ? 'yes' : 'no'}${st.timings ? ' · ' + JSON.stringify(st.timings) : ''}`);
const out = { q, zone, W, H, DPR, status: st, load: loadGL, marks: [], startup: null };
const f1 = (v) => (v / 1e6).toFixed(2), k = (v) => (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : String(v));
const pad = (s, n) => String(s).padEnd(n), lpad = (s, n) => String(s).padStart(n);

if (!startup) {
  const list = marks === 'all' ? await page.evaluate((z) => window.__game.marks(z), zone) : marks.split(',');
  console.log('\n' + pad('mark', 12) + lpad('passes', 7) + lpad('Mpx', 8) + lpad('calls', 7) + lpad('tris', 9) + lpad('lights', 26) + lpad('update ms', 11) + lpad('render JS ms', 14) + lpad('compiles', 10) + lpad('uploads', 9));
  let detail = null;
  for (const m of list) {
    const r = await page.evaluate(([z, mk]) => {
      const G = window.__game, g = G.game;
      G.mark(z, mk);
      for (let i = 0; i < 4; i++) { g.update(1 / 60); g.render(); }   // settle: first sight compiles, exposure, shadow
      window.__perf.begin(); g.update(1 / 60); g.render(); const f = window.__perf.end();
      // the game's own JavaScript per frame, without drawing: the middle of 15 tries
      const ts = [];
      window.__perf.begin();
      for (let i = 0; i < 15; i++) { const t = performance.now(); g.update(1 / 60); ts.push(performance.now() - t); }
      f.parts = Object.fromEntries(Object.entries(window.__perf.parts()).slice(0, 4).map(([k, v]) => [k, +(v / 15).toFixed(2)]));
      window.__perf.end();
      ts.sort((a, b) => a - b); f.updMed = ts[7];
      f.lights = window.__perf.lights();
      return f;
    }, [zone, m]);
    const L = r.lights;
    const lt = `${L.point}pt ${L.spot}spot ${L.dir}dir ${L.hemi}hemi ${L.grids}grid`;
    console.log(pad(m, 12) + lpad(r.passes, 7) + lpad(f1(r.px), 8) + lpad(r.gl.draws, 7) + lpad(k(r.gl.tris), 9) + lpad(lt, 26) + lpad(r.updMed.toFixed(2), 11) + lpad(r.ren.toFixed(0), 14) + lpad(r.gl.links, 10) + lpad(r.gl.uploads, 9));
    out.marks.push({ mark: m, ...r });
    if (!detail) detail = r;
  }
  if (detail) {
    console.log(`\nper pass (${out.marks[0].mark}):`);
    console.log(pad('pass', 44) + lpad('times', 6) + lpad('size', 11) + lpad('Mpx', 7) + lpad('calls', 7) + lpad('tris', 9));
    for (const e of detail.rows) console.log(pad(e.label, 44) + lpad(e.n, 6) + lpad(e.size, 11) + lpad(f1(e.px), 7) + lpad(e.calls, 7) + lpad(k(e.tris), 9));
  }
  const avgParts = {};
  for (const m of out.marks) for (const [k2, v] of Object.entries(m.parts || {})) avgParts[k2] = (avgParts[k2] || 0) + v / out.marks.length;
  console.log('\nJavaScript per frame by part (average over the bookmarks, ms): ' + Object.entries(avgParts).sort((a, b) => b[1] - a[1]).map(([k2, v]) => `${k2} ${v.toFixed(2)}`).join(', '));
  if (flag('gi')) {
    // A re-bake of the live bounce light (what switching lamps starts): one frame of it.
    const r = await page.evaluate((z) => {
      const g = window.__game.game;
      if (!g.gi.enabled || !g.gi.grids.get(z) || g.gi.grids.get(z).fixed) return null;
      g.gi.request(z);
      g.update(1 / 60); g.render();   // the job starts
      const out = [];
      for (let i = 0; i < 3; i++) {
        window.__perf.begin(); g.update(1 / 60); g.render(); const f = window.__perf.end();
        f.parts = window.__perf.parts();
        out.push({ rows: f.rows.filter((x) => x.label === 'bounce-light probes'), calls: f.gl.draws, tris: f.gl.tris, giMs: f.parts.gi || 0, upd: f.upd });
      }
      g.gi.job = null; g.gi.pending.clear();
      return out;
    }, zone);
    if (!r) console.log('\nbounce light: no live grid in ' + zone);
    else for (const f of r) console.log(`\nbounce-light re-bake frame: ${f.rows.map((x) => `${x.n} probe pictures (${x.size}), ${x.calls} calls, ${k(x.tris)} tris`).join('; ')} · frame total ${f.calls} calls, ${k(f.tris)} tris · its JavaScript ${f.giMs.toFixed(1)} ms`);
    out.gi = r;
  }
  if (flag('rtframe')) {
    // The ray tracer in its default mode ("when still"), as a player meets it: moving, then still.
    const r = await page.evaluate(async (z) => {
      const G = window.__game, g = G.game, t = g.raytrace, ms = G.marks(z), m = g.world.zones.get(z).marks[ms[0]];
      t.isSoftware = () => false;            // this machine has no graphics card; measure anyway
      g.settings.raytrace = 'still'; g.settings.rtAuto = false; g.started = true; g.paused = false;
      const res = { moving: [], still: [] };
      const t0 = performance.now(); await t.prepare(); res.prepareMs = performance.now() - t0;
      // where a stop's time goes: the steps of starting the traced picture over
      const steps = {};
      const step = (obj, key, name) => { const o = obj[key]; obj[key] = function (...a) { const s0 = performance.now(); try { return o.apply(this, a); } finally { steps[name] = (steps[name] || 0) + performance.now() - s0; } }; };
      step(t, '_restart', 'restart'); step(t.rts, 'sync', 'room copy sync'); step(t, '_generate', 'merge+tree'); step(t, '_upload', 'upload'); step(t, '_lights', 'lights'); step(t, '_captureSky', 'sky');
      res.stops = [];
      for (let cycle = 0; cycle < 3; cycle++) {
        for (let i = 0; i < 10; i++) {
          G.look([m.pos[0] + (cycle * 10 + i) * 0.05, m.pos[1], m.pos[2]], m.look);
          window.__perf.begin(); g.update(1 / 60); g.render(); window.__perf.end();
          res.moving.push(window.__perf.parts().raytrace || 0);
        }
        for (const k2 in steps) delete steps[k2];
        let worst = 0;
        for (let i = 0; i < 20; i++) {
          window.__perf.begin(); g.update(1 / 60); g.render(); const f = window.__perf.end();
          const tr = f.rows.filter((x) => x.label === 'ray tracer'), ms2 = window.__perf.parts().raytrace || 0;
          worst = Math.max(worst, ms2);
          if (cycle === 0) res.still.push({ ms: ms2, passes: tr.reduce((s, x) => s + x.n, 0), px: tr.reduce((s, x) => s + x.px, 0), samples: t.samples, perFrame: t.perFrame });
        }
        res.stops.push({ worst, steps: Object.fromEntries(Object.entries(steps).map(([a, b]) => [a, Math.round(b)])) });
      }
      g.settings.raytrace = 'off'; g.started = false; t.frame(1 / 60);
      return res;
    }, zone);
    const mv = r.moving.slice(2).sort((a, b) => a - b);
    console.log(`\nray tracer "when still": preparing ${r.prepareMs.toFixed(0)} ms (one freeze) · while moving ${mv[Math.floor(mv.length / 2)].toFixed(2)} ms of JavaScript per frame (max ${mv[mv.length - 1].toFixed(1)})`);
    for (const [i, x] of r.stops.entries()) console.log(`  stop ${i + 1}: worst frame ${x.worst.toFixed(0)} ms of JavaScript; ${JSON.stringify(x.steps)}`);
    console.log('  standing still, per frame (JS ms / traced pictures / Mpx / samples / tiles allowed): ' + r.still.map((x) => `${x.ms.toFixed(0)}/${x.passes}/${(x.px / 1e6).toFixed(2)}/${x.samples}/${x.perFrame}`).join(' '));
    out.rtframe = r;
  }
  if (flag('rt')) {
    const r = await page.evaluate(async () => { const t = performance.now(); const x = await window.__game.raytrace({ samples: 1, scale: 0.25 }); const ms = performance.now() - t; window.__game.raytrace(false); return { ms, x }; });
    console.log(`\nray tracer, first preparation: ${r.x && r.x.buildMs} ms of building (whole call ${r.ms.toFixed(0)} ms), ${r.x && r.x.tris} triangles, ${r.x && r.x.materials} materials`);
    out.raytrace = r;
  }
} else {
  // A player's first seconds: every bookmark of the zone in turn, the camera gliding from one to
  // the next and turning once around at each (so everything in the zone comes into view once).
  const frames = Math.round(startup * fps);
  const res = await page.evaluate(async ([z, n, dt, rtMode]) => {
    const G = window.__game, g = G.game, ms = G.marks(z), zz = g.world.zones.get(z);
    // --raytrace still: play as a player whose ray tracing is "when still" (the old default). The
    // game's JavaScript for it runs for real; the tracing itself is only counted (this machine
    // would take seconds per traced picture), so the numbers show the freezes, not the tracing.
    let traced = 0;
    if (rtMode) {
      const t = g.raytrace;
      t.isSoftware = () => false;
      g.settings.raytrace = rtMode; g.settings.rtAuto = false; g.started = true; g.paused = false;
      const oPrep = t.prepare.bind(t);
      t.prepare = function () { const p = oPrep(); p.then(() => { if (t.pt) t.pt.update = () => { traced++; }; }); return p; };
    }
    const pts = ms.map((m) => zz.marks[m]);
    const per = Math.max(2, Math.floor(n / pts.length));
    const rows = [];
    const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    G.mark(z, ms[0]);
    for (let i = 0; i < n; i++) {
      const s = Math.min(pts.length - 1, Math.floor(i / per)), t = (i % per) / per, a = pts[s], b = pts[Math.min(pts.length - 1, s + 1)];
      // first half: turn around once on the spot; second half: glide to the next bookmark
      // turn around once on the spot, stand still a moment (looking), then glide to the next one
      let pos, look;
      if (t < 0.45) {
        const ang = t / 0.45 * Math.PI * 2, dx = a.look[0] - a.pos[0], dz = a.look[2] - a.pos[2];
        pos = a.pos; look = [a.pos[0] + dx * Math.cos(ang) - dz * Math.sin(ang), a.look[1], a.pos[2] + dx * Math.sin(ang) + dz * Math.cos(ang)];
      } else if (t < 0.65) { pos = a.pos; look = a.look; }
      else { const u = (t - 0.65) / 0.35; pos = lerp(a.pos, b.pos, u); look = lerp(a.look, b.look, u); }
      G.look(pos, look);
      const tr0 = traced, w0 = performance.now();
      window.__perf.begin(); g.update(dt); g.render(); const parts = window.__perf.parts(); const f = window.__perf.end();
      // the ray tracer's room copy starts inside a frame and finishes right after it, before the
      // next one can be shown: it counts as this frame's time
      if (rtMode && g.raytrace.state === 'loading' && g.raytrace._ready) { await g.raytrace._ready; parts.raytrace = (parts.raytrace || 0) + performance.now() - w0 - f.upd - f.ren; f.ren = performance.now() - w0 - f.upd; }
      const gi = f.rows.filter((r) => r.label === 'bounce-light probes').reduce((s, r) => s + r.n, 0);
      const env = f.rows.filter((r) => r.label === 'reflection cube').reduce((s, r) => s + r.n, 0);
      const shadow = f.rows.filter((r) => r.label.startsWith('shadow')).reduce((s, r) => s + r.calls, 0);
      rows.push({ i, passes: f.passes, px: f.px, calls: f.gl.draws, tris: f.gl.tris, links: f.gl.links, uploads: f.gl.uploads, upPx: f.gl.upPx, mips: f.gl.mips, syncs: f.gl.syncs, reads: f.gl.reads,
        giRenders: gi, envRenders: env, shadowCalls: shadow, upd: +f.upd.toFixed(2), ren: +f.ren.toFixed(1), gi: f.gi, programs: f.programs,
        rtMs: +(parts.raytrace || 0).toFixed(1), traced: traced - tr0, js: +(f.upd + f.ren).toFixed(1) });
      if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));   // let the page breathe
    }
    return rows;
  }, [zone, frames, 1 / fps, arg('raytrace', null)]);
  out.startup = res;
  const sec = new Map();
  for (const r of res) {
    const s = Math.floor(r.i / fps);
    const e = sec.get(s) || { s, frames: 0, links: 0, uploads: 0, upPx: 0, mips: 0, giRenders: 0, envRenders: 0, maxCalls: 0, sumCalls: 0, sumPx: 0, maxUpd: 0, sumUpd: 0, stallFrames: 0, maxJs: 0, traced: 0 };
    e.maxJs = Math.max(e.maxJs, r.js); e.traced += r.traced;
    e.frames++; e.links += r.links; e.uploads += r.uploads; e.upPx += r.upPx; e.mips += r.mips; e.giRenders += r.giRenders; e.envRenders += r.envRenders;
    e.maxCalls = Math.max(e.maxCalls, r.calls); e.sumCalls += r.calls; e.sumPx += r.px; e.maxUpd = Math.max(e.maxUpd, r.upd); e.sumUpd += r.upd;
    if (r.links > 0 || r.upPx > 1e6 || r.envRenders > 0 || r.js > 100) e.stallFrames++;
    sec.set(s, e);
  }
  console.log(`\nfirst ${startup} s after ready, ${fps} frames a second (${res.length} frames), camera through every bookmark of ${zone}:`);
  console.log(lpad('sec', 4) + lpad('shaders', 9) + lpad('uploads', 9) + lpad('upl Mpx', 9) + lpad('mips', 6) + lpad('probe draws', 13) + lpad('refl.cube', 11) + lpad('calls avg/max', 15) + lpad('Mpx/frame', 11) + lpad('update ms avg/max', 19) + lpad('worst JS ms', 13) + lpad('traced', 8) + lpad('frames w/ stall', 17));
  for (const e of sec.values()) console.log(lpad(e.s, 4) + lpad(e.links, 9) + lpad(e.uploads, 9) + lpad(f1(e.upPx), 9) + lpad(e.mips, 6) + lpad(e.giRenders, 13) + lpad(e.envRenders, 11) + lpad(`${Math.round(e.sumCalls / e.frames)}/${e.maxCalls}`, 15) + lpad(f1(e.sumPx / e.frames), 11) + lpad(`${(e.sumUpd / e.frames).toFixed(2)}/${e.maxUpd.toFixed(1)}`, 19) + lpad(e.maxJs.toFixed(0), 13) + lpad(e.traced, 8) + lpad(e.stallFrames, 17));
  const tot = res.reduce((s, r) => ({ links: s.links + r.links, uploads: s.uploads + r.uploads, upPx: s.upPx + r.upPx, gi: s.gi + r.giRenders, env: s.env + r.envRenders, mips: s.mips + r.mips }), { links: 0, uploads: 0, upPx: 0, gi: 0, env: 0, mips: 0 });
  console.log(`total: ${tot.links} shader programs built while playing, ${tot.uploads} texture uploads (${f1(tot.upPx)} Mpx), ${tot.gi} probe pictures, ${tot.env} reflection-cube pictures, ${tot.mips} mip builds`);
  const worst = [...res].sort((a, b) => (b.links * 50 + b.upPx / 1e5 + b.giRenders * 0.2 + b.envRenders * 3) - (a.links * 50 + a.upPx / 1e5 + a.giRenders * 0.2 + a.envRenders * 3)).slice(0, 8);
  console.log('heaviest frames: ' + worst.map((r) => `#${r.i} (${r.links} shaders, ${r.uploads} uploads ${f1(r.upPx)} Mpx, ${r.giRenders} probe draws)`).join(' · '));
  const slow = res.filter((r) => r.js > 100);
  console.log(`frames whose JavaScript took over 100 ms (a visible freeze): ${slow.length}${slow.length ? ' — ' + slow.slice(0, 12).map((r) => `#${r.i} ${r.js.toFixed(0)} ms${r.rtMs > 50 ? ' (ray tracer ' + r.rtMs.toFixed(0) + ')' : ''}`).join(', ') : ''}`);
}
out.logs = logs.slice(0, 200);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));
const lost = await page.evaluate(() => window.__perfGL.lost).catch(() => -1);
if (lost) console.log(`WARNING: the WebGL context was lost ${lost} time(s): numbers after that are not real`);
const bad = [...new Set(logs.filter((l) => /^\[(error|warning|pageerror)\]/.test(l)))];
for (const l of bad.slice(0, 20)) console.log(l.slice(0, 600));
await finish(0);
