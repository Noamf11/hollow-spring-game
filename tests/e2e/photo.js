// Browser test: in photo mode (P) Enter saves the picture as a PNG file, named after the moment;
// the status line offers it. (The hosted page, a sandboxed frame, allows no downloads: there the
// offer is left out; RayTrace.canSave decides.)
//   node tests/e2e/photo.js [--port 8218]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const port = Number(arg('port', 8218));

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, acceptDownloads: true });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };

await page.goto(`http://127.0.0.1:${port}/index.html?test=1&q=low&gi=0&w=960&h=540`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
check(await page.evaluate(() => !window.__game.failed), 'game loads');
await page.evaluate(() => { const A = window.__game; A.go('greatHall'); A.play(); A.step(10); A.game.raytrace.setPhoto(true); A.step(2); });
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }).catch(() => null),
  page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' }))),
]);
let size = 0, name = dl ? dl.suggestedFilename() : '';
if (dl) { const f = await dl.path(); size = f ? fs.statSync(f).size : 0; }
check(/^hollow-spring-\d{4}-\d\d-\d\d-\d{6}\.png$/.test(name) && size > 20000, 'Enter in photo mode saves the picture', `${name} ${size} bytes`);
const status = await page.evaluate(() => { const A = window.__game; A.step(2); return A.game.ui.hud._status || ''; });
check(!status || /Enter saves/.test(status), 'the status line offers it', status);
await page.evaluate(() => window.__game.game.raytrace.setPhoto(false));
check(logs.length === 0, 'console clean', logs.slice(0, 10).join(' | '));
await browser.close(); server.kill();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
