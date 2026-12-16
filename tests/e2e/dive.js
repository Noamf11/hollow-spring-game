// Browser test of the dive and the hunt, tried in the Great Hall's pool (until the Deep exists):
//   node tests/e2e/dive.js [--port 8950] [--q medium] [--w 960 --h 540] [--shots shots/dive]
// The run:
//   1. the air station by the deep end: hold E to set it up (the place you wake from now on)
//   2. the pool filled, you dive to the deep end: the air in the tank drops
//   3. you swim to the station: its regulator fills the tank
//   4. the Understudy attacks (forced, with ?hunt=1 so it hunts in the hall's pool); you look away
//      with the lamp off: it closes in, lunges, seizes you; the view goes black; you wake at the
//      station with a full tank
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
const port = Number(arg('port', 8950)), q = arg('q', 'medium'), shotDir = arg('shots', null);
const W = Math.min(1280, Number(arg('w', 960))), H = Math.min(720, Number(arg('h', 540)));
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}&hunt=1`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => {
  if (!shotDir) return;
  const u = await T(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64'));
};

check(await T(() => !window.__game.failed), 'the game started');
// helpers living in the page
await T(() => {
  const g = window.__game, G = g.game;
  const t = (window.__t = { dive: [], hunt: [] });
  G.events.on('dive', (e) => t.dive.push(e.type + (e.station ? ':' + e.station : '')));
  G.events.on('hunt', (e) => t.hunt.push(e.type === 'state' ? 'state:' + e.to : e.type));
  t.run = (s) => g.step(Math.round(s * 60));
  t.until = (test, max) => { for (let s = 0; s < max; s += 0.25) { g.step(15); if (test()) return s + 0.25; } return -1; };
  t.air = () => +G.dive.rules.air.toFixed(2);
  // the pool floor under (x, z), from the water's own rules
  t.floor = (x, z) => { const q = G.water.query(x, -1, z); return q ? q.floorY : 0; };
});

// 1. the air station: walk up to it and hold E
const ST = 'greatHall.station1';
await T(() => { __game.play(); __game.teleport(7.7, 0.02, -9.6, Math.PI / 2, -0.72); __t.run(0.5); });
const aim = await T(() => ({ focus: __game.game.play.focus && __game.game.play.focus.id, set: __game.game.dive.rules.isSet('greatHall.station1') }));
check(aim.focus === ST && !aim.set, 'standing at the air station, aiming at it; not set up yet', JSON.stringify(aim));
await T(() => { __game.key('KeyE', true); __t.run(2.2); __game.key('KeyE', false); __t.run(0.2); });
const setUp = await T(() => ({ set: __game.game.dive.rules.isSet('greatHall.station1'), flag: __game.game.play.state.flag('greatHall.station1.set'), wake: __game.game.dive.rules.wakeStation() && __game.game.dive.rules.wakeStation().id }));
check(setUp.set && setUp.flag && setUp.wake === ST, 'hold E: the station is set up and is where you will wake', JSON.stringify(setUp));
await shot('01-station');

// 2. fill the pool, dive to the deep end away from the station: the tank runs down
await T(() => { const G = __game.game, b = G.water.byId.get('greatPool'); G.water.setLevel('greatPool', b.fullLevel, 0); __t.run(0.2); });
const dived = await T(() => {
  const G = __game.game; __game.teleport(-3, __t.floor(-3, -8) + 0.05, -8, 0, 0);
  __game.key('KeyC', true); __t.run(1);
  const a0 = __t.air(); __t.run(6); const a1 = __t.air();
  return { under: G.player.underwater, a0, a1, source: G.dive.rules.source, ring: G.player.breath };
});
check(dived.under, 'under water at the deep end', JSON.stringify(dived));
check(dived.a1 < dived.a0 - 4 && dived.source === null, 'the air in the tank drops under water', `${dived.a0} -> ${dived.a1} s`);
check(Math.abs(dived.ring - dived.a1 / 240) < 0.02, 'the breath ring shows the tank', String(dived.ring));
await shot('02-under');

// 3. to the station, still under water: its regulator fills the tank
const refill = await T(() => {
  const G = __game.game; G.dive.rules.air = 60;      // (a quarter left, instead of three more minutes under)
  __game.teleport(5.3, __t.floor(5.3, -9.6) + 0.05, -9.6, -Math.PI / 2, 0);
  __t.dive.length = 0;
  const secs = __t.until(() => G.dive.rules.air >= G.dive.rules.T.tank, 10);
  return { secs, under: G.player.underwater, air: __t.air(), events: __t.dive.slice(), source: G.dive.rules.source };
});
check(refill.under && refill.source === 'station', 'breathing from the station under water', JSON.stringify(refill));
check(refill.secs > 0 && refill.events.some((e) => e.startsWith('refilled')), 'the tank fills at the station', `${refill.secs} s`);

// 4. the attack: away from the station, lamp off, looking away. It comes, lunges, seizes; you wake at the station
let seized = false;
for (let i = 0; i < 3 && !seized; i++) {
  const r = await T(() => {
    const G = __game.game;
    __game.teleport(-3, __t.floor(-3, -5) + 0.05, -5, 0, 0);       // looking north, along the pool
    if (G.player.flashlight.on) G.player.flashlight.toggle(false);
    __t.run(0.5);
    __t.hunt.length = 0;
    G.hunt.force('attack', 'understudy');   // (the Understudy: an attack may send one of the anomalies instead)
    __t.run(0.2);
    const at = G.hunt.brain.pos, shown = G.hunt.top.visible, state = G.hunt.brain.state;
    // you turn your back on it
    G.player.motor.yaw = Math.PI; __t.run(0.1);
    const secs = __t.until(() => G.hunt.killing, 20);
    return { secs, shown, state, at: [at.x, at.y, at.z].map((v) => +v.toFixed(1)), hunt: __t.hunt.slice() };
  });
  console.log(`      attack ${i + 1}: ${JSON.stringify(r)}`);
  if (i === 0) check(r.shown && r.state === 'enter', 'it shows itself at the edge of the dark', JSON.stringify(r.at));
  seized = r.secs > 0;
}
check(seized, 'it closed in, lunged and seized you');
await T(() => __t.run(0.6)); await shot('03-seized');
const died = await T(() => {
  const G = __game.game, p = G.player;
  __t.dive.length = 0;
  const secs = __t.until(() => !G.hunt.killing, 12);
  const pos = p.position;
  return { secs, events: __t.dive.slice(), hunt: __t.hunt.slice(), pos: [pos.x, pos.y, pos.z].map((v) => +v.toFixed(2)), air: __t.air(), pinned: !!p.pin,
    dark: +(document.querySelector('.hs-dive-dark').style.opacity || 0), director: G.hunt.director.state, creature: G.hunt.brain.state };
});
check(died.hunt.includes('kill') && died.events.includes('respawn:' + ST), 'black, then you wake at the last air station', JSON.stringify(died));
check(Math.hypot(died.pos[0] - 7.7, died.pos[2] + 9.6) < 0.6 && died.air === 240, 'standing at the station, a full tank', JSON.stringify(died.pos));
check(!died.pinned && died.dark === 0 && died.creature === 'gone', 'your body is your own again; it is gone; the picture is back');
await T(() => __t.run(0.5)); await shot('04-awake');

// (the Great Hall's baked light no longer fits its geometry since its south door was opened (the
// town): until it is baked again that one warning is expected and reported, not counted, as in baths.js)
const known = /baked light not used, live bounce light instead\. greatHall:/;
const other = logs.filter((l) => !known.test(l));
check(other.length === 0, 'console clean', other.slice(0, 5).join('\n') || (logs.length ? 'only the known: ' + logs[0].slice(0, 160) : ''));
await browser.close(); server.kill();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
