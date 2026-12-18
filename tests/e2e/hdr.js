// HDR screens (src/engine/hdr.js), checked in a browser that reports an HDR screen.
//
// The browser here has no real HDR panel, but its WebGPU (SwiftShader) accepts the same
// brighter-than-white canvas a MacBook Pro's does, and Chrome can be told the screen is HDR
// ((dynamic-range: high), with --force-color-profile=hdr10). So this checks everything up to the panel itself:
//   - on an HDR screen the game turns HDR on by itself (settings: auto), on an ordinary one it does not;
//   - the WebGPU canvas is set to extended range;
//   - what it shows is the WebGL picture times the peak, to within half-float rounding;
//   - the sun, the sky by it and sunlit glints go above white, up to the peak and no further,
//     while everything darker looks as it does on an ordinary screen.
// What it cannot check: how bright the panel really gets. That needs the real Mac.
// One stand-in: this machine's software WebGPU loses its device as soon as the browser composites
// ANY WebGPU canvas onto the page (even a plain one with no WebGL beside it; tried 18 Dec 2026),
// so here the HDR canvas draws into a picture of its own size and format that is read back
// instead of being shown. The presenter's code runs unchanged; only the last hop to the screen is skipped.
//
//   node tests/e2e/hdr.js [--port 8163]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8163));

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
// (a browser told its screen is HDR10, as a MacBook Pro's XDR panel reports itself, or an ordinary one)
const launch = (hdrScreen) => chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--force-color-profile=' + (hdrScreen ? 'hdr10' : 'srgb')] });
let browser = null;
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const t0 = Date.now();
// 960 wide: a row of half floats is then a whole number of 256-byte blocks (WebGPU's rule for reading back)
const W = 960, H = 540, URL = `http://127.0.0.1:${port}/?test=1&q=medium&gi=0&w=${W}&h=${H}`;

