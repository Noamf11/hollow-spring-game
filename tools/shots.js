// Takes pictures of the game in a headless browser (software rendering, so it is slow but
// needs no graphics card).   node tools/shots.js --q high --marks nave,poolside --time 0
// --lm 0 leaves out the baked light (live bounce light instead), for before/after pictures.
// --rt N also saves a path-traced picture of each bookmark (N samples per pixel, `<name>-rt.png`)
// next to the normal one; --rtscale sets its size as a share of the picture (default 1).
// Each bookmark also prints the video memory the game holds; --memtop 1 lists the largest items.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const q = arg('q', 'medium'), W = Number(arg('w', 960)), H = Number(arg('h', 540));
const zone = arg('zone', 'greatHall'), marks = arg('marks', 'all'), time = arg('time', null);
const out = path.resolve(arg('out', path.join(root, 'shots'))), tag = arg('tag', '');
const pre = arg('eval', null), steps = Number(arg('steps', 2)), port = Number(arg('port', 8123));
const rt = Number(arg('rt', 0)), rtScale = Number(arg('rtscale', 1));
fs.mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
const done = (code) => { server.kill(); process.exit(code); };
await new Promise((r) => setTimeout(r, 400));

const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t)) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&w=${W}&h=${H}${arg('gib', null) !== null ? '&gib=' + arg('gib') : ''}${arg('gi', null) !== null ? '&gi=' + arg('gi') : ''}${arg('lm', null) !== null ? '&lm=' + arg('lm') : ''}${arg('extra', null) ? '&' + arg('extra') : ''}`);
try {
  // (--timeout: seconds; the Kursaal's bounce light alone takes about 4 minutes on 4 cores without a graphics card)
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: Number(arg('timeout', 600)) * 1000 });
} catch (e) { console.log('TIMEOUT waiting for the game to start'); }
const st = await page.evaluate(() => ({ ready: window.__game?.ready, failed: window.__game?.failed, errors: window.__game?.errors }));
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(st).slice(0, 3000));
if (st.ready) {
  if (time !== null) await page.evaluate((t) => window.__game.setTime(t), Number(time));
  if (pre) console.log('eval ->', JSON.stringify(await page.evaluate(pre)));
  if (arg('sheet', null)) { const u = await page.evaluate(() => window.__game.texSheet(256)); fs.writeFileSync(path.join(out, 'textures.png'), Buffer.from(u.split(',')[1], 'base64')); }
  const list = marks === 'none' ? [] : marks === 'all' ? await page.evaluate((z) => window.__game.marks(z), zone) : marks.split(',');
  for (const m of list) {
    const t1 = Date.now();
    // (a district of the Deep loads its baked light as it streams in: wait for it)
    await page.evaluate(async ([z, mk]) => { window.__game.mark(z, mk); if (window.__game.settled) await window.__game.settled(); }, [zone, m]);
    const url = await page.evaluate(([z, mk, n]) => { window.__game.mark(z, mk); window.__game.step(n); window.__game.game.post.snapAdapt = true; window.__game.step(1); return window.__game.shot(); }, [zone, m, steps]);
    const file = path.join(out, `${zone}-${m}${tag ? '-' + tag : ''}.png`);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    const info = await page.evaluate(() => window.__game.info()), st2 = await page.evaluate(() => window.__game.stats());
    console.log(`${path.basename(file)}  ${((Date.now() - t1) / 1000).toFixed(1)} s  calls ${info.calls} tris ${info.tris} (zone ${info.zoneTris}, probe copy ${info.proxyTris})  dark ${st2.dark}%  bright ${st2.bright}%  mean ${st2.mean}  warm hi/lo ${st2.warmHi}/${st2.warmLo}  spread ${st2.spread} stops`);
    // video memory the game holds (src/debug/gpumem.js): the budget is 1.5 GB at q=medium
    const g = info.gpu;
    if (g) console.log(`  video memory ${g.total} MB: textures ${g.textures} MB (${g.textureCount}), render targets ${g.targets} MB (${g.targetCount}), buffers ${g.buffers} MB (${g.bufferCount})${arg('memtop', null) ? '\n    ' + g.top.join('\n    ') : ''}`);
    if (rt > 0) {
      // same bookmark, same frame: only the picture underneath the film grade changes
      const t2 = Date.now();
      const res = await page.evaluate(async ([n, sc]) => {
        const G = window.__game, r = await G.raytrace({ samples: n, scale: sc });
        G.game.post.snapAdapt = true; G.game.render();
        return { r, url: G.shot() };
      }, [rt, rtScale]);
      const rtFile = path.join(out, `${zone}-${m}${tag ? '-' + tag : ''}-rt.png`);
      if (res.r && res.r.ok) fs.writeFileSync(rtFile, Buffer.from(res.url.split(',')[1], 'base64'));
      const st3 = await page.evaluate(() => window.__game.stats());
      console.log(`${path.basename(rtFile)}  ${((Date.now() - t2) / 1000).toFixed(1)} s  ${res.r && res.r.ok ? `${res.r.samples} samples at ${res.r.size.join('x')}  traced ${res.r.tris} tris, ${res.r.materials} materials, ${res.r.lights} lights` : 'NOT traced: ' + JSON.stringify(res.r)}  mean ${st3.mean}  spread ${st3.spread} stops`);
      await page.evaluate(() => window.__game.raytrace(false));
    }
  }
}
for (const l of logs.slice(0, 60)) console.log(l.slice(0, 1500));
await browser.close();
done(st.ready && !logs.some((l) => l.startsWith('[pageerror]') || l.startsWith('[error]')) ? 0 : 1);
