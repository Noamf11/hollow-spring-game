// Builds the printed-matter atlases of the Kursaal (build time only):
//   node tools/print/build.js [--port 8210] [--pages 4] [--budget 10] [--q 86] [--nq 88] [--only name,...]
//
// 1. fetches the OFL typefaces into .cache/fonts (tools/print/fonts.js) if they are missing;
// 2. opens tools/print/studio.html in headless Chromium, which draws every sheet on a canvas
//    and ages it (tools/print/lib/age.js);
// 3. packs the sheets onto 2048 px pages (tools/print/pack.js). Every sheet has its own
//    resolution (pixels per metre: posters less than a ticket you read at arm's length); if
//    they do not fit on --pages pages, all of them shrink a little and it tries again;
// 4. writes assets/print/print<N>.webp (colour + cut-out alpha) and print<N>_n.webp (normal +
//    roughness in alpha) with tools/print/encode.py, and assets/print/index.json:
//      name -> { page, rect: [x, y, w, h] px (top-left origin), size: [w, h] metres, kind, back }
//    Each page also holds small swatches of plain aged paper ("back.<paper>"), so a sheet whose
//    back shows (a curled programme on the floor) finds its back on its own page;
// 5. makes a contact sheet of every sheet as stored in the atlas: shots/print/contact.png.
// Fails if the pages together are over --budget MB.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { fetchFonts } from './fonts.js';
import { pack, overlaps } from './pack.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const port = Number(arg('port', 8210)), maxPages = Number(arg('pages', 4)), budget = Number(arg('budget', 10));
const SIZE = 2048, PAD = 6, BACK = 128;
const OUT = path.join(root, 'assets/print'), RAW = path.join(root, '.cache/print');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(RAW, { recursive: true });

await fetchFonts({ log: () => {} });
const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch();
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text()); });
page.on('pageerror', (e) => logs.push(e.stack || e.message));
const finish = async (code) => { await browser.close(); server.kill(); process.exit(code); };

await page.goto(`http://127.0.0.1:${port}/tools/print/studio.html`);
await page.waitForFunction(() => window.studio && window.studio.ready, null, { timeout: 120000 });
const list = await page.evaluate(() => window.studio.list());
const t0 = Date.now();

// ---- fit everything on the pages: all sheets scale together (their ppm times one factor). If
// they fit at the starting scale, grow until they no longer do (use the room the budget gives);
// if not, shrink until they do.
const dims = (s, k) => [Math.round((s.size[0] * s.ppm * k) / 1000), Math.round((s.size[1] * s.ppm * k) / 1000)];
// a sheet that could show its back (a programme on the floor) needs plain paper of its kind on
// its page; enamel and plastic never show a back
const backPaper = (s) => s.back || (['enamel', 'plastic'].includes(s.paper) ? null : s.paper);
// Every page keeps a strip at its bottom right for those swatches, one slot per kind of paper,
// so they always fit however full the page is.
const PAPERS_WITH_BACKS = [...new Set(list.map(backPaper).filter(Boolean))].sort();
const SLOT = BACK + PAD * 2, STRIP_W = SLOT * PAPERS_WITH_BACKS.length;
function tryLayout(k) {
  const items = list.map((s) => { const [w, h] = dims(s, k); return { name: s.name, w, h }; });
  const start = Array.from({ length: maxPages }, () => ({ free: [{ x: 0, y: 0, w: SIZE, h: SIZE - SLOT }, { x: 0, y: SIZE - SLOT, w: SIZE - STRIP_W, h: SLOT }] }));
  const res = pack(items, { size: SIZE, pad: PAD, maxPages, pages: start });
  if (!res) return null;
  const used = Math.max(...Object.values(res.rects).map((r) => r.page)) + 1;
  const backs = {};
  for (let p = 0; p < used; p++) {
    const papers = new Set(list.filter((s) => res.rects[s.name].page === p).map(backPaper).filter(Boolean));
    PAPERS_WITH_BACKS.forEach((paper, i) => {
      if (papers.has(paper)) backs[`back.${paper}.${p}`] = { page: p, x: SIZE - STRIP_W + i * SLOT + PAD, y: SIZE - SLOT + PAD, w: BACK, h: BACK, paper };
    });
  }
  return { ...res, pages: used, backs };
}
let scale = Number(arg('scale', 1)), layout = tryLayout(scale);
if (layout) {
  for (let tries = 0; tries < 30; tries++) { const next = tryLayout(scale * 1.03); if (!next) break; scale *= 1.03; layout = next; }
} else {
  for (let tries = 0; tries < 60 && !layout; tries++) { scale *= 0.97; layout = tryLayout(scale); }
}
if (!layout) { console.log('FAILED: the sheets do not fit on', maxPages, 'pages'); await finish(1); }
console.log(`${list.length} sheets on ${layout.pages} pages at ${(scale * 100).toFixed(0)} % of their drawn resolution`);

