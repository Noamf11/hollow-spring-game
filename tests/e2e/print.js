// Browser test and pictures of the printed matter (src/world/kit/print.js) in its test room
// (tools/print/scene.html): posters on a wall, papers on the floor and a seat, sheets on water,
// the letter board. Fails on any console error or warning, on a missing file, or when the paper
// costs more than one draw call per atlas page.
//   node tests/e2e/print.js [--port 8212] [--q ultra] [--views wall,poster] [--out shots/print]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const port = Number(arg('port', 8212)), q = arg('q', 'ultra'), out = path.resolve(root, arg('out', 'shots/print'));
const W = Number(arg('w', 1280)), H = Number(arg('h', 720));
fs.mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
page.on('response', (r) => { if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url()}`); });
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };

const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/tools/print/scene.html?q=${q}&w=${W}&h=${H}`);
await page.waitForFunction(() => window.scene && (window.scene.ready || window.scene.error), null, { timeout: 240000 });
const err = await page.evaluate(() => window.scene.error);
check(!err, 'the test room builds', err ? err.slice(0, 600) : `${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (!err) {
  const views = arg('views', null) ? arg('views').split(',') : await page.evaluate(() => window.scene.views);
  for (const v of views) {
    const t1 = Date.now();
    const url = await page.evaluate((name) => window.scene.shot(name), v);
    const file = path.join(out, `scene-${v}-${q}.png`);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    const info = await page.evaluate(() => window.scene.info());
    console.log(`  ${path.relative(root, file)}  ${((Date.now() - t1) / 1000).toFixed(1)} s  calls ${info.calls}  tris ${info.tris}`);
  }
  const info = await page.evaluate(() => window.scene.info());
  const pages = JSON.parse(fs.readFileSync(path.join(root, 'assets/print/index.json'), 'utf8')).pages.length;
  check(info.printMeshes.length <= pages, 'all the paper is one mesh per atlas page', info.printMeshes.map((m) => `${m.name} ${m.tris} tris`).join(', '));
  check(info.sheets >= 30, 'at least 30 sheets in the atlas', `${info.sheets}`);
}
check(logs.length === 0, 'console clean', logs.slice(0, 10).join(' | '));
await browser.close(); server.kill();
console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
