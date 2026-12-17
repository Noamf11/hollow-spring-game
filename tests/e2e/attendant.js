// Browser test of the Attendant, played with real keys through the player's own input:
//   node tests/e2e/attendant.js [--port 8290] [--q low] [--shots shots/attendant]
// The run:
//   1. before the first token the hall is calm: he is not there
//   2. the first token is found: he comes in at the north door, on his round
//   3. you run near him: he stops to listen (the warning), comes to look; you creep (crouched,
//      silent) to a locker and step in with E; through the slats you watch him search; he gives
//      up and goes back to his round; E again and you step out
//   4. you stand in his way with the flashlight on (F): he sees you, follows, takes your arm;
//      the picture fades, you wake on the bench with a quiet line, and he is far away
//   5. spooky level off: he is gone, and stays gone whatever you do
// Fails (exit code 1) on any broken step and on any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8290)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = Number(arg('w', 640)), H = Number(arg('h', 360));
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);
// a picture of the canvas alone, or of the whole page (with the slats and the fade over it)
const shot = async (name, whole = false) => {
  if (!shotDir) return;
  const file = path.resolve(root, shotDir, name + '.png');
  if (whole) { await ev(() => window.__game.step(1)); await page.screenshot({ path: file }); return; }
  const u = await ev(() => window.__game.shot()); fs.writeFileSync(file, Buffer.from(u.split(',')[1], 'base64'));
};

// ------------------------------------------------------------------ helpers living in the page
await ev(() => {
  const g = window.__game, G = g.game, A = G.attendant;
  const T = (window.__t = { subtitles: [], sounds: [], loops: {}, events: [], states: [] });
  const sub0 = G.ui.subtitle.bind(G.ui), play0 = G.audio.play.bind(G.audio), loop0 = G.audio.loop.bind(G.audio);
  G.ui.subtitle = (text, s) => { T.subtitles.push(text); return sub0(text, s); };
  G.audio.play = (name, o) => { T.sounds.push(name); return play0(name, o); };
  G.audio.loop = (name, level) => { T.loops[name] = level; return loop0(name, level); };
  G.events.on('attendant', (e) => { T.events.push(e.type); if (e.type === 'state') T.states.push(e.to); });
  // run the game for s seconds (60 updates a second; one picture at the end)
  T.run = (s) => g.step(Math.round(s * 60));
  // run until a test is true or the time is up; returns the seconds it took (or -1)
  T.until = (test, max) => { for (let t = 0; t < max; t += 0.25) { g.step(15); if (test()) return t + 0.25; } return -1; };
  T.state = () => (A.brain ? A.brain.state : null);
  T.dist = () => { const p = G.player.position, b = A.brain.pos; return Math.hypot(p.x - b.x, p.z - b.z); };
  T.keys = (codes, down) => { for (const c of codes) g.key(c, down); };
});
const T = (code, a) => ev(code, a);

// 1. the opening is calm
await T(() => { __game.play(); __game.teleport(0, 0, 19.4, 0, 0); __t.run(2); });
check(await T(() => !__game.game.attendant.active && !__game.game.attendant.top.visible), 'before the first token he is not in the hall');
const reg = await T(() => ({ lockers: [...__game.game.hide.lockers.keys()], benches: __game.game.attendant.routes.get('greatHall').def.benches.map((b) => b.id), lights: __game.game.lamps.lights.length, Q: __game.game.Q.lamps }));
check(reg.lockers.filter((id) => id.startsWith('greatHall.')).length === 3, '3 lockers registered in the hall', reg.lockers.join());
check(reg.benches.includes('greatHall.benchW'), 'a bench to wake at', reg.benches.join());

// 2. the first token: walk onto it (the one by the entrance)
await T(() => { __game.teleport(-4.4, 0, 17.6, 0, -0.5); __game.key('KeyW', true); __t.run(0.5); __game.key('KeyW', false); __t.run(0.5); });
check(await T(() => __game.game.play.state.tokenCount('greatHall.') >= 1), 'first token taken by walking onto it');
await T(() => __t.run(0.5));
const arr = await T(() => ({ active: __game.game.attendant.active, state: __t.state(), pos: __game.game.attendant.brain.pos, vis: __game.game.attendant.top.visible }));
check(arr.active && arr.vis && arr.state === 'patrol', 'now he is here, on his round', JSON.stringify(arr));
check(Math.hypot(arr.pos.x, arr.pos.z + 21.5) < 1.5, 'he came in at the north door');
check(await T(() => __game.game.lamps.lights.length) === reg.lights, 'the lantern uses the lamp pool: no new lights', `${reg.lights} lights`);
// a look at him from across the dais, lantern lit
await T(() => { const b = __game.game.attendant.brain.pos; __game.look([b.x + 3.2, 1.7, b.z + 3.4], [b.x, 1.2, b.z], 55); __t.run(0.1); });
const calls = await T(() => { const g = __game.game, A = g.attendant; const n = (o) => { let c = 0; o.traverse((m) => { if ((m.isMesh || m.isSprite) && m.visible) c++; }); return c; }; return { parts: n(A.top), info: __game.info() }; });
check(calls.parts <= 4, 'the figure is at most 4 draw calls', `${calls.parts} meshes`);
await shot('01-on-his-round');
// The baths are seen through the open south door; the game builds their shaders while loading
// (warmup.js), which tests skip, so they are built here, before counting.
await T(() => { const G = __game.game, f = G.freeCam; __game.look([0, 1.6, 19.4], [0, 1.4, 30], 70); __game.step(1); G.freeCam = f; __game.step(1); });
const programs0 = await T(() => __game.info().programs);
await T(() => __game.play());