async function open(hdrScreen) {
  if (browser) await browser.close();
  browser = await launch(hdrScreen);
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  if (hdrScreen) await page.addInitScript(() => {
    const own = new WeakMap();
    GPUCanvasContext.prototype.getCurrentTexture = function () {
      const c = this.canvas, cfg = this.getConfiguration();
      let t = own.get(this);
      if (!t || t.width !== c.width || t.height !== c.height) {
        if (t) t.destroy();
        t = cfg.device.createTexture({ size: [c.width, c.height], format: cfg.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        own.set(this, t); window.__hdrShown = t;
      }
      return t;
    };
  });
  const errors = [];
  page.on('console', (m) => { const t = m.text(); if (/GPU stall|GL Driver|WebGPU is experimental|powerPreference/.test(t)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(t.slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/HDR/.test(m.text())) console.log('      [page] ' + m.text().slice(0, 300)); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 600000 });
  return { page, errors };
}

try {
  // ------------------------------------------------------------------ an ordinary screen
  {
    const { page, errors } = await open(false);
    const r = await page.evaluate(() => ({ hdr: !!window.__game.game.hdr, canvas: !!document.getElementById('viewHDR'), peak: window.__game.game.post.fx.hdrPeak }));
    check(!r.hdr && !r.canvas && r.peak === 1, 'an ordinary screen: no HDR, the picture as always', JSON.stringify(r));
    check(!errors.length, 'no errors or warnings (ordinary screen)', errors.join(' | '));
    await page.close();
  }

  // ------------------------------------------------------------------ an HDR screen
  const { page, errors } = await open(true);
  const setup = await page.evaluate(() => {
    const G = window.__game.game, h = G.hdr;
    const cfg = h && h.ctx.getConfiguration ? h.ctx.getConfiguration() : null;
    return { media: matchMedia('(dynamic-range: high)').matches, active: !!(h && h.active), tm: cfg && cfg.toneMapping && cfg.toneMapping.mode, format: cfg && cfg.format, peak: G.post.fx.hdrPeak, setting: G.settings.hdr };
  });
  check(setup.media, 'the browser reports an HDR screen');
  check(setup.active && setup.setting === 'auto', 'HDR turns on by itself on an HDR screen', JSON.stringify(setup));
  check(setup.tm === 'extended' && setup.format === 'rgba16float', 'the HDR canvas shows brighter than white (extended, half float)');
  check(setup.peak === 4, 'the final pass leaves room up to 4 times white', String(setup.peak));

  // One view into the low sun (the van on the square), one indoors (the Great Hall's nave, whose
  // brightest things are below white even on an ordinary screen: there HDR must change nothing).
  for (const [zone, mark, sunny] of [['town', 'van', true], ['greatHall', 'nave', false]]) {
    const r = await page.evaluate(async ([zone, mark]) => {
      const g = window.__game, G = g.game, h = G.hdr, peak = h.peak;
      g.mark(zone, mark); if (g.settled) await g.settled(); g.step(4);
      const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const lum = (r, gg, b) => 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      // the WebGL picture right after it is drawn (it is only kept until the browser shows it)
      const grab = () => {
        g.step(1);
        const c = document.createElement('canvas'); c.width = G.canvas.width; c.height = G.canvas.height;
        const x = c.getContext('2d'); x.drawImage(G.canvas, 0, 0); return x.getImageData(0, 0, c.width, c.height).data;
      };
      // what the HDR canvas got from the presenter in that same frame (half floats)
      const readHDR = async () => {
        const d = h.device, t = window.__hdrShown, w = t.width, hh = t.height, bpr = Math.ceil(w * 8 / 256) * 256;
        const buf = d.createBuffer({ size: bpr * hh, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const enc = d.createCommandEncoder();
        enc.copyTextureToBuffer({ texture: t }, { buffer: buf, bytesPerRow: bpr }, [w, hh]);
        d.queue.submit([enc.finish()]);
        await buf.mapAsync(GPUMapMode.READ);
        const u = new Uint16Array(buf.getMappedRange().slice(0)); buf.unmap(); buf.destroy();
        const half = (v) => { const e = (v >> 10) & 31, f = v & 1023, m = e === 0 ? f * 2 ** -24 : (1 + f / 1024) * 2 ** (e - 15); return v >> 15 ? -m : m; };
        return { w, hh, row: bpr / 2, at: (x, y, k) => half(u[y * (bpr / 2) + x * 4 + k]) };
      };
      const hdr8 = grab(); const out = await readHDR();
      // 1. the HDR canvas = the WebGL picture (divided by the peak) times the peak
      let err = 0, n = 0, above = 0, maxL = 0;
      for (let y = 0; y < out.hh; y += 3) for (let x = 0; x < out.w; x += 3) {
        const i = (y * out.w + x) * 4, L = [0, 1, 2].map((k) => toLin(out.at(x, y, k)));
        const want = [0, 1, 2].map((k) => toLin(hdr8[i + k] / 255) * peak);
        for (let k = 0; k < 3; k++) err += Math.abs(L[k] - want[k]) / Math.max(0.02, want[k]);
        const l = lum(L[0], L[1], L[2]); if (l > 1) above++; if (l > maxL) maxL = l; n++;
      }
      // 2. the same view on an ordinary screen (peak 1) against HDR: dark and middle tones alike
      G.post.fx.hdrPeak = 1; const sdr8 = grab(); G.post.fx.hdrPeak = peak; grab();
      let sumS = 0, sumH = 0, cnt = 0, hiS = 0, hiH = 0, hiN = 0;
      for (let i = 0; i < sdr8.length; i += 4 * 7) {
        const s = lum(toLin(sdr8[i] / 255), toLin(sdr8[i + 1] / 255), toLin(sdr8[i + 2] / 255));
        const e = lum(toLin(hdr8[i] / 255), toLin(hdr8[i + 1] / 255), toLin(hdr8[i + 2] / 255)) * peak;
        if (s < 0.2) { sumS += s; sumH += e; cnt++; }
        if (s > 0.9) { hiS += s; hiH += e; hiN++; }
      }
      return { err: err / n / 3, share: above / n, maxL, darkS: sumS / cnt, darkH: sumH / cnt, hiS: hiN ? hiS / hiN : 0, hiH: hiN ? hiH / hiN : 0, hiN, peak };
    }, [zone, mark]);
    const tag = `${zone} ${mark}`;
    check(r.err < 0.02, `${tag}: the HDR canvas is the game's picture times the peak`, `mean error ${(r.err * 100).toFixed(2)} %`);
    check((!sunny || r.maxL > 1.5) && r.maxL <= r.peak * 1.02, `${tag}: ${sunny ? 'highlights above white, ' : ''}never past the peak`, `brightest ${r.maxL.toFixed(2)} x white`);
    check((!sunny || r.share > 0.0005) && r.share < (sunny ? 0.25 : 0.01), `${tag}: only the bright things go above white`, `${(r.share * 100).toFixed(3)} % of the picture`);
    check(Math.abs(r.darkH / r.darkS - 1) < 0.06, `${tag}: dark and middle tones as on an ordinary screen`, `mean ${r.darkS.toFixed(4)} ordinary, ${r.darkH.toFixed(4)} HDR`);
    check(!r.hiN || r.hiH > r.hiS * 1.3, `${tag}: what was white is brighter on an HDR screen`, `${r.hiN} samples: ${r.hiS.toFixed(2)} ordinary, ${r.hiH.toFixed(2)} HDR`);
  }
  check(!errors.length, 'no errors or warnings (HDR screen)', errors.join(' | '));
} catch (e) {
  check(false, 'the test ran', e.stack || String(e));
} finally {
  if (browser) await browser.close(); server.kill();
}
console.log(failed ? `\n${failed} failed  (${Math.round((Date.now() - t0) / 1000)} s)` : `\nall passed  (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(failed ? 1 : 0);
