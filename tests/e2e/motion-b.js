// Browser test of things answering the player in the Great Hall (docs/motion-b.md): walking into
// things, paper in the air, water rings, floats drifting, the dust stirring, and what it costs.
//   node tests/e2e/motion-b.js [--port 8714] [--q medium] [--w 960] [--h 540] [--shots shots/motion-b]
// The run: walking into a chair tips it; walking into a crate barely moves it (leaning on longer
// does); a sheet of music dropped from 2 m flutters (falls slower than a bottle, travels
// sideways); wading makes rings that spread (the surface height round the player); a float drifts
// and turns; the dust near the player moves when walked through (in the shader, checked by its
// pixels); the JS time all this takes per frame; draw calls and triangles within the medium
// budget; no new shader programs; a clean console. Fails (exit code 1) on any broken step.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8714)), q = arg('q', 'medium'), shotDir = arg('shots', null);
const W = Number(arg('w', 960)), H = Number(arg('h', 540));
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const f2 = (a) => a.map((n) => n.toFixed(2)).join(', ');

const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 });
const T = (code, a) => page.evaluate(code, a);
const shot = async (name) => { if (!shotDir) return; const u = await T(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };

// helpers living in the page, and a meter on every piece of this work (JS time per frame)
await T(() => {
  const g = window.__game, G = g.game, P = G.play, ph = G.physics;
  const t = (window.__t = { sounds: [], ms: 0, frames: 0 });
  if (G.audio && G.audio.play) { const p0 = G.audio.play.bind(G.audio); G.audio.play = (n, o) => { t.sounds.push(n); return p0(n, o); }; }
  t.item = (id) => P.carryables.find((c) => c.id === id);
  t.body = (id) => t.item(id).body;
  t.at = (id) => t.body(id).pos.toArray();
  t.up = (id) => { const q = t.body(id).quat; return 1 - 2 * (q.x * q.x + q.z * q.z); };
  t.yaw = (id) => { const q = t.body(id).curQ; return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)); };
  const meter = (obj, name) => { const f = obj[name].bind(obj); obj[name] = (...a) => { const s = performance.now(); const r = f(...a); t.ms += performance.now() - s; return r; }; };
  meter(G.air, 'update'); meter(G.dust, 'update'); meter(G.water, '_laps'); meter(ph, '_after'); meter(ph.rigid, '_aero');
  // the whole frame of each, for scale (not counted in t.ms)
  t.whole = { physics: 0, water: 0 };
  const whole = (obj, name, key) => { const f = obj[name].bind(obj); obj[name] = (...a) => { const s = performance.now(); const r = f(...a); t.whole[key] += performance.now() - s; return r; }; };
  whole(ph, 'step', 'physics'); whole(G.water, 'update', 'water');
  const step0 = g.step.bind(g);
  g.step = (n = 1, dt) => { t.frames += n; return step0(n, dt); };
  // the surface's rings alone at (x, z): the height less the pool's own slow sway (water.waves())
  t.ring = (x, z) => { const w = G.water; return w.wavesAt('greatPool', x, z)[0] - 0.0015 * Math.sin(w.time * 0.9 + x * 1.3 + z * 0.7); };
  // the largest ring height in bands of distance round (x, z): [[radius, height]...]
  t.bands = (x, z) => [0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((r) => { let m = 0; for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; for (const d of [r - 0.2, r, r + 0.2]) m = Math.max(m, Math.abs(t.ring(x + Math.cos(a) * d, z + Math.sin(a) * d))); } return [r, m]; });
  // a small grab of the picture as it is drawn now (for the dust check)
  t.grab = () => { G.render(); const c = document.createElement('canvas'); c.width = 240; c.height = 135; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(G.canvas, 0, 0, 240, 135); return Array.from(x.getImageData(0, 0, 240, 135).data); };
});
check(await T(() => window.__game.physics) === 'rapier', 'the physics engine runs');
await T(() => __game.step(2));
// First a walk past every place the test goes, so that what the lamps' shadows and the views see
// there for the first time is drawn once before counting: the count below must then only change
// if something this test does (knocks, paper, rings, dust) needed a new shader program.
await T(() => {
  const g = __game; g.play();
  for (const [x, y, z, yaw] of [[5.15, 0, 14.72, -1.57], [-4.25, 0, 16.6, -1.57], [-1.2, 0, 19.5, -0.7], [-2, 0, 18, -1.57], [-3.5, -1.29, 11.2, 0], [3, 0, 13.5, 0]]) { g.teleport(x, y, z, yaw, 0); g.step(3); }
  for (const m of ['trio', 'cafe']) { g.mark('greatHall', m); g.step(2); }
});
const programs0 = await T(() => __game.info().programs);
const progNames = () => T(() => __game.game.renderer.info.programs.map((p) => `${p.name}#${p.id}`));
// what a program is, when it has no name: the uniforms its shaders declare
const progWhat = (ids) => T((ids) => {
  const r = __game.game.renderer, gl = r.getContext();
  return r.info.programs.filter((p) => ids.includes(`${p.name}#${p.id}`)).map((p) => gl.getAttachedShaders(p.program).map((sh) => (gl.getShaderSource(sh).match(/uniform [^;]+;/g) || []).slice(-6).join(' ')).join(' | '));
}, ids);
const names0 = await progNames();
const trace = [];
const mark = async (what) => trace.push(`${what}:${await T(() => __game.info().programs)}`);

