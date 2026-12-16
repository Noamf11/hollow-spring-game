// Browser test of the shops round the town square (src/world/zones/town.shops.play.js), played
// through the same paths a player uses: aim (the camera looks at it), press E, walk, jump.
//   node tests/e2e/town-shops.js [--port 8830] [--q low] [--shots shots/town-shops]
// The run: the things and hiding places are registered; in Lucienne's back room, lift the lids of
// a bench and of the third bench, take page 3 (town.score3); in Théo's kitchen, take the framed
// page 4 down (town.score4); aim at both hiding places; then, as a player with the real keys,
// walk into the broken outside stair (the rotten steps hold nothing), jump to pull up onto the
// fourth step and climb to the landing.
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
const port = Number(arg('port', 8830)), q = arg('q', 'low'), shotDir = arg('shots', null);
const W = 640, H = 360;
if (shotDir) fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);
const shot = async (name) => { if (!shotDir) return; const u = await ev(() => window.__game.shot()); fs.writeFileSync(path.resolve(root, shotDir, name + '.png'), Buffer.from(u.split(',')[1], 'base64')); };
const finish = async () => {
  for (const l of logs) console.log(l);
  check(logs.length === 0, 'no console errors or warnings', logs.length ? `${logs.length} lines` : '');
  await browser.close(); server.kill();
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
};

const hasTown = await ev(() => !!window.__game.game.world.zones.get('town'));
check(hasTown, 'the town zone is loaded');
if (!hasTown) await finish();

// ------------------------------------------------------------------ helpers living in the page
await ev(() => {
  const g = window.__game, G = g.game, P = G.play;
  const T = (window.__t = {});
  window.Y = -0.9;              // the street's level (town.layout.js T.y.street), for the steps below
  // E as the player's real key; with the free camera (aiming by look) the player does not run, so
  // also send what its update sends on a new press
  T.press = () => { if (g.key) g.key('KeyE', true); G.events.emit('interact'); if (G.player.input.endFrame) G.player.input.endFrame(); g.step(1); if (g.key) g.key('KeyE', false); g.step(1); };
  T.aim = (from, at, frames = 3) => { g.look(from, at, 70); g.step(frames); return P.focus ? P.focus.id : null; };
  T.flag = (n) => P.state.flag(n);
});

const Y = -0.9;
const things = await ev(() => __game.game.play.things.filter((t) => t.zone === 'town').map((t) => t.id).sort());
const want = ['town.framedPage', 'town.hideCafe', 'town.hideKiosk', 'town.pianoBench', 'town.pianoBench1', 'town.pianoBench2', 'town.pianoBench4', 'town.pianoBench5', 'town.pianoBench6'];
check(want.every((id) => things.includes(id)), 'things registered', things.join(','));
await ev(() => __game.go('town', 'backRoom'));

// ------------------------------------------------------------------ the piano benches
check(await ev(() => __t.aim([-41.2, -0.9 + 1.5, -40.85], [-41.2, -0.9 + 0.5, -40.0])) === 'town.pianoBench2', 'the second bench focuses');
await ev(() => { __t.press(); __game.step(40); });
const lid2 = await ev(() => { const L = __game.game.world.zones.get('town').group.getObjectByName('town.pianoBenchLids'); const m = new (L.matrix.constructor)(); L.getMatrixAt(1, m); return m.elements[6]; });
check(Math.abs(lid2) > 0.5, 'its lid swings up', `tilt ${lid2.toFixed(2)}`);
check(!(await ev(() => __t.flag('town.score3'))), 'no page in it');
check(await ev(() => __t.aim([-42.8, -0.9 + 1.5, -40.85], [-42.8, -0.9 + 0.5, -40.0])) === 'town.pianoBench', 'the third bench focuses');
const p0 = await ev(() => __game.game.play.focus.prompt());
check(p0 && /Lift/.test(p0.text), 'prompt: lift the lid', p0 && p0.text);
await ev(() => { __t.press(); __game.step(40); });
const p1 = await ev(() => __t.aim([-42.8, -0.9 + 1.5, -40.85], [-42.8, -0.9 + 0.45, -40.0]) && __game.game.play.focus.prompt());
check(p1 && /score page/.test(p1.text), 'prompt: take the score page', p1 && p1.text);
await shot('01-bench-open');
await ev(() => { __t.press(); __game.step(5); });
check(await ev(() => __t.flag('town.score3')), 'page 3 taken: town.score3');
check(await ev(() => !__game.game.world.zones.get('town').group.getObjectByName('town.score3').visible), 'the page is gone from the bench');

// ------------------------------------------------------------------ the framed page
await ev(() => __game.go('town', 'upstairs'));
check(await ev(() => __t.aim([40.5, 3.6 + 1.62, -38.0], [41.68, 5.2, -38.0])) === 'town.framedPage', 'the framed page focuses');
await shot('02-framed-page');
await ev(() => { __t.press(); __game.step(5); });
check(await ev(() => __t.flag('town.score4')), 'page 4 taken down: town.score4');
check(await ev(() => !__game.game.world.zones.get('town').group.getObjectByName('town.framedPage').visible), 'the frame is gone from the wall');

// ------------------------------------------------------------------ the hiding places
check(await ev(() => __t.aim([-36.3, Y + 1.5, -46.5], [-37.15, Y + 1.15, -46.5])) === 'town.hideCafe', 'the café cupboard focuses');
check(await ev(() => __t.aim([-12.0, Y + 1.5, -33.6], [-12.0, Y + 1.15, -34.45])) === 'town.hideKiosk', 'the kiosk door focuses');
await shot('03-kiosk');

// ------------------------------------------------------------------ the broken stair, with the real keys
const hasKeys = await ev(() => !!__game.key);
if (hasKeys) {
  await ev(() => { __game.play(); __game.teleport(42.5, Y + 0.05, -35.4, 0, 0); __game.step(10); __game.key('KeyW', true); __game.step(90); });
  const at = await ev(() => __game.player());
  check(Math.abs(at.pos[1] - Y) < 0.06 && at.pos[2] > -36.45, 'the rotten steps hold nothing: stopped at the fourth', `at ${at.pos.join(', ')}`);
  await ev(() => { __game.key('Space', true); __game.step(2); __game.key('Space', false); __game.step(120); });
  const up = await ev(() => __game.player());
  check(up.pos[1] > -0.25, 'pulled up onto the fourth step', `at ${up.pos.join(', ')}`);
  await ev(() => __game.step(300));
  const top = await ev(() => __game.player());
  await ev(() => __game.key('KeyW', false));
  check(Math.abs(top.pos[1] - 3.6) < 0.1 && top.pos[2] < -40.9, 'up the stair to the landing', `at ${top.pos.join(', ')}`);
  await shot('04-landing');
} else check(false, 'the debug API has key()');

await finish();
