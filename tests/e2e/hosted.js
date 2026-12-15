// The game as the hosted page runs it: inside a sandboxed frame that may not lock the mouse,
// started and played with real clicks and keys only (no test mode, no debug shortcuts).
//
// Why this exists: every other browser test drives the game in test mode or as the top page. A
// click handler that cancelled the browser's focus move once left the keyboard with the OUTER
// page, so on the hosted page you could look around but never walk, and no test noticed.
//
//   node tests/e2e/hosted.js [--port 8159]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8159));

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
// Full Chromium (its new headless mode), not the stripped-down headless shell: this test runs the
// live game, and while the mouse is locked the headless shell slows to about one frame a second
// and grows by about 26 MB a frame until the machine kills it. Full Chromium runs the same play
// steadily (about 570 MB), as a player's browser does.
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const t0 = Date.now();

try {
  for (const lockable of [false, true]) {
    const tag = lockable ? 'frame that allows mouse lock' : 'frame without mouse lock';
    const page = await browser.newPage({ viewport: { width: 960, height: 560 } });
    const logs = [];
    page.on('console', (m) => {
      const t = m.text();
      if (/GPU stall|GL Driver/.test(t)) return;
      // The browser itself reports the one refused lock request; the game then stops asking.
      if (!lockable && /Blocked pointer lock/.test(t)) return;
      if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${t.slice(0, 200)}`);
    });
    page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
    const url = `http://127.0.0.1:${port}/?q=low&gi=0`;
    const sandbox = 'allow-scripts allow-same-origin' + (lockable ? ' allow-pointer-lock' : '');
    await page.setContent(`<body style="margin:0"><iframe id="f" sandbox="${sandbox}" src="${url}" style="position:absolute;left:10px;top:10px;width:940px;height:540px;border:0"></iframe></body>`);
    let F = null;
    for (let i = 0; i < 50 && !F; i++) { F = page.frames().find((f) => f.url().includes(`127.0.0.1:${port}`)); if (!F) await page.waitForTimeout(100); }
    await F.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 240000 });
    check(await F.evaluate(() => !!window.__game.ready), `${tag}: loads`);

    const state = () => F.evaluate(() => { const G = window.__game.game, P = G.player; return { started: G.started, paused: G.paused, screen: G.ui.screen, x: P.position.x, z: P.position.z, focus: document.hasFocus() }; });
    const clickButton = async (re) => {
      const box = await F.evaluate((src) => {
        const b = [...document.querySelectorAll('button')].find((x) => new RegExp(src, 'i').test(x.textContent) && x.offsetParent);
        if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, re);
      if (box) await page.mouse.click(10 + box.x, 10 + box.y);
      return !!box;
    };
    // Hold W until the player has moved (a software-rendering machine is slow: give it time),
    // after a click on the game itself.
    const walk = async () => {
      await page.mouse.click(480, 280); await page.waitForTimeout(200);
      // Distance walked in any direction: moving the mouse back onto the game while it holds the
      // mouse lock turns the view, so W may not point north any more. What matters is that the keys arrive.
      const p0 = await state();
      await page.keyboard.down('KeyW');
      let moved = 0;
      for (let i = 0; i < 40 && moved < 0.5; i++) { await page.waitForTimeout(150); const p = await state(); moved = Math.hypot(p.x - p0.x, p.z - p0.z); }
      await page.keyboard.up('KeyW');
      return moved;
    };

    check((await state()).screen === 'title', `${tag}: title screen first`);
    check(await clickButton('^\\s*(begin|continue)'), `${tag}: Begin button found`);
    await F.waitForFunction(() => window.__game.game.player.enabled, null, { timeout: 30000 }).catch(() => {});
    const s1 = await state();
    check(s1.started && !s1.paused, `${tag}: Begin starts the game`, JSON.stringify(s1));
    const m1 = await walk();
    check(m1 >= 0.5, `${tag}: holding W walks (keys reach the game inside the frame)`, `moved ${m1.toFixed(2)} m, frame has focus: ${(await state()).focus}`);

    // Esc must open a menu you can get out of
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    if (!(await state()).paused) {           // with a mouse lock, the first Esc only releases it, which pauses too
      await page.waitForTimeout(300);
    }
    const s2 = await state();
    check(s2.paused && s2.screen === 'pause', `${tag}: Esc opens the pause menu`, JSON.stringify(s2));
    check(await clickButton('^\\s*resume'), `${tag}: Resume button found`);
    await page.waitForTimeout(300);
    const s3 = await state();
    check(!s3.paused && s3.screen === null, `${tag}: Resume goes back to playing`, JSON.stringify(s3));
    const m2 = await walk();
    check(m2 >= 0.5, `${tag}: walking works after Resume`, `moved ${m2.toFixed(2)} m`);

    // clicking outside the game and back in must give the keyboard back
    await page.mouse.click(2, 2); await page.waitForTimeout(150);
    const m3 = await walk();
    check(m3 >= 0.5, `${tag}: after a click outside the frame, a click on the game gives the keys back`, `moved ${m3.toFixed(2)} m`);

    check(logs.length === 0, `${tag}: console clean`, logs.slice(0, 4).join(' | '));
    await page.close();
  }
} catch (e) {
  check(false, 'test ran to the end', e.message);
} finally {
  await browser.close(); server.kill();
}
console.log(failed ? `\n${failed} check(s) failed  (${Math.round((Date.now() - t0) / 1000)} s)` : `\nall passed  (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(failed ? 1 : 0);