// ---- draw every sheet and copy it onto its page
const pagesC = [], pagesN = [];
for (let p = 0; p < layout.pages; p++) {
  const c = new Uint8Array(SIZE * SIZE * 4), n = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) { n[i * 4] = 128; n[i * 4 + 1] = 128; n[i * 4 + 2] = 255; n[i * 4 + 3] = 230; }
  pagesC.push(c); pagesN.push(n);
}
const blit = (dst, src, r, W) => { for (let y = 0; y < r.h; y++) dst.set(src.subarray(y * W * 4, (y + 1) * W * 4), ((r.y + y) * SIZE + r.x) * 4); };
const only = arg('only', null) ? new Set(arg('only').split(',')) : null;
for (const s of list) {
  if (only && !only.has(s.name)) continue;
  const r = layout.rects[s.name];
  const res = await page.evaluate(([n, ppm]) => window.studio.render(n, ppm), [s.name, s.ppm * scale]);
  if (res.W !== r.w || res.H !== r.h) { console.log(`FAILED: ${s.name} drew ${res.W} x ${res.H}, packed as ${r.w} x ${r.h}`); await finish(1); }
  blit(pagesC[r.page], Buffer.from(res.rgba, 'base64'), r, res.W);
  blit(pagesN[r.page], Buffer.from(res.nrm, 'base64'), r, res.W);
  process.stdout.write('.');
}
console.log(` drawn in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
// plain paper swatches for backs: a blank sheet of that paper, aged, without ink
for (const [name, r] of Object.entries(layout.backs)) {
  const res = await page.evaluate(([paper, px]) => window.studio.renderBack(paper, px), [r.paper, BACK]);
  blit(pagesC[r.page], Buffer.from(res.rgba, 'base64'), r, res.W);
  blit(pagesN[r.page], Buffer.from(res.nrm, 'base64'), r, res.W);
}

// ---- spread each sheet's edge colours into the empty space round it, so texture filtering and
// mipmaps at a sheet's (torn) edge average with the paper's own colour, never with black
function dilate(c) {
  const N = SIZE * SIZE, filled = new Uint8Array(N);
  for (let i = 0; i < N; i++) filled[i] = c[i * 4 + 3] > 8 ? 1 : 0;
  for (let pass = 0; pass < 10; pass++) {
    const next = filled.slice();
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      if (filled[i]) continue;
      let r = 0, g = 0, b = 0, k = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < SIZE - 1 ? i + 1 : -1, y > 0 ? i - SIZE : -1, y < SIZE - 1 ? i + SIZE : -1]) {
        if (j >= 0 && filled[j]) { r += c[j * 4]; g += c[j * 4 + 1]; b += c[j * 4 + 2]; k++; }
      }
      if (k) {
        c[i * 4] = r / k; c[i * 4 + 1] = g / k; c[i * 4 + 2] = b / k; next[i] = 1;
        // just outside an edge: a little alpha (still far below the cut-out threshold), so a
        // browser that stores pictures premultiplied keeps this colour too
        if (pass < 2) c[i * 4 + 3] = 20;
      }
    }
    filled.set(next);
  }
}
for (const c of pagesC) dilate(c);

// ---- check the layout, write the pages and the index
const all = Object.entries({ ...layout.rects, ...layout.backs });
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (overlaps(all[i][1], all[j][1])) { console.log('FAILED: overlap', all[i][0], all[j][0]); await finish(1); }
for (let p = 0; p < layout.pages; p++) {
  fs.writeFileSync(path.join(RAW, `page${p}.rgba`), pagesC[p]);
  fs.writeFileSync(path.join(RAW, `page${p}.nrm`), pagesN[p]);
}
for (const f of fs.readdirSync(OUT)) if (/^print\d+(_n)?\.webp$/.test(f)) fs.rmSync(path.join(OUT, f));
execFileSync('python3', ['-I', path.join(root, 'tools/print/encode.py'), 'pages', RAW, OUT, String(layout.pages), String(SIZE), arg('q', '86'), arg('nq', '88')], { stdio: 'inherit' });

const index = {
  version: 1,
  note: 'Made by tools/print/build.js. rect is [x, y, w, h] in pixels from the top-left of the page; size is the printed size in metres.',
  pageSize: SIZE, pad: PAD, scale: Number(scale.toFixed(4)),
  pages: Array.from({ length: layout.pages }, (_, p) => ({ color: `print${p}.webp`, normal: `print${p}_n.webp` })),
  sheets: {},
  backs: {},
};
for (const s of list) {
  const r = layout.rects[s.name];
  index.sheets[s.name] = { page: r.page, rect: [r.x, r.y, r.w, r.h], size: [s.size[0] / 1000, s.size[1] / 1000], kind: s.kind, paper: s.paper, ...(s.back ? { back: s.back } : {}), ...(s.rough ? { rough: s.rough } : {}) };
}
for (const [name, r] of Object.entries(layout.backs)) index.backs[name] = { page: r.page, rect: [r.x, r.y, r.w, r.h], paper: r.paper };
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));

let bytes = 0;
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.webp')) { const b = fs.statSync(path.join(OUT, f)).size; bytes += b; console.log(`  ${f}  ${(b / 1048576).toFixed(2)} MB`); }
console.log(`atlases: ${(bytes / 1048576).toFixed(2)} MB in all (budget ${budget} MB)`);
fs.mkdirSync(path.join(root, 'shots/print'), { recursive: true });
execFileSync('python3', ['-I', path.join(root, 'tools/print/encode.py'), 'contact', OUT, path.join(root, 'shots/print/contact.png')], { stdio: 'inherit' });
for (const l of logs) console.log('[console]', l.slice(0, 400));
await finish(bytes / 1048576 > budget || logs.length ? 1 : 0);
