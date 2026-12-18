// The VR mode (src/engine/xr.js), played in an emulated Meta Quest 3 (tests/e2e/lib/iwer): the
// title offers it, a click starts the headset and the story, the picture goes to the headset,
// the left stick walks where the head looks, the right stick turns in steps, the trigger uses,
// the floating panel carries the objective, and leaving VR brings the screen back paused.
//   node tests/e2e/xr.js [--port 9206] [--q medium] [--shots shots/xr]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 9206)), q = arg('q', 'medium'), shotDir = arg('shots', 'shots/xr');
const W = 1280, H = 720;
fs.mkdirSync(path.resolve(root, shotDir), { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message|baked light not used/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const T = (fn, a) => page.evaluate(fn, a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// real time passes in the headset's own frames: wait until `n` more frames were drawn
const frames = async (n) => { const f0 = await T(() => window.__f || 0); await page.waitForFunction((t) => (window.__f || 0) >= t, f0 + n, { timeout: 180000, polling: 100 }); };

try {
  // the emulated headset, before the game's own scripts (forced over Chromium's own WebXR, which
  // has no headset behind it here)
  await page.addInitScript({ path: path.join(root, 'tests/e2e/lib/iwer/iwer-2.9.2.min.js') });
  await page.addInitScript(() => { const d = new window.IWER.XRDevice(window.IWER.metaQuest3); d.installRuntime({ forceInstall: true }); window.__xrdev = d; });
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&gi=0&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 300000 });
  check(await T(() => !!window.__game.ready), 'game loads');
  await page.waitForFunction(() => window.__game.game.xr.supported, null, { timeout: 10000 }).catch(() => {});
  const offer = await T(() => { const ui = window.__game.game.ui; return { supported: window.__game.game.xr.supported, shown: !ui.vrBtn.hidden, label: ui.vrBtn.textContent }; });
  check(offer.supported && offer.shown, 'the title offers VR when a headset is there', JSON.stringify(offer));

  // a real click on the button: browsers start a headset session only inside one
  await T(() => { const G = window.__game.game; G.ui.showTitle && G.ui.showTitle(); });
  await page.click('text=Begin in VR', { timeout: 20000 });
  await page.waitForFunction(() => window.__game.game.xr.active, null, { timeout: 30000 });
  // test mode runs no loop by itself: start it now; the headset's frames drive it
  await T(() => { const G = window.__game.game; const r0 = G.render.bind(G); window.__f = 0; G.render = function () { r0(); window.__f++; }; G.run(); });
  await frames(8);
  const s1 = await T(() => { const G = window.__game.game; return { active: G.xr.active, started: G.started, paused: G.paused, drawn: !!G.xr._drawn, calls: G.renderer.info.render.calls, ev: +G.xr.ev.toFixed(3), panel: !!(G.xr.panel && G.xr.panel.visible), obj: G.ui.hud.objectiveText }; });
  check(s1.active && s1.started && !s1.paused, 'the story starts in the headset, not paused', JSON.stringify(s1));
  check(s1.drawn && s1.calls > 50, 'the headset gets the picture', `${s1.calls} draw calls`);
  check(s1.panel && !!s1.obj, 'the floating panel carries the objective', String(s1.obj));
  await frames(40);
  const ev = await T(() => window.__game.game.xr.ev);
  check(Number.isFinite(ev) && ev > 0.05 && ev !== 1, 'the exposure follows the light', String(ev));
  await page.screenshot({ path: path.resolve(root, shotDir, 'headset.png'), timeout: 120000 });

  // the lamps glow in the headset: switched on, every lit globe of the loaded zones gets its halo
  const lit = await T(() => { const G = window.__game.game; let n = 0; for (const z of G.world.zones.keys()) { const ls = G.lamps.lampsOf(z); if (ls.length) { G.lamps.set(z, null, true, { instant: true }); n += ls.length; } } return n; });
  await frames(6);
  const gl = await T(() => { const X = window.__game.game.xr; return { count: X.glowCount || 0, inScene: !!(X.glow && X.glow.parent) }; });
  check(lit > 0 && gl.inScene && gl.count > 0 && gl.count <= lit, 'lit lamps glow in the headset', `${gl.count} halos for ${lit} lamps`);
  await page.screenshot({ path: path.resolve(root, shotDir, 'glow.png'), timeout: 120000 });

  // left stick forward: the body walks where the head looks
  const p0 = await T(() => { const G = window.__game.game; return { pos: G.player.position.toArray(), yaw: G.player.yaw }; });
  await T(() => window.__xrdev.controllers.left.updateAxes('thumbstick', 0, -1));
  await frames(45);
  await T(() => window.__xrdev.controllers.left.updateAxes('thumbstick', 0, 0));
  await frames(4);
  const p1 = await T(() => window.__game.game.player.position.toArray());
  const dx = p1[0] - p0.pos[0], dz = p1[2] - p0.pos[2], moved = Math.hypot(dx, dz);
  const along = moved > 0 ? (-Math.sin(p0.yaw) * dx - Math.cos(p0.yaw) * dz) / moved : 0;
  check(moved > 0.5 && along > 0.8, 'the left stick walks the way the head looks', `${moved.toFixed(2)} m, ${along.toFixed(2)} along the view`);

  // right stick: one step of 30 degrees per push
  const y0 = await T(() => window.__game.game.xr.yaw);
  await T(() => window.__xrdev.controllers.right.updateAxes('thumbstick', 1, 0));
  await frames(10);
  await T(() => window.__xrdev.controllers.right.updateAxes('thumbstick', 0, 0));
  await frames(4);
  const y1 = await T(() => window.__game.game.xr.yaw);
  check(Math.abs(Math.abs(y1 - y0) - Math.PI / 6) < 1e-6, 'the right stick turns one 30 degree step per push', `${((y1 - y0) * 180 / Math.PI).toFixed(1)} degrees`);
  await frames(6);
  const yawAfter = await T(() => window.__game.game.player.yaw);
  const turned = Math.atan2(Math.sin(yawAfter - p0.yaw), Math.cos(yawAfter - p0.yaw));
  check(Math.abs(Math.abs(turned) - Math.PI / 6) < 0.05, 'the body faces the new way', `${(turned * 180 / Math.PI).toFixed(1)} degrees`);

  // right trigger: use (the same as E)
  await T(() => { const G = window.__game.game; window.__uses = 0; G.events.on('interact', () => window.__uses++); window.__xrdev.controllers.right.updateButtonValue('trigger', 1); });
  await frames(4);
  await T(() => window.__xrdev.controllers.right.updateButtonValue('trigger', 0));
  await frames(4);
  check(await T(() => window.__uses) === 1, 'the trigger uses, once per pull', String(await T(() => window.__uses)));

  // hands: the controllers put down, the gloves are drawn and pinches stand in for the buttons
  await T(() => { window.__xrdev.primaryInputMode = 'hand'; });
  await frames(12);
  const h0 = await T(() => { const X = window.__game.game.xr, R = X.hands.right.pos; return { seen: [X.hands.left.seen, X.hands.right.seen], drawn: !!(X.handMesh && X.handMesh[0].visible), gap: +R[4].distanceTo(R[9]).toFixed(3) }; });
  check(h0.seen[0] && h0.seen[1] && h0.drawn, 'with hands, both gloves are drawn where the hands are', JSON.stringify(h0));
  await page.screenshot({ path: path.resolve(root, shotDir, 'hands.png'), timeout: 120000 });
  // (the trigger above began a talk with the company's man, which holds the body still: so the
  // pinches are checked where they enter the game, the keys and the walking stick)
  await T(() => { const inp = window.__game.game.player.input, k0 = inp.key.bind(inp); window.__keys = []; inp.key = (c, d) => { window.__keys.push((d ? '+' : '-') + c); return k0(c, d); }; window.__xrdev.hands.right.updatePinchValue(1); });
  await frames(8);
  const pinchR = await T(() => { const X = window.__game.game.xr, R = X.hands.right.pos; return { index: X.hands.right.index, gap: +R[4].distanceTo(R[9]).toFixed(3) }; });
  await T(() => window.__xrdev.hands.right.updatePinchValue(0));
  await frames(8);
  const keysR = await T(() => window.__keys.join(' '));
  check(pinchR.index && keysR === '+KeyE -KeyE', 'a right-hand pinch presses use (E) once, and lets go', JSON.stringify(pinchR) + ' keys: ' + keysR);
  await T(() => window.__xrdev.hands.left.updatePinchValue(1));
  await frames(6);
  const walkL = await T(() => ({ ...window.__game.game.xr.axes }));
  await T(() => window.__xrdev.hands.left.updatePinchValue(0));
  await frames(6);
  const walkL2 = await T(() => ({ ...window.__game.game.xr.axes }));
  check(walkL.forward === 1 && walkL2.forward === 0, 'a left-hand pinch walks forward (the stick the left stick also drives), and stops', JSON.stringify([walkL, walkL2]));
  // thumb on the ring finger turns: the emulator cannot bend that finger alone, so the reading of
  // the joints is told the ring finger touched (the edge, not the joints, is what is tested here)
  await T(() => { const X = window.__game.game.xr, r0 = X._readHands.bind(X); window.__ring = null; X._readHands = (...a) => { const v = r0(...a); X.hands.left.ring = window.__ring === 'L'; X.hands.right.ring = window.__ring === 'R'; return v; }; window.__yaw0 = X.yaw; window.__ring = 'L'; });
  await frames(6);
  await T(() => { window.__ring = null; });
  await frames(4);
  await T(() => { window.__ring = 'R'; });
  await frames(6);
  const turnL = await T(() => window.__game.game.xr.yaw - window.__yaw0);
  await T(() => { window.__ring = null; });
  await frames(4);
  // left then right: back where it began; check the left step on its own too
  await T(() => { window.__ring = 'L'; });
  await frames(6);
  const turnL2 = await T(() => window.__game.game.xr.yaw - window.__yaw0);
  await T(() => { window.__ring = null; });
  await frames(4);
  check(Math.abs(turnL) < 1e-6 && Math.abs(turnL2 - Math.PI / 6) < 1e-6, 'thumb on the ring finger turns 30 degrees, once per touch (left hand left, right hand right)', JSON.stringify([turnL, turnL2]));
  await T(() => { window.__xrdev.primaryInputMode = 'controller'; });
  await frames(6);
  check(!(await T(() => window.__game.game.xr.handMesh[0].visible)), 'controllers back: the gloves go', '');

  // leaving VR: the screen comes back, paused, drawn by the post effects again
  await T(() => window.__game.game.xr.exit());
  await page.waitForFunction(() => !window.__game.game.xr.active, null, { timeout: 30000 });
  await wait(1500);
  const s2 = await T(() => { const G = window.__game.game; return { paused: G.paused, letGo: G.player.input.letGo, stick: G.player.input.stick, w: G.post.w, panel: !!G.xr.panel, glow: !!G.xr.glow }; });
  check(s2.paused && !s2.letGo && !s2.stick && !s2.panel && !s2.glow && s2.w > 0, 'leaving VR pauses on the screen, as it was', JSON.stringify(s2));
  check(logs.length === 0, 'console clean', logs.length ? logs.slice(0, 5).join('\n') : 'no errors or warnings');
} catch (e) {
  check(false, 'ran to the end', String(e && e.stack || e).slice(0, 800));
} finally {
  console.log(`\nVR mode (emulated headset, ${q}, port ${port}, ${Math.round((Date.now() - t0) / 1000)} s): ${failed ? failed + ' failed' : 'all passed'}`);
  await browser.close(); server.kill();
  process.exit(failed ? 1 : 0);
}
