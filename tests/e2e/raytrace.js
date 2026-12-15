// The ray-traced view, as a player meets it on the hosted page: inside a sandboxed frame, with
// real clicks and keys only.
//
//   1. Begin. This machine draws without a graphics card, so standing still the first time
//      turns ray tracing off by itself, and a message says so (once).
//   2. Settings: Ray tracing "When still" (the player's own choice: it then stays on), the
//      lowest resolution (a software renderer is slow).
//   3. Stand still: the traced picture starts, samples add up, the HUD counts them, it fades in.
//   4. Walk: the drawn picture is back at once. Stop: tracing starts over.
//   5. P: photo mode. The player is frozen and the picture traces; P again lets go.
//   Throughout: the console stays clean.
//
//   node tests/e2e/raytrace.js [--port 8174]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8174));

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const t0 = Date.now();

try {
  const page = await browser.newPage({ viewport: { width: 800, height: 480 } });
  const logs = [];
  page.on('console', (m) => {
    const t = m.text();
    if (/GPU stall|GL Driver/.test(t)) return;
    if (/Blocked pointer lock/.test(t)) return;   // the frame may not lock the mouse; the game copes
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${t.slice(0, 300)}`);
  });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const url = `http://127.0.0.1:${port}/?q=low&gi=0`;
  await page.setContent(`<body style="margin:0"><iframe id="f" sandbox="allow-scripts allow-same-origin" src="${url}" style="position:absolute;left:10px;top:10px;width:780px;height:460px;border:0"></iframe></body>`);
  let F = null;
  for (let i = 0; i < 50 && !F; i++) { F = page.frames().find((f) => f.url().includes(`127.0.0.1:${port}`)); if (!F) await page.waitForTimeout(100); }
  await F.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
  check(await F.evaluate(() => !!window.__game.ready), 'loads');

  const rt = () => F.evaluate(() => {
    const G = window.__game.game;
    return { ...window.__game.rtInfo(), setting: G.settings.raytrace, rtAuto: G.settings.rtAuto, z: G.player.position.z, enabled: G.player.enabled, toast: G.ui.hud.toastText };
  });
  const until = async (fn, seconds) => {
    let s = null;
    for (const end = Date.now() + seconds * 1000; Date.now() < end;) { s = await rt(); if (fn(s)) return s; await page.waitForTimeout(250); }
    return s;
  };
  // a click at a point inside the frame (frame coordinates)
  const clickAt = (x, y) => page.mouse.click(10 + x, 10 + y);
  const boxOf = (sel, re) => F.evaluate(([s, src]) => {
    // Menus that are not showing stay laid out (faded, not removed), so a match only counts if it
    // is the thing on top at its own centre: that is the one a player's click would reach.
    for (const b of document.querySelectorAll(s)) {
      if ((src && !new RegExp(src, 'i').test(b.textContent)) || !b.offsetParent) continue;
      b.scrollIntoView({ block: 'center' });   // the Settings panel scrolls in a small frame
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y), lt = document.elementFromPoint(r.x + 2, y);
      if (top && (b.contains(top) || top.contains(b) || (b.labels && [...b.labels].some((l) => l.contains(top)))) && lt) return { x, y, left: r.x + 2 };
    }
    return null;
  }, [sel, re]);
  const clickButton = async (re) => { const b = await boxOf('button', re); if (b) await clickAt(b.x, b.y); return !!b; };

  // ---- 1. Begin: on a machine without a graphics card, it switches itself off, and says so
  check(await clickButton('^\\s*(begin|continue)'), 'Begin button found');
  await F.waitForFunction(() => window.__game.game.player.enabled, null, { timeout: 30000 }).catch(() => {});
  let s = await until((x) => x.setting === 'off', 60);
  check(s.setting === 'off' && s.rtAuto === false, 'standing still on a software renderer turns ray tracing off by itself', JSON.stringify({ setting: s.setting, rtAuto: s.rtAuto }));
  // (messages wait their turn: another one may be showing)
  const told = await until((x) => /ray tracing is off/i.test(x.toast || ''), 30);
  check(/ray tracing is off/i.test(told.toast || ''), 'and a message says so', String(told.toast));
  check(s.state === 'idle' && !s.overlay, 'nothing was built for it', s.state);

  // ---- 2. Settings: When still, lowest resolution
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check(await clickButton('^\\s*settings'), 'Settings opens from the pause menu');
  await page.waitForTimeout(300);
  const still = await boxOf('label.hs-opt', '^\\s*when still');
  if (still) await clickAt(still.x, still.y);
  const range = await boxOf('#hs-set-rtScale', null);
  if (range) { await clickAt(range.left, range.y); await page.keyboard.press('Home'); }
  s = await rt();
  const scale = await F.evaluate(() => window.__game.game.settings.rtScale);
  check(!!still && s.setting === 'still' && s.rtAuto === false, 'Ray tracing: When still (the player chose it, so it stays on)', JSON.stringify({ setting: s.setting, rtAuto: s.rtAuto }));
  check(!!range && scale === 0.25, 'resolution at its lowest', String(scale));
  await clickButton('^\\s*back'); await page.waitForTimeout(200);
  check(await clickButton('^\\s*resume'), 'Resume');
  await page.waitForTimeout(300);
  await clickAt(390, 230);    // a click on the game gives it the keys

  // ---- 3. Stand still: samples add up and the traced picture fades in
  s = await until((x) => x.samples >= 1, 240);
  check(s.state === 'ready' && s.samples >= 1, 'standing still starts the trace', JSON.stringify({ state: s.state, samples: s.samples, buildMs: s.buildMs, tris: s.tris }));
  const first = s.samples;
  s = await until((x) => x.mix >= 1 && x.samples >= 12, 300);
  check(s.samples > first && s.samples >= 12, 'samples add up', `${first} -> ${s.samples}`);
  check(s.mix >= 1 && s.overlay, 'the traced picture fades in', `mix ${s.mix}`);
  check(/^Ray tracing · \d+ samples$/.test(s.status || ''), 'the HUD counts the samples', String(s.status));

  // ---- 4. Walk: the drawn picture comes back at once
  const z0 = s.z;
  await page.keyboard.down('KeyW');
  const moving = await until((x) => Math.abs(x.z - z0) > 0.05, 20);
  const right = await rt();
  await page.keyboard.up('KeyW');
  check(Math.abs(moving.z - z0) > 0.05, 'W walks', `moved ${Math.abs(moving.z - z0).toFixed(2)} m`);
  check(right.mix === 0 && !right.overlay && right.status === null, 'moving shows the drawn picture at once', JSON.stringify({ mix: right.mix, overlay: right.overlay, status: right.status }));
  s = await until((x) => x.samples >= 1 && x.restarts > moving.restarts, 120);
  check(s.restarts > moving.restarts && s.samples >= 1, 'standing still again starts the picture over', `restarts ${moving.restarts} -> ${s.restarts}, ${s.samples} samples`);

  // ---- 5. Photo mode
  await page.keyboard.press('KeyP');
  s = await until((x) => x.photo && x.samples >= 1, 240);
  check(s.photo && s.enabled === false, 'P: photo mode freezes the player', JSON.stringify({ photo: s.photo, enabled: s.enabled }));
  check(/^Photo · ray tracing · \d+ samples? · P to leave$/.test(s.status || ''), 'photo mode traces and says how to leave', String(s.status));
  const zp = s.z;
  await page.keyboard.down('KeyW'); await page.waitForTimeout(600); await page.keyboard.up('KeyW');
  check(Math.abs((await rt()).z - zp) < 1e-3, 'the player stays put in photo mode');
  await page.keyboard.press('KeyP'); await page.waitForTimeout(300);
  s = await rt();
  check(!s.photo && s.enabled === true, 'P again lets go', JSON.stringify({ photo: s.photo, enabled: s.enabled }));

  check(logs.length === 0, 'console clean', logs.slice(0, 4).join(' | '));
  await page.close();
} catch (e) {
  check(false, 'test ran to the end', e.message);
} finally {
  await browser.close(); server.kill();
}
console.log(failed ? `\n${failed} check(s) failed  (${Math.round((Date.now() - t0) / 1000)} s)` : `\nall passed  (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(failed ? 1 : 0);