// 0. the trio's corner, and the budget at medium from the bookmarks that see the new things
for (const m of ['trio', 'cafe']) {
  const info = await T((m) => { __game.mark('greatHall', m); __game.step(3); return __game.info(); }, m);
  check(info.calls <= 300 && info.tris <= 600000, `budget at the '${m}' bookmark`, `${info.calls} draw calls, ${info.tris} triangles`);
  await shot('00-' + m);
}

await mark('marks');
// 1. walk into a chair from the side: it tips over (chair 4, by table 2)
const ch = await T(() => {
  const g = __game; g.play();
  g.teleport(5.15, 0, 14.72, -Math.PI / 2, 0);     // west of chair 4, facing east
  g.step(2); g.key('KeyW', true); g.step(40); g.key('KeyW', false); g.step(90);
  return { up: __t.up('greatHall.chair4'), sounds: __t.sounds.slice() };
});
check(ch.up < 0.5, 'walking into a chair tips it over', `up ${ch.up.toFixed(2)}`);

await mark('chair');
// 2. walk into a crate standing alone: it barely moves; keep leaning and it gives way
const cr = await T(() => {
  const g = __game, ph = g.game.physics, b = __t.body('greatHall.crate5');
  ph.rigid.place(b, [-3.0, 0.2, 16.6], [0, 0, 0, 1]); g.step(30);
  const p0 = b.pos.clone();
  g.teleport(-4.25, 0, 16.6, -Math.PI / 2, 0);    // 1 m west of it, facing east
  g.step(2); g.key('KeyW', true); g.step(30); g.key('KeyW', false); g.step(30);
  const bump = b.pos.distanceTo(p0), upB = __t.up('greatHall.crate5');
  g.key('KeyW', true); g.step(150); g.key('KeyW', false); g.step(30);
  return { bump, upB, lean: b.pos.distanceTo(p0) };
});
check(cr.bump < 0.1 && cr.upB > 0.98, 'walking into a crate barely moves it', `${(cr.bump * 100).toFixed(1)} cm`);
check(cr.lean > 0.25, '...leaning on it for 2.5 s pushes it along', `${cr.lean.toFixed(2)} m`);

