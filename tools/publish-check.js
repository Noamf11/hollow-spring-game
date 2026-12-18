// Proves the game works when hosted, before it is published.
//   node tools/publish-check.js [--port 8140] [--gi 0] [--drop vendor/three/three.core.js]
// (--drop leaves one file out of the copy: a self-test that this check really fails.)
// 1. Picks exactly the files that get published (the game, its libraries, its assets; no tests,
//    tools or pictures) and writes them to shots/publish-files.json, ready for publishing.
// 2. Copies only those files to a separate folder and serves that folder.
// 3. Loads the game there in a headless browser and fails if any file is missing (HTTP 404), if
//    the page asks any other website for anything (the hosted page is not allowed to), or if
//    the console shows an error.
// The host's limits per publish: 256 files, 32 MiB per file, 64 MiB in all. A bigger page goes in
// parts (shots/publish-files-1.json, -2.json ...): the first replaces, the later ones add.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8140));

// What gets published. Everything else in the project stays out.
const INCLUDE = ['index.html', 'styles.css', 'manifest.webmanifest', 'src', 'vendor', 'assets'];
const SKIP = /(^|\/)(\.|node_modules\/)|\.map$/;            // hidden files, source maps
const walk = (rel) => {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return [rel];
  return fs.readdirSync(abs).flatMap((n) => walk(path.posix.join(rel, n)));
};
const files = INCLUDE.flatMap(walk).filter((f) => !SKIP.test(f)).sort();

const problems = [];
let total = 0;
for (const f of files) {
  const size = fs.statSync(path.join(root, f)).size;
  total += size;
  if (size > 32 * 1024 * 1024) problems.push(`${f} is ${(size / 1048576).toFixed(1)} MiB (limit 32 MiB per file)`);
}
// The page host serves only these types; any other file is refused and the whole publish with it.
const SERVED = /\.(html?|css|c?js|jsx|mjs|wasm|csv|cts|geojson|json|map|md|mts|tsx?|txt|webmanifest|xml|avif|gif|ico|jpe?g|png|svg|webp|otf|ttf|woff2?|mp3|mp4|ogg|wav|webm|pdf)$/i;
// (A name with no extension, like LICENSE, is served as plain text.)
for (const f of files) if (/\.[^/]*$/.test(f) && !SERVED.test(f)) problems.push(`${f}: the page host does not serve this file type`);
// More than one publish's worth (256 files or 64 MiB) is sent in parts: the first publish replaces
// the page's files, the later ones add the rest. The parts are written below, in order.
const parts = [[]];
let partBytes = 0;
for (const f of files) {
  const size = fs.statSync(path.join(root, f)).size;
  if (parts.at(-1).length >= 256 || partBytes + size > 60 * 1024 * 1024) { parts.push([]); partBytes = 0; }
  parts.at(-1).push(f); partBytes += size;
}
console.log(`${files.length} files, ${(total / 1048576).toFixed(2)} MiB`);

fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
fs.writeFileSync(path.join(root, 'shots/publish-files.json'),
  JSON.stringify(files.map((f) => ({ as: f, path: path.join(root, f) })), null, 1));
for (const f of fs.readdirSync(path.join(root, 'shots'))) if (/^publish-files-\d+\.json$/.test(f)) fs.rmSync(path.join(root, 'shots', f));
if (parts.length > 1) {
  parts.forEach((p, i) => fs.writeFileSync(path.join(root, `shots/publish-files-${i + 1}.json`),
    JSON.stringify(p.map((f) => ({ as: f, path: path.join(root, f) })), null, 1)));
  console.log(`Too many for one publish: send it in ${parts.length} parts, shots/publish-files-1.json first (mode replace), then the rest (mode patch).`);
}

// A clean copy holding only the published files.
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-publish-'));
const drop = arg('drop', null);
for (const f of files) {
  if (f === drop) continue;
  fs.mkdirSync(path.dirname(path.join(stage, f)), { recursive: true });
  fs.copyFileSync(path.join(root, f), path.join(stage, f));
}

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port), stage], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const origin = `http://127.0.0.1:${port}`;
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) problems.push(`asks another site: ${u}`); });
page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} for ${r.url().replace(origin, '')}`); });

// The hosted page gets no address options, only "#test"; gi=0 keeps this check fast.
const gi = arg('gi', '0');
const t0 = Date.now();
await page.goto(`${origin}/?gi=${gi}#test`);
try {
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });
} catch { problems.push('the game did not finish loading within 180 s'); }
const st = await page.evaluate(() => ({ ready: !!window.__game?.ready, errors: window.__game?.errors || [] }));
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s, ready ${st.ready}`);
if (!st.ready) problems.push('the game did not report ready');
for (const e of st.errors) problems.push('game error: ' + String(e).slice(0, 300));
// The ray tracer is loaded only when first wanted (never in test mode by itself): trace one
// sample of the view so its files are fetched here too, and checked like the rest.
if (st.ready) {
  const t1 = Date.now();
  const rt = await page.evaluate(() => window.__game.raytrace({ samples: 1, scale: 0.25 }).catch((e) => ({ ok: false, error: String(e) })));
  console.log(`ray tracer: ${rt && rt.ok ? `traced ${rt.tris} triangles in ${((Date.now() - t1) / 1000).toFixed(1)} s` : 'FAILED ' + JSON.stringify(rt)}`);
  if (!rt || !rt.ok) problems.push('the ray tracer did not run: ' + JSON.stringify(rt));
}
// The CC0 models are fetched only when a room places them: load a few here, so their packed
// files are checked on the hosted copy too.
if (st.ready && fs.existsSync(path.join(root, 'assets/models/index.json'))) {
  const r = await page.evaluate(async () => {
    try {
      const m = await import('/src/world/kit/models.js');
      const names = Object.keys(await m.modelIndex()).filter((k) => k !== '_about').slice(0, 3);
      const got = await m.loadModels(names);
      return { ok: names.every((n) => got[n]), names };
    } catch (e) { return { ok: false, error: String(e) }; }
  });
  console.log(`models: ${r.ok ? 'loaded ' + r.names.join(', ') : 'FAILED ' + r.error}`);
  if (!r.ok) problems.push('the models did not load: ' + JSON.stringify(r));
}
problems.push(...logs.map((l) => l.slice(0, 400)));

await browser.close();
server.kill();
fs.rmSync(stage, { recursive: true, force: true });
if (problems.length) { console.log('PROBLEMS:'); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log('OK: hosted copy loads, nothing missing, no outside requests, console clean.');
console.log('File list for publishing: shots/publish-files.json');
