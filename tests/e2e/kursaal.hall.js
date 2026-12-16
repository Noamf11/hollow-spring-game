// Browser test of the Kursaal's auditorium and stage, played by script with the real input path
// (__game.key / __game.mouse) and the real game loop (__game.step).
//   node tests/e2e/kursaal.hall.js [--port 8206] [--shots shots/kursaal] [--q low]
// The course: from the foyer through the west stalls door and down its steps, along the west side
// aisle into the water (wading, then swimming), past the end of the pit rail where a stretch has
// fallen, across the pit to the rostra at stage right, up onto them and from them onto the stage;
// then backstage: the wing ladder to the first fly gallery, the catwalk across the stage, stair 1
// to the second gallery, stair 2 up through the grid. Every frame, the feet must stay on or above
// the floor under them, and the player must never be put back at the start.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8206)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
const loadSecs = ((Date.now() - t0) / 1000).toFixed(1);

// ------------------------------------------------------------------ helpers living in the page
await page.evaluate(async () => {
  const g = window.__game, G = g.game;
  const { TUNING } = await import('/src/tuning.js');
  const P = G.player;
  const mv = (window.__mv = { dt: 1 / 60, events: [], worst: { margin: Infinity }, frames: 0, respawns: 0, states: {} });
  for (const ev of ['land', 'jump', 'climb', 'respawn']) G.events.on(ev, (d) => mv.events.push({ ev, d, t: G.time, pos: P.position.toArray() }));
  G.events.on('respawn', () => mv.respawns++);
  // every frame: feet against the floor below (see tests/e2e/movement.js for the slack allowed)
  const upd = P.update.bind(P);
  P.update = (dt) => {
    upd(dt); mv.frames++;
    if (!P.controlling) return;
    mv.states[P.state] = (mv.states[P.state] || 0) + 1;
    if (P.state === 'climb') return;
    const m = P.motor, f = g.floorAt(P.position.x, P.position.y + m.height - 0.05, P.position.z);
    if (!f) return;
    const margin = P.position.y - f.y + TUNING.player.radius * (1 / Math.max(0.3, f.ny) - 1) + 0.002;
    if (margin < mv.worst.margin) mv.worst = { margin, pos: P.position.toArray(), floor: f.y, state: P.state, t: G.time };
  };
  const sens = () => TUNING.player.mouseSensitivity * (G.settings.sensitivity ?? 1);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  mv.run = (n, dt = mv.dt) => { g.step(n, dt); return g.player(); };
  mv.face = (yaw, pitch = 0) => { g.mouse(-wrap(yaw - P.yaw) / sens(), -(pitch - P.pitch) / sens()); mv.run(1); };
  mv.keys = (codes, down) => { for (const c of codes) g.key(c, down); };
  // walk (or swim) to a point, steering with the mouse every few frames; look level
  mv.walkTo = (x, z, { tol = 0.25, max = 30, chunk = 4, sprint = false } = {}) => {
    mv.keys(sprint ? ['KeyW', 'ShiftLeft'] : ['KeyW'], true);
    const t1 = G.time; let ok = false, minDepth = Infinity, maxDepth = -Infinity;
    while (G.time - t1 < max) {
      const dx = x - P.position.x, dz = z - P.position.z, d = Math.hypot(dx, dz);
      if (d < tol) { ok = true; break; }
      g.mouse(-wrap(Math.atan2(-dx, -dz) - P.yaw) / sens(), -(0 - P.pitch) / sens());
      mv.run(d < 0.6 ? 1 : chunk);
      const dp = P.motor.depth; if (Number.isFinite(dp)) { minDepth = Math.min(minDepth, dp); maxDepth = Math.max(maxDepth, dp); }
    }
    mv.keys(['KeyW', 'ShiftLeft'], false);
    mv.run(12);
    return { ok, p: g.player(), secs: +(G.time - t1).toFixed(2), maxDepth: +maxDepth.toFixed(2) };
  };
  mv.until = (cond, max = 10, dt = mv.dt) => { const t1 = G.time; while (G.time - t1 < max) { if (cond()) return true; G.update(dt); } return cond(); };
  // push forward (facing yaw) and press Space until a climb starts and ends
  mv.climb = (yaw, max = 4) => {
    mv.face(yaw, 0);
    g.key('KeyW', true); mv.run(20);
    const before = g.player();
    let started = false;
    const t1 = G.time;
    while (G.time - t1 < max && !started) {
      g.key('Space', true); mv.run(1); g.key('Space', false); mv.run(5);
      started = mv.events.some((e) => e.ev === 'climb' && e.t >= t1) || P.state === 'climb';
    }
    mv.until(() => P.state !== 'climb', 4);
    g.key('KeyW', false); mv.run(20);
    return { before, started, after: g.player() };
  };
});

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; fs.mkdirSync(shotDir, { recursive: true }); const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.join(shotDir, `kursaal-${name}.png`), Buffer.from(u.split(',')[1], 'base64')); };