// 3. a run he hears; hiding in a locker; he gives up
await T(() => {
  const A = __game.game.attendant; A.place('greatHall.poolSW'); A.brain.yaw = Math.atan2(3.4, 3.2);   // facing his way north-west
  __game.teleport(-0.6, 0, 20.3, Math.PI / 2, 0);   // by the entrance, facing west
  __t.states.length = 0; __t.run(0.2);
});
await T(() => { __t.keys(['ShiftLeft', 'KeyW'], true); __t.run(0.75); __t.keys(['ShiftLeft', 'KeyW'], false); __t.run(0.1); });
const heard = await T(() => ({ states: __t.states.slice(), dist: __t.dist(), me: __game.player().pos }));
check(heard.states.includes('listen') || heard.states.includes('investigate'), 'he heard the run', JSON.stringify(heard));
// creep, crouched and silent, to the locker by the entrance, and turn to face it
const crept = await T(() => {
  const g = __game, G = g.game, L = G.hide.lockers.get('greatHall.locker3'), p = G.player.position;
  g.key('KeyC', true); g.step(12);
  for (let i = 0; i < 400; i++) {
    const dx = L.front.x - p.x, dz = L.front.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.25) break;
    G.player.motor.yaw = Math.atan2(-dx, -dz);
    g.key('KeyW', true); g.step(3);
  }
  g.key('KeyW', false);
  G.player.motor.yaw = L.yaw + Math.PI; G.player.motor.pitch = -0.05; g.step(6);
  return { focus: G.play.focus && G.play.focus.id, prompt: G.ui.hud._prompt, states: __t.states.slice(), noise: G.attendant._lastYou && G.attendant._lastYou.crouched };
});
check(crept.focus === 'greatHall.locker3', 'aiming at the locker', JSON.stringify(crept));
check(crept.prompt === 'E  Hide in the locker', 'locker prompt', crept.prompt);
check(!crept.states.includes('follow'), 'creeping crouched: he did not see or hear you', crept.states.join(' '));
await T(() => { __game.key('KeyC', false); __game.key('KeyE', true); __game.step(1); __game.key('KeyE', false); __t.run(1.0); });
const inside = await T(() => ({ hidden: __game.game.hide.hidden, pin: !!__game.game.player.pin, slats: +getComputedStyle(document.querySelector('.hs-slats')).opacity, prompt: __game.game.ui.hud._prompt }));
check(inside.hidden && inside.pin, 'E: stepped into the locker', JSON.stringify(inside));
check(inside.slats > 0.95, 'the view through the slats', String(inside.slats));
check(inside.prompt === 'E  Step out', 'step-out prompt', inside.prompt);
check(await T(() => __t.sounds.includes('lockerOpen') && __t.sounds.includes('lockerClose')), 'the locker door sounds');
// he comes to look where he heard you
const looked = await T(() => { const t = __t.until(() => __t.state() === 'search', 30); return { t, states: __t.states.slice(), dist: __t.dist() }; });
check(looked.t > 0 && looked.states.includes('investigate'), 'he came to look, and searches', JSON.stringify(looked));
await T(() => __t.run(2.5));
await shot('02-through-the-slats', true);
check(await T(() => __t.loops.attendantDrone > 0), 'the drone plays while he searches', String(await T(() => __t.loops.attendantDrone)));
check(await T(() => __t.sounds.includes('attendantStep') && __t.sounds.includes('hideBreath')), 'his footsteps and your breathing are heard');
const gave = await T(() => { const t = __t.until(() => __t.state() === 'return' || __t.state() === 'patrol', 60); return { t, states: __t.states.slice(), hidden: __game.game.hide.hidden }; });
check(gave.t > 0 && gave.hidden, 'he gave up while you stayed hidden', JSON.stringify(gave));
check(!gave.states.includes('follow') && !gave.states.includes('escort'), 'he never found you', gave.states.join(' '));
await T(() => __t.until(() => __t.state() === 'patrol', 40));
check(await T(() => __t.state() === 'patrol'), 'and he went back to his round');
await T(() => { __game.key('KeyE', true); __game.step(1); __game.key('KeyE', false); __t.run(1.0); });
const out = await T(() => ({ hidden: __game.game.hide.hidden, pin: !!__game.game.player.pin, pos: __game.player().pos }));
check(!out.hidden && !out.pin, 'E again: stepped out', JSON.stringify(out));