await mark('crate');
// 3. drop a sheet of music and a bottle from 2 m: the sheet flutters down, slower, sideways
// seen from above: the sheet's lit face against the mosaic (from below it is a dark sliver)
await T(() => { __game.look([-1.3, 2.7, 19.5], [0.3, 1.2, 17.5], 60); });
const drop = await T(() => {
  const g = __game, ph = g.game.physics;
  const s = __t.body('greatHall.music1'), b = __t.body('greatHall.bottle3');
  const q = [0.247, 0.159, 0.06, 0.954];          // tilted a little, as a page leaves a hand
  ph.rigid.place(s, [0.3, 2.0, 17.6], q); ph.rigid.place(b, [2.6, 2.0, 17.6], q);
  return true;
});
const track = { s: [], b: [] };
for (let i = 0; i < 150; i++) {
  const r = await T(() => { __game.step(1); return [__t.at('greatHall.music1'), __t.at('greatHall.bottle3')]; });
  track.s.push(r[0]); track.b.push(r[1]);
  if (i === 18 || i === 36) {
    await shot(`02-paper-falling-${i}`);
  }
}
const landT = (tr) => { const i = tr.findIndex((p) => p[1] < 0.15); return i < 0 ? Infinity : (i + 1) / 60; };
const side = Math.max(...track.s.map((p) => Math.hypot(p[0] - 0.3, p[2] - 17.6)));
check(drop && landT(track.s) > 1.5 * landT(track.b), 'a sheet dropped from 2 m falls slower than a bottle', `sheet ${landT(track.s).toFixed(2)} s, bottle ${landT(track.b).toFixed(2)} s`);
check(side > 0.12, '...and drifts sideways as it flutters', `${side.toFixed(2)} m`);
const paperSounds = await T(() => __t.sounds.filter((n) => /^paper/.test(n)));
check(paperSounds.length > 0, '...with paper sounds', paperSounds.join(' '));
await shot('03-paper-landed');

await mark('paper');
// 4. the dust: walking through the hall pushes puffs of air; specks near your path move (the
//    dust shader is drawn in its test colours so each speck shows; the same frame with the puffs
//    taken away must differ)
const dust = await T(() => {
  const g = __game, G = g.game;
  g.play(); g.teleport(-2, 0, 18, -Math.PI / 2, 0); g.step(2);
  g.key('KeyW', true); g.step(40); g.key('KeyW', false); g.step(1);
  const p = G.player.position, o = [0, 0, 0];
  let most = 0;
  for (let dx = -2; dx <= 0.5; dx += 0.25) for (const dy of [0.6, 1.0, 1.4]) for (const dz of [-0.3, 0, 0.3]) { G.air.offsetAt(p.x + dx, p.y + dy, p.z + dz, o); most = Math.max(most, Math.hypot(...o)); }
  const puffs = G.air.puffs.filter((x) => x.on).length, shared = G.dust.uniforms.uPuffA.value === G.air.uniforms.uPuffA.value;
  // the picture: from the player's eyes looking back along the path, every speck drawn
  g.look([p.x + 1.2, 1.4, p.z + 0.4], [p.x - 1.5, 1.1, p.z], 70);
  G.dust.uniforms.uDebug.value = 2;
  const a = __t.grab();
  const save = ['uPuffA', 'uPuffB', 'uPuffC'].map((k) => Float32Array.from(G.air.uniforms[k].value));
  for (const k of ['uPuffA', 'uPuffB', 'uPuffC']) G.air.uniforms[k].value.fill(0);
  const b = __t.grab();
  ['uPuffA', 'uPuffB', 'uPuffC'].forEach((k, i) => G.air.uniforms[k].value.set(save[i]));
  G.dust.uniforms.uDebug.value = 0;
  let diff = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i + 1] - b[i + 1]) > 40) diff++;
  return { most, puffs, shared, diff };
});
check(dust.puffs > 0 && dust.shared, 'walking pushes puffs of air (shared with the dust shader)', `${dust.puffs} puffs`);
check(dust.most > 0.05, 'dust near the path has moved', `up to ${(dust.most * 100).toFixed(0)} cm`);
check(dust.diff > 20, 'the dust shader moves the specks (pixels with and without the puffs)', `${dust.diff} pixels differ`);

