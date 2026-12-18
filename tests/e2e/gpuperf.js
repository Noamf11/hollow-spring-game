// Frame times on whatever graphics chip the browser gets: every bookmark of every zone, at each
// quality asked for, at a real screen size. Made for a rented GPU (tools/bake/remote.js --play),
// where HS_ANGLE picks the chip's driver (e.g. --use-angle=vulkan); here it runs on SwiftShader,
// which only proves the script works.
//
//   node tests/e2e/gpuperf.js [--port 9270] [--q medium,ultra] [--w 1920] [--h 1080] [--frames 60]
//        [--zones town,deep.opera] [--out shots/gpu]
//
// A frame is one update and one draw, timed until the chip has finished it (a one-pixel read
// waits for that). The numbers are the mean and the slowest frame after 20 frames of warm-up,
// with the draw calls and triangles of the view, against the budgets of AGENTS.md.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const port = Number(arg('port', 9270)), W = Number(arg('w', 1920)), H = Number(arg('h', 1080));
const frames = Number(arg('frames', 60)), out = path.join(root, arg('out', 'shots/gpu'));
const quals = arg('q', 'medium,ultra').split(','), only = arg('zones', null);
// (AGENTS.md sets budgets for medium and ultra; low and high are timed, not judged)
const BUDGET = { low: [Infinity, Infinity], medium: [300, 600000], high: [Infinity, Infinity], ultra: [900, 3000000] };
fs.mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const angle = process.env.HS_ANGLE || '--use-angle=swiftshader';
const browser = await chromium.launch({ channel: process.env.HS_CHANNEL || undefined, args: ['--use-gl=angle', angle, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
  ...(process.env.HS_GPU_ARGS ? process.env.HS_GPU_ARGS.split(' ') : [])] });
const report = { angle, size: [W, H], frames, runs: {} };
let failed = 0;

for (const q of quals) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const logs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver|GPU stall/.test(m.text())) logs.push(m.text()); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/?test=1&q=${q}&w=${W}&h=${H}`);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 600000 });
  const loadS = (Date.now() - t0) / 1000;
  const chip = await page.evaluate(() => {
    const gl = window.__game.game.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
    return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  const zones = only ? only.split(',') : await page.evaluate(() => {
    const G = window.__game.game; return [...G.world.zones.keys(), ...(G.deep ? [...G.deep.streamer.entries.keys()] : [])].filter((v, i, a) => a.indexOf(v) === i);
  });
  console.log(`\n== ${q} at ${W}x${H} on ${chip} (loaded in ${loadS.toFixed(0)} s)`);
  const rows = [];
  for (const zone of zones) {
    const marks = await page.evaluate((z) => { const G = window.__game.game; G.goTo(z); return window.__game.marks(z); }, zone).catch(() => []);
    for (const m of marks) {
      await page.evaluate(async ([z, mk]) => { const g = window.__game; g.mark(z, mk); if (g.settled) await g.settled(); }, [zone, m]);
      const r = await page.evaluate(([z, mk, n]) => {
        const g = window.__game, G = g.game, gl = G.renderer.getContext(), px = new Uint8Array(4);
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        g.mark(z, mk);
        for (let i = 0; i < 20; i++) g.step(1);
        sync();
        const ms = [];
        for (let i = 0; i < n; i++) { const a = performance.now(); g.step(1); sync(); ms.push(performance.now() - a); }
        const info = g.info();
        ms.sort((a, b) => a - b);
        return { mean: ms.reduce((s, x) => s + x, 0) / n, p95: ms[Math.floor(n * 0.95) - 1] ?? ms[n - 1], max: ms[n - 1], calls: info.calls, tris: info.tris };
      }, [zone, m, frames]);
      const [bc, bt] = BUDGET[q];
      const within = r.calls <= bc && r.tris <= bt;
      rows.push({ zone, mark: m, ...r, within });
      console.log(`${(zone + ' ' + m).padEnd(34)} ${r.mean.toFixed(1).padStart(6)} ms  (${(1000 / r.mean).toFixed(0).padStart(4)} fps)  p95 ${r.p95.toFixed(1).padStart(6)}  calls ${String(r.calls).padStart(4)}  tris ${String(r.tris).padStart(8)}${within ? '' : '  OVER BUDGET'}`);
      if (!within) failed++;
    }
  }
  const means = rows.map((r) => r.mean).sort((a, b) => a - b);
  const sum = { views: rows.length, medianMs: means[Math.floor(means.length / 2)], worst: rows.reduce((a, b) => (b.mean > a.mean ? b : a), rows[0]),
    under16: rows.filter((r) => r.mean <= 1000 / 60).length, consoleLines: logs.length };
  report.runs[q] = { chip, loadS, rows, summary: sum, console: logs.slice(0, 20) };
  console.log(`-- ${q}: ${sum.views} views, median ${sum.medianMs?.toFixed(1)} ms, ${sum.under16} of ${sum.views} at 60 fps or better, slowest ${sum.worst?.zone} ${sum.worst?.mark} ${sum.worst?.mean.toFixed(1)} ms; console ${logs.length ? logs.length + ' lines' : 'clean'}`);
  if (logs.length) { failed++; console.log(logs.slice(0, 8).join('\n')); }
  await page.close();
}
fs.writeFileSync(path.join(out, 'perf.json'), JSON.stringify(report, null, 1));
console.log(failed ? `\n${failed} problem(s)` : '\nall views within budget, console clean');
await browser.close(); server.kill();
process.exit(failed ? 1 : 0);
