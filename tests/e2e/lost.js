// Browser test: the graphics card drops the picture (WEBGL_lose_context stands in for a driver
// reset). The game must say so on the loading screen instead of freezing, and a second loss soon
// after must offer the next lower quality. Test mode does not reload, so the reload itself is not
// run here; the console must stay free of errors and warnings.
//   node tests/e2e/lost.js [--port 8214]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const port = Number(arg('port', 8214));

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
const logs = [], infos = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'info' || m.type() === 'log') infos.push(t); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };

await page.goto(`http://127.0.0.1:${port}/index.html?test=1&q=medium&gi=0&w=1024&h=640`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
check(await page.evaluate(() => !window.__game.failed), 'game loads');
await page.evaluate(() => { window.__game.step(5); });

await page.evaluate(() => window.__game.game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
await page.waitForFunction(() => window.__game.game._lost, null, { timeout: 10000 }).catch(() => {});
const s1 = await page.evaluate(() => {
  const b = document.getElementById('boot');
  return { lost: !!window.__game.game._lost, shown: !b.classList.contains('done') && getComputedStyle(b).visibility !== 'hidden',
    title: b.querySelector('.boot-error-title').textContent, text: document.getElementById('boot-text').textContent, paused: window.__game.game.paused };
});
check(s1.lost && s1.shown && s1.paused && /picture was lost/.test(s1.title) && /place is kept/.test(s1.text), 'a lost picture is told, the game pauses', JSON.stringify(s1));
check(!/quality/.test(s1.text), 'the first loss keeps the quality', s1.text);

// a second loss soon after: the next lower quality
const s2 = await page.evaluate(() => { const G = window.__game.game; G._lost = false; G.lostPicture(); return document.getElementById('boot-text').textContent; });
check(/at Low quality/.test(s2), 'a second loss soon after steps down to Low', s2);
check(infos.some((t) => /picture was lost/.test(t)), 'the loss is written to the console as information', '');
check(logs.length === 0, 'console clean', logs.slice(0, 10).join(' | '));
await browser.close(); server.kill();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
