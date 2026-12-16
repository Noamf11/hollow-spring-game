// Draws single sheets to PNG files for looking at while working on them (no atlas, no packing):
//   node tools/print/preview.js [--port 8211] [--scale 1] [--flat] [name-or-prefix ...]
// Writes shots/print/preview/<name>.png: the aged sheet over grey, lit from the top left by its
// normal map (--flat: colour only).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const port = Number(opt('port', 8211)), scale = Number(opt('scale', 1));
const flat = argv.includes('--flat'); if (flat) argv.splice(argv.indexOf('--flat'), 1);
const out = path.join(root, 'shots/print/preview');
fs.mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch();
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text()); });
page.on('pageerror', (e) => logs.push(e.stack || e.message));
try {
  await page.goto(`http://127.0.0.1:${port}/tools/print/studio.html`);
  await page.waitForFunction(() => window.studio && window.studio.ready, null, { timeout: 60000 });
  const list = await page.evaluate(() => window.studio.list());
  const want = list.filter((s) => !argv.length || argv.some((a) => s.name === a || s.name.startsWith(a)));
  for (const s of want) {
    const t0 = Date.now();
    const url = await page.evaluate(([n, p, lit]) => window.studio.preview(n, p, lit), [s.name, s.ppm * scale, !flat]);
    fs.writeFileSync(path.join(out, s.name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`${s.name}  ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
} catch (e) { console.log('FAILED', e.message); }
for (const l of logs) console.log('[console]', l.slice(0, 500));
await browser.close(); server.kill();
