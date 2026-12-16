// Pictures of the kit test page (tools/check/kit.html): the worn room corner and every model.
//   node tools/check/kit-shots.js --port 8215 [--q high] [--w 1280 --h 720] [--marks corner,base]
//                                 [--out shots/kit] [--tag before]
// Prints, per picture, the draw calls and triangles and which models are in it; then every
// console message of the page. Fails if the page reports an error or a warning.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const q = arg('q', 'high'), W = Number(arg('w', 1280)), H = Number(arg('h', 720)), port = Number(arg('port', 8215));
const marks = arg('marks', 'all'), tag = arg('tag', ''), extra = arg('extra', '');
const out = path.resolve(arg('out', path.join(root, 'shots/kit')));
fs.mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t)) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
page.on('requestfailed', (r) => logs.push('[requestfailed] ' + r.url()));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/tools/check/kit.html?q=${q}&w=${W}&h=${H}${extra ? '&' + extra : ''}`);
try {
  await page.waitForFunction(() => window.__check && (window.__check.ready || window.__check.failed), null, { timeout: 400000 });
} catch (e) { logs.push('[error] TIMEOUT waiting for the page'); }
const st = await page.evaluate(() => ({ ready: window.__check?.ready, failed: window.__check?.failed, info: window.__check?.info }));
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`, st.failed ? 'FAILED ' + st.failed : '');
if (st.info) console.log(JSON.stringify({ wear: st.info.wear, models: st.info.models, sets: st.info.sets, zoneTris: st.info.zoneTris }));
if (st.ready) {
  const list = marks === 'all' ? await page.evaluate(() => Object.keys(window.__check.marks)) : marks.split(',');
  for (const m of list) {
    const t1 = Date.now();
    const r = await page.evaluate((mk) => window.__check.shot(mk), m);
    const file = path.join(out, `kit-${m}${tag ? '-' + tag : ''}-${q}.png`);
    fs.writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'));
    console.log(`${path.relative(root, file)}  ${((Date.now() - t1) / 1000).toFixed(1)} s  calls ${r.calls} tris ${r.tris}${r.shown ? '  models: ' + r.shown.join(', ') : ''}`);
  }
}
for (const l of logs.slice(0, 80)) console.log(l.slice(0, 1500));
await browser.close();
server.kill();
const bad = logs.filter((l) => /^\[(error|warning|pageerror|requestfailed)\]/.test(l));
console.log(bad.length ? `console: ${bad.length} errors or warnings` : 'console: clean');
process.exit(st.ready && !bad.length ? 0 : 1);
