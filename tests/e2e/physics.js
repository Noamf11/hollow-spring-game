// Browser test of the real physics in the Great Hall (src/physics/), played through the same
// paths a player uses: walk into things, aim, press E, carry, click to throw.
//   node tests/e2e/physics.js [--port 8150] [--q low] [--shots shots/physics]
// The run: the engine is the real one; the five crates stand; walking into a chair knocks it
// over; a bottle from a table is thrown across the deck and lands inside the hall with a knock
// you would hear; a plank floats and drifts; a crate is lifted off the column and another put on
// top of it; no new shader programs were needed for any of it; at most 40 things move at once.
// Then the page again with the engine switched off (?physics=0): the game still runs, furniture
// stands solid where it is, and a ball can still be thrown.
// Fails (exit code 1) on any broken step or any console error or warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8150)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const f2 = (a) => a.map((n) => n.toFixed(2)).join(', ');

async function open(extra) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}${extra}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
  // helpers living in the page
  await page.evaluate(() => {
    const g = window.__game, G = g.game, P = G.play;
    const T = (window.__t = { sounds: [] });
    // listen to the sounds asked for, without replacing the real audio
    if (G.audio && G.audio.play) { const play0 = G.audio.play.bind(G.audio); G.audio.play = (name, o) => { T.sounds.push(name); return play0(name, o); }; }
    T.item = (id) => P.carryables.find((c) => c.id === id) || P.frozen.find((c) => c.id === id);
    T.at = (id) => { const c = T.item(id); return c.body ? c.body.pos.toArray() : c.mesh.position.toArray(); };
    T.up = (id) => { const q = T.item(id).body.quat; return 1 - 2 * (q.x * q.x + q.z * q.z); };   // 1 = standing upright
    T.aim = (from, at, frames = 2) => { g.look(from, at, 70); g.step(frames); return P.focus ? P.focus.id : null; };
    T.press = () => { G.events.emit('interact'); g.step(1); };
  });
  return { page, logs, T: (code, a) => page.evaluate(code, a) };
}
const shot = async (page, name) => { if (!shotDir) return; const u = await page.evaluate(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };

// ================================================================== with the engine
{
  const { page, logs, T } = await open('');
  const mode = await T(() => window.__game.physics);
  check(mode === 'rapier', 'the physics engine runs', mode);
  // The baths are seen through the open south door; the game builds their shaders while loading
  // (warmup.js), which tests skip, so they are built here, before counting.
  await T(() => { __game.step(2); { const G = __game.game, f = G.freeCam; __game.look([0, 1.6, 19.4], [0, 1.4, 30], 70); __game.step(1); G.freeCam = f; __game.step(1); } });
  const programs0 = await T(() => __game.info().programs);

  // 1. the five crates stand in a column, at rest
  const col = await T(() => [1, 2, 3, 4, 5].map((i) => { const c = __t.item('greatHall.crate' + i); return [c.body.pos.y, c.body.asleep, __t.up('greatHall.crate' + i)]; }));
  check(col.every(([y, , up], i) => Math.abs(y - (0.2 + i * 0.4)) < 0.03 && up > 0.99), 'five crates stand in a column', col.map((c) => c[0].toFixed(3)).join(' '));
  await T(() => __game.step(180));
  const col2 = await T(() => [1, 2, 3, 4, 5].map((i) => { const c = __t.item('greatHall.crate' + i); return [c.body.pos.y, c.body.asleep]; }));
  check(col2.every(([y, z], i) => Math.abs(y - (0.2 + i * 0.4)) < 0.03 && z), '...and are still standing, asleep, three seconds later');

  // 2. walk into a chair from the side, at walking pace: it goes over. (From behind it would be
  //    pushed into its table, and the pair only slides along: you push it, you do not knock it.)
  await T(() => { __game.look([0.2, 1.7, 19.6], [0.6, 0.35, 13.2], 70); __game.step(2); });
  await shot(page, '01-cafe');
  const before = await T(() => ({ at: __t.at('greatHall.chair1'), up: __t.up('greatHall.chair1') }));
  const walk = await T(() => {
    const g = __game;
    g.play();
    g.teleport(2.3, 0, 14.22, -Math.PI / 2, 0);     // west of chair 1, facing east
    g.step(2); g.key('KeyW', true); g.step(45); g.key('KeyW', false); g.step(90);
    return { at: __t.at('greatHall.chair1'), up: __t.up('greatHall.chair1'), player: g.player().pos };
  });
  const moved = Math.hypot(walk.at[0] - before.at[0], walk.at[2] - before.at[2]);
  check(walk.up < 0.5, 'walking into the chair knocks it over', `up ${before.up.toFixed(2)} -> ${walk.up.toFixed(2)}, moved ${moved.toFixed(2)} m, player at ${f2(walk.player)}`);
  check(await T(() => __t.sounds.includes('chairClatter')), 'and it clatters', await T(() => __t.sounds.join(' ')));

  // 3. pick a bottle off the table and throw it across the deck
  const aimB = await T(() => { const p = __t.at('greatHall.bottle2'); return __t.aim([p[0] + 0.1, 1.62, p[2] + 1.0], p); });
  check(aimB === 'greatHall.bottle2', 'the bottle on the table can be aimed at', String(aimB));
  await T(() => __t.press());
  check(await T(() => __game.game.play.carried && __game.game.play.carried.id) === 'greatHall.bottle2', 'holding the bottle');
  // it follows the hands, never inside the camera
  const held = await T(() => { const p = __t.at('greatHall.bottle2'); __game.look([3.6, 1.62, 16.0], [-3, 1.4, 16.5], 70); const d = []; for (let i = 0; i < 30; i++) { __game.step(1); d.push(__game.game.camera.position.distanceTo(__game.game.play.carried.body.pos)); } return { min: Math.min(...d), last: d[d.length - 1] }; });
  check(held.min > 0.25 && held.last < 1.8, 'it stays in front of the eyes while turning', `closest ${held.min.toFixed(2)} m, now ${held.last.toFixed(2)} m`);
  await T(() => { __t.sounds.length = 0; __game.game.play.throw(); });
  const track = [];
  for (let i = 0; i < 8; i++) track.push(await T(() => { __game.step(15); return __t.at('greatHall.bottle2'); }));
  const end = track[track.length - 1];
  check(Math.hypot(end[0] - 3.6, end[2] - 16.0) > 3, 'the bottle flew away', f2(end));
  check(Math.abs(end[0]) < 16.5 && end[2] > -22 && end[2] < 22.5 && end[1] > -2.6 && end[1] < 12, 'and landed inside the hall', f2(end));
  check(await T(() => __t.sounds.includes('bottleClink')), 'with a clink', await T(() => __t.sounds.join(' ')));

  // 4. a plank floats on the water and drifts
  const level = await T(() => __game.game.water.getLevel('greatPool'));
  const p0 = await T(() => __t.at('greatHall.plank1'));
  await T(() => { __game.look([-0.5, 1.2, 9.0], [-2.8, -0.6, 5.5], 70); __game.step(2); });
  await shot(page, '02-floats');
  await T(() => __game.step(600));
  const p1 = await T(() => __t.at('greatHall.plank1')), upP = await T(() => __t.up('greatHall.plank1'));
  check(Math.abs(p1[1] - level) < 0.06, 'the plank floats at the surface', `y ${p1[1].toFixed(3)}, water ${level.toFixed(3)}`);
  check(upP > 0.9, 'lying flat on it', upP.toFixed(3));
  const drift = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
  check(drift > 0.05 && drift < 4, 'and drifts slowly', `${drift.toFixed(2)} m in 10 s`);

  // 5. take the top crate off the column, put it on the floor, and put the next one on top of it
  const aimC = await T(() => __t.aim([-5.0, 1.62, 16.4], __t.at('greatHall.crate5')));
  check(aimC === 'greatHall.crate5', 'the top crate can be aimed at', String(aimC));
  await T(() => __t.press());
  check(await T(() => __game.game.play.carried && __game.game.play.carried.id) === 'greatHall.crate5', 'lifting the crate');
  // Carry the thing along points (x, y, z) for the hands, as a player would: up off the column,
  // across, then down. The hands are carryDistance (plus half the thing's size) along the view
  // and carryDrop below it, so look down at 37 degrees from the point that puts them there (see
  // play.js _carryRigid). Each point is held for half a second.
  const carryTo = async (pts) => T(async (pts) => {
    const { TUNING } = await import('/src/tuning.js');
    const c = __game.game.play.carried, D = TUNING.interact.carryDistance + Math.min(c.body.radius, 0.6) * 0.5;
    for (const [x, y, z] of pts) {
      const eye = [x, y + TUNING.play.carryDrop + 0.6 * D, z + 0.8 * D];
      for (let i = 0; i < 3; i++) { __game.look(eye, [x, eye[1] - 0.6, z + 0.8 * D - 0.8], 70); __game.step(10); }
    }
    return c.body.pos.toArray();
  }, pts);
  const h1 = await carryTo([[-5.0, 2.0, 14.75], [-3.3, 2.0, 14.6], [-3.3, 0.24, 14.6], [-3.3, 0.24, 14.6]]);
  await T(() => { __t.press(); __game.step(120); });
  const c5 = await T(() => ({ at: __t.at('greatHall.crate5'), up: __t.up('greatHall.crate5'), z: __t.item('greatHall.crate5').body.asleep }));
  check(Math.abs(c5.at[1] - 0.2) < 0.03 && c5.up > 0.95, 'the crate is down on the floor', `held at ${h1 && f2(h1)}, now ${f2(c5.at)} up ${c5.up.toFixed(2)}`);
  const aimC4 = await T(() => __t.aim([-5.0, 1.62, 16.2], __t.at('greatHall.crate4')));
  check(aimC4 === 'greatHall.crate4', 'the next crate can be aimed at', String(aimC4));
  await T(() => __t.press());
  const c5at = await T(() => __t.at('greatHall.crate5'));
  await carryTo([[-5.0, 1.7, 14.75], [c5at[0], 1.2, c5at[2]], [c5at[0], c5at[1] + 0.43, c5at[2]], [c5at[0], c5at[1] + 0.43, c5at[2]]]);
  await T(() => { __t.press(); __game.step(150); });
  const st = await T(() => ({ a: __t.at('greatHall.crate5'), b: __t.at('greatHall.crate4'), up: __t.up('greatHall.crate4'), z: __t.item('greatHall.crate4').body.asleep }));
  const off = Math.hypot(st.b[0] - st.a[0], st.b[2] - st.a[2]);
  check(Math.abs(st.b[1] - st.a[1] - 0.4) < 0.03 && off < 0.25 && st.up > 0.95, 'the second crate stands on the first', `bottom ${f2(st.a)}, top ${f2(st.b)}, off centre ${off.toFixed(2)} m`);
  check(st.z, 'and both come to rest');
  const rest = await T(() => [1, 2, 3].map((i) => __t.at('greatHall.crate' + i)[1]));
  check(rest.every((y, i) => Math.abs(y - (0.2 + i * 0.4)) < 0.03), 'the column of three left stands', rest.map((y) => y.toFixed(3)).join(' '));
  await T(() => { __game.look([-1.6, 1.62, 17.6], [-4.4, 0.5, 14.6], 70); __game.step(2); });
  await shot(page, '03-crates');

  // 6. what it cost: no new shader programs, and the awake budget
  const programs1 = await T(() => __game.info().programs);
  check(programs1 === programs0, 'no new shader programs were needed', `${programs0} -> ${programs1}`);
  const awake = await T(() => __game.game.physics.awake());
  check(awake <= 40, 'at most 40 things move at once', String(awake));

  for (const l of logs.slice(0, 20)) console.log(l.slice(0, 600));
  check(!logs.length, 'console clean (engine on)', logs.length + ' errors or warnings');
  await page.close();
}

// ================================================================== with the engine switched off
{
  const { page, logs, T } = await open('&physics=0');
  const r = await T(() => ({ mode: window.__game.physics, carry: __game.game.play.carryables.map((c) => c.id).filter((id) => id.startsWith('greatHall.')), frozen: __game.game.play.frozen.filter((c) => c.id.startsWith('greatHall.')).length }));
  check(r.mode === 'fallback', 'switched off: the game says so', r.mode);
  check(r.carry.length === 4 && r.frozen === 30, 'balls and the wheel move, 30 things stand still (in the hall)', `${r.carry.length} carryables, ${r.frozen} frozen`);
  // a frozen crate is still solid: the ground under its middle is its top
  const top = await T(() => { const p = __t.at('greatHall.crate1'); const f = __game.floorAt(p[0], 3, p[2]); return f ? f.y : null; });
  check(top !== null && Math.abs(top - 2.0) < 0.05, 'the crates are still solid', String(top));
  check(await T(() => __t.aim([5.0, 1.62, 1.4], [6.6, 0.21, 1.4])) === 'greatHall.beachBall', 'the beach ball can be aimed at');
  await T(() => __t.press());
  await T(() => { __game.look([5.0, 1.62, 1.4], [-2, 3.2, 8], 70); __game.step(5); __game.game.play.throw(); __game.step(120); });
  const ball = await T(() => __t.at('greatHall.beachBall'));
  check(Math.hypot(ball[0] - 5, ball[2] - 1.4) > 3, 'and thrown, with the simple physics', f2(ball));
  for (const l of logs.slice(0, 20)) console.log(l.slice(0, 600));
  check(!logs.length, 'console clean (engine off)', logs.length + ' errors or warnings');
  await page.close();
}

console.log(`\n${failed ? failed + ' FAILED' : 'all passed'}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