await mark('dust');
// 5. wade in the shallow end: rings round the player, spreading
const wade = await T(() => {
  const g = __game, G = g.game; g.play();
  g.teleport(-3.5, -1.29, 11.2, 0, 0); g.step(30);
  g.key('KeyW', true); g.step(50); g.key('KeyW', false); g.step(2);
  const p = G.player.position.clone(), st = G.player.motor ? G.player.motor.state : null;
  const now = __t.bands(p.x, p.z);
  g.step(60);
  const later = __t.bands(p.x, p.z);
  return { p: p.toArray(), st, now, later, grid: G.water.sim ? G.water.sim.body && G.water.sim.body.id : null };
});
const peakR = (b) => b.reduce((m, x) => (x[1] > m[1] ? x : m), [0, 0]);
const pn = peakR(wade.now), pl = peakR(wade.later);
check(pn[1] > 0.0004, 'wading makes rings round the player', `highest ${(pn[1] * 1000).toFixed(2)} mm at ${pn[0]} m (${wade.st}, at ${f2(wade.p)})`);
check(pl[0] > pn[0] || wade.later[wade.later.length - 1][1] > wade.now[wade.now.length - 1][1], '...that spread outward', `a second later: highest at ${pl[0]} m; at 3.5 m ${(wade.now[6][1] * 1000).toFixed(2)} -> ${(wade.later[6][1] * 1000).toFixed(2)} mm`);
check(wade.grid === 'greatPool', 'the ripple grid is on this pool (the shader draws the rings)', String(wade.grid));
// a picture of the rings round the player: from the eyes, looking down at the water ahead
await T(() => { const g = __game, p = g.game.player.position; g.key('KeyW', true); g.step(30); g.key('KeyW', false); g.step(1); g.look([p.x - 0.3, p.y + 1.62, p.z + 1.6], [p.x, -0.6, p.z - 0.6], 70); g.step(1); });
await shot('04-ripples-round-player');

await mark('wade');
// 6. a float drifts and turns (the lifebuoy, and the sheet of music out on the pool)
const fl0 = await T(() => ({ b: __t.at('greatHall.lifebuoy'), by: __t.yaw('greatHall.lifebuoy'), m: __t.at('greatHall.music3') }));
await T(() => { __game.look([3, 1.4, 13.5], [2.6, -0.6, 8.2], 60); __game.step(600); });
const fl1 = await T(() => ({ b: __t.at('greatHall.lifebuoy'), by: __t.yaw('greatHall.lifebuoy'), m: __t.at('greatHall.music3'), level: __game.game.water.getLevel('greatPool') }));
const db = Math.hypot(fl1.b[0] - fl0.b[0], fl1.b[2] - fl0.b[2]), dm = Math.hypot(fl1.m[0] - fl0.m[0], fl1.m[2] - fl0.m[2]);
let turn = fl1.by - fl0.by; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
check(db > 0.05 && db < 4 && Math.abs(fl1.b[1] - fl1.level) < 0.1, 'the lifebuoy drifts on the surface', `${db.toFixed(2)} m in 10 s`);
check(Math.abs(turn) > 0.02, '...and turns gently', `${turn.toFixed(2)} rad`);
check(dm > 0.05 && Math.abs(fl1.m[1] - fl1.level) < 0.05, 'the sheet of music on the pool floats and drifts', `${dm.toFixed(2)} m`);
await shot('05-floats');

await mark('floats');
// 7. what it all cost, per frame, in JavaScript (air, dust, paper air, wakes and paper sounds, laps)
const cost = await T(() => ({ ms: __t.ms, frames: __t.frames, phys: __t.whole.physics, water: __t.whole.water }));
const per = cost.ms / cost.frames;
check(per < 1.0, 'JS time per frame for all of this', `${per.toFixed(3)} ms (over ${cost.frames} frames; whole physics ${(cost.phys / cost.frames).toFixed(2)} ms, whole water ${(cost.water / cost.frames).toFixed(2)} ms)`);
const programs1 = await T(() => __game.info().programs);
const fresh = (await progNames()).filter((n) => !names0.includes(n));
check(programs1 === programs0, 'no new shader programs were needed', `${programs0} -> ${programs1} ${fresh.join(' ')} (${trace.join(' ')})${fresh.length ? ' ' + (await progWhat(fresh)).join(' ;; ') : ''}`);
const awake = await T(() => __game.game.physics.awake());
check(awake <= 40, 'at most 40 things move at once', String(awake));

for (const l of logs.slice(0, 20)) console.log(l.slice(0, 600));
check(!logs.length, 'console clean', logs.length + ' errors or warnings');
console.log(`\n${failed ? failed + ' FAILED' : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