// 4. the flashlight in his view: he follows, catches, the fade, waking on the bench
await T(() => {
  const A = __game.game.attendant; A.place('greatHall.aisleW'); A.brain.yaw = 0.2; A.brain.grace = 0;
  __game.teleport(-12.7, 0, -7.0, Math.PI, 0);       // in the west aisle, facing south toward him
  __t.states.length = 0; __t.subtitles.length = 0;
  __game.key('KeyF', true); __game.step(1); __game.key('KeyF', false); __t.run(0.2);
});
check(await T(() => __game.game.player.flashlight.on), 'F: flashlight on');
const caught = await T(() => { const t = __t.until(() => __game.game.attendant.escorting, 20); return { t, states: __t.states.slice(), dist: __t.dist() }; });
check(caught.t > 0 && caught.states.includes('follow'), 'he saw the light, followed and took your arm', JSON.stringify(caught));
await T(() => __t.run(0.9));
await shot('03-caught');
const dark = await T(() => { __t.until(() => +document.querySelector('.hs-fade').style.opacity >= 0.99, 6); return +document.querySelector('.hs-fade').style.opacity; });
check(dark >= 0.99, 'the picture fades to dark', String(dark));
const woke = await T(() => { const t = __t.until(() => !__game.game.attendant.escorting, 12); return { t, sub: __t.subtitles.slice(-1)[0], pos: __game.player().pos, bench: __game.game.attendant.lastBench, pin: !!__game.game.player.pin, fade: +document.querySelector('.hs-fade').style.opacity, light: __game.game.player.flashlight.on, state: __t.state(), far: __t.dist() }; });
check(woke.t > 0 && !woke.pin && woke.fade < 0.01, 'you come round and can move again', JSON.stringify(woke));
check(typeof woke.sub === 'string' && woke.sub.length > 10, 'a quiet line of text', woke.sub);
check(woke.bench && woke.bench.id === 'greatHall.benchW' && Math.hypot(woke.pos[0] + 14.38, woke.pos[2]) < 0.4, 'on the west bench', JSON.stringify(woke.pos));
check(woke.far >= 12 && (woke.state === 'return' || woke.state === 'patrol'), 'he is far away, back on his round', `${woke.far.toFixed(1)} m, ${woke.state}`);
check(!woke.light, 'he switched your flashlight off');
check(!(await T(() => __t.sounds.some((s) => /scream|sting|scare/i.test(s)))), 'no jump-scare sound');
await T(() => __t.run(0.3));
await shot('04-awake-on-the-bench');
// grace: right after waking he leaves you alone even if you are loud
const grace = await T(() => { __t.states.length = 0; __t.keys(['ShiftLeft', 'KeyW'], true); __t.run(1.5); __t.keys(['ShiftLeft', 'KeyW'], false); __t.run(2); return __t.states.slice(); });
check(!grace.includes('follow') && !grace.includes('investigate'), 'a while of grace after waking', grace.join(' '));

// 5. spooky off: he is gone and stays gone
// the drone is marked as playing first, so the test sees him turn it off as he leaves
await T(() => { __t.loops.attendantDrone = 1; __game.game.applySettings({ spooky: 'off' }); __t.run(0.2); });
const before = await T(() => ({ ...__game.game.attendant.brain.pos }));
const off = await T((before) => {
  const A = __game.game.attendant; __t.states.length = 0;
  __game.teleport(before.x + 1.5, before.y, before.z + 1.5, 0, 0);
  __game.key('KeyF', true); __game.step(1); __game.key('KeyF', false);
  __t.keys(['ShiftLeft', 'KeyW'], true); __t.run(2); __t.keys(['ShiftLeft', 'KeyW'], false); __t.run(8);
  return { active: A.active, vis: A.top.visible, states: __t.states.slice(), drone: __t.loops.attendantDrone, lamp: A.lamp.level, moved: Math.hypot(A.brain.pos.x - before.x, A.brain.pos.z - before.z) };
}, before).catch((e) => ({ error: String(e) }));
check(off.active === false && off.vis === false && off.lamp === 0, 'spooky off: he is not in the hall', JSON.stringify(off));
check(off.states && off.states.length === 0 && off.moved === 0, 'and nothing you do brings him', JSON.stringify(off.states));
check(off.drone === 0, 'no drone either');
const programs1 = await T(() => __game.info().programs);
check(programs1 === programs0, 'his coming and going rebuilt no shaders', `${programs0} -> ${programs1} programs`);

console.log(`\n${failed ? failed + ' FAILED' : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const l of logs.slice(0, 30)) console.log(l.slice(0, 600));
if (logs.length) check(false, 'console clean', logs.length + ' errors or warnings');
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