try {
  // 0. "Choose a place" -> the Kursaal starts on the portico (a new game itself starts in the Great Hall)
  await ev(() => window.__game.game.goTo('kursaal'));
  await ev(() => window.__game.step(30));
  const st = await ev(() => ({ zone: window.__game.game.world.current.name, p: window.__game.player() }));
  check('the Kursaal starts on the portico', st.zone === 'kursaal' && Math.abs(st.p.pos[2] - -63) < 0.5, `${st.zone} at ${st.p.pos}`);

  // 1. from the foyer, through the west stalls door and down the three steps into the stalls
  let r = await ev(() => {
    const g = window.__game, mv = window.__mv;
    g.play(); g.teleport(-8, 0.05, -84.5, 0, 0); mv.run(10);
    return mv.walkTo(-7.8, -89.0, { max: 12 });
  });
  check('through the stalls door and down the steps', r.ok && r.p.pos[1] < -0.4 && r.p.pos[1] > -0.6 && r.p.state === 'walk', `feet at ${r.p.pos} (${r.p.state}) after ${r.secs} s`);
  await shot('01-door');

  // 2. down the west side aisle: wading first (water over the feet), then swimming
  r = await ev(() => {
    const g = window.__game, mv = window.__mv, P = g.game.player;
    const a = mv.walkTo(-7.75, -97.0, { max: 25 });
    const wade = { state: P.state, depth: P.motor.depth, pos: g.player().pos };
    const b = mv.walkTo(-7.75, -108.4, { max: 25 });
    return { a, wade, b, swimFrames: mv.states.swim || 0 };
  });
  check('wade down the side aisle', r.a.ok && r.wade.state === 'walk' && r.wade.depth > 0.5, `at ${r.wade.pos}, ${r.wade.state}, water ${(+r.wade.depth).toFixed(2)} m deep`);
  check('swim where it gets deep', r.b.ok && r.b.p.state === 'swim' && r.swimFrames > 30, `at ${r.b.p.pos}, ${r.b.p.state}, ${r.swimFrames} frames swimming, deepest ${r.b.maxDepth} m`);
  await shot('02-swim');

  // 3. along the front of the stalls to the gap in the pit rail, across the pit to the rostra
  r = await ev(() => { const mv = window.__mv; const a = mv.walkTo(-4.7, -108.45, { max: 15 }); const b = mv.walkTo(-5.5, -111.0, { max: 15 }); return { a, b }; });
  check('swim through the gap in the pit rail to the rostra', r.a.ok && r.b.ok, `at ${r.b.p.pos} (${r.b.p.state})`);
  r = await ev(() => window.__mv.climb(0));
  check('climb out of the water onto the rostra', r.started && Math.abs(r.after.pos[1] - -0.95) < 0.08 && r.after.state === 'walk', `from ${r.before.pos} (${r.before.state}) to ${r.after.pos} (${r.after.state})`);
  r = await ev(() => { const mv = window.__mv; mv.walkTo(-5.6, -112.5, { max: 6, tol: 0.2 }); return mv.climb(0); });
  check('climb onto the stage at stage right', r.started && Math.abs(r.after.pos[1] - 0.6) < 0.06 && r.after.pos[2] < -113 && r.after.pos[0] < -3, `from ${r.before.pos} to ${r.after.pos} (${r.after.state})`);
  await shot('03-stage');

  // 4. backstage to the wing ladder, and up it to the first fly gallery (y 8)
  r = await ev(() => {
    const mv = window.__mv;
    mv.walkTo(-8.6, -122.5, { max: 15 }); mv.walkTo(-11.8, -124.8, { max: 10 }); mv.walkTo(-13.45, -124.75, { max: 8, tol: 0.15 });
    mv.face(Math.PI, 0);
    return mv.walkTo(-13.45, -116.1, { max: 25, tol: 0.2 });
  });
  check('up the wing ladder to fly gallery 1', r.ok && Math.abs(r.p.pos[1] - 8) < 0.06, `feet at ${r.p.pos} after ${r.secs} s`);
  await shot('04-gallery1');

  // 5. the catwalk across the stage, to the east gallery
  r = await ev(() => { const mv = window.__mv; mv.walkTo(-12.4, -115.5, { max: 6 }); return mv.walkTo(12.5, -115.5, { max: 25 }); });
  check('across the catwalk', r.ok && Math.abs(r.p.pos[1] - 8) < 0.06, `at ${r.p.pos} after ${r.secs} s`);
  await shot('05-catwalk');

  // 6. stair 1 up to fly gallery 2 (y 14)
  r = await ev(() => { const mv = window.__mv; mv.walkTo(13.45, -116.2, { max: 6, tol: 0.15 }); mv.face(0, 0); return mv.walkTo(13.45, -123.3, { max: 20, tol: 0.2 }); });
  check('up stair 1 to fly gallery 2', r.ok && Math.abs(r.p.pos[1] - 14) < 0.06, `at ${r.p.pos} after ${r.secs} s`);

  // 7. stair 2 up through the grid (y 22)
  r = await ev(() => { const mv = window.__mv; mv.walkTo(12.55, -123.4, { max: 6, tol: 0.15 }); mv.face(Math.PI, 0); const a = mv.walkTo(12.55, -114.5, { max: 25, tol: 0.2 }); const b = mv.walkTo(8.0, -114.5, { max: 10 }); return { a, b }; });
  check('up stair 2 onto the grid', r.a.ok && r.b.ok && Math.abs(r.b.p.pos[1] - 22) < 0.06, `at ${r.b.p.pos} after ${r.a.secs + r.b.secs} s`);
  await shot('06-grid');

  const w = await ev(() => ({ worst: window.__mv.worst, frames: window.__mv.frames, respawns: window.__mv.respawns, states: window.__mv.states }));
  check('feet never below the floor (every frame)', w.worst.margin >= 0, `worst margin ${(+w.worst.margin).toFixed(4)} m at ${w.worst.pos} (${w.worst.state}) over ${w.frames} frames`);
  check('never put back at the start', w.respawns === 0, `${w.respawns} respawns; frames by state ${JSON.stringify(w.states)}`);
} catch (e) {
  check('script ran to the end', false, String(e && e.stack || e).slice(0, 400));
}
check('console clean', logs.length === 0, logs.slice(0, 5).join(' | ') || 'no errors or warnings');

// ------------------------------------------------------------------ report
const wName = Math.max(...results.map((r) => r.name.length));
console.log(`\nKursaal hall test (${q} quality, port ${port}, loaded in ${loadSecs} s, ${((Date.now() - t0) / 1000).toFixed(0)} s in all)\n`);
console.log(`${'check'.padEnd(wName)}  result  detail`);
console.log(`${'-'.repeat(wName)}  ------  ${'-'.repeat(40)}`);
for (const r of results) console.log(`${r.name.padEnd(wName)}  ${r.ok ? 'PASS  ' : 'FAIL  '}  ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
