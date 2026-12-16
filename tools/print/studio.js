// The print studio (build time only): loads the typefaces from .cache/fonts, then draws and ages
// any sheet on request from tools/print/build.js. Exposes:
//   window.studio.list()                  -> [{ name, size [mm], ppm, kind, group, paper }]
//   window.studio.render(name, ppm)       -> { W, H, rgba, nrm } (base64 of raw RGBA bytes)
//   window.studio.preview(name, ppm)      -> a PNG data URL of the aged sheet on grey (for looking)
import { sheetCanvas, rng } from './lib/core.js';
import { age } from './lib/age.js';
import { SHEETS } from './sheets/index.js';

async function loadFonts() {
  const list = await (await fetch('/.cache/fonts/fonts.json')).json();
  const jobs = [];
  for (const [family, files] of Object.entries(list)) for (const f of files) {
    const d = { style: f.style === 'italic' ? 'italic' : 'normal' };
    if (f.axes && f.axes.wght) d.weight = `${f.axes.wght[0]} ${f.axes.wght[1]}`; else d.weight = String(f.weight);
    if (f.axes && f.axes.wdth) d.stretch = `${f.axes.wdth[0]}% ${f.axes.wdth[1]}%`;
    const face = new FontFace(family, `url(/.cache/fonts/${f.file.split('/').map(encodeURIComponent).join('/')})`, d);
    jobs.push(face.load().then((ff) => document.fonts.add(ff)));
  }
  await Promise.all(jobs);
}

const byName = new Map(SHEETS.map((s) => [s.name, s]));

function toB64(arr) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.readAsDataURL(new Blob([arr]));
  });
}

function draw(name, ppm) {
  const s = byName.get(name);
  if (!s) throw new Error('no sheet ' + name);
  const sz = sizeOf(s), S = sheetCanvas(sz[0], sz[1], ppm);
  const R = rng(s.seed || 1);
  S.x.save(); s.draw(S, R); S.x.restore();
  const a = typeof s.age === 'function' ? s.age(R) : s.age || {};
  return age(S, a, rng((s.seed || 1) * 31 + 7));
}

// A sheet's size may depend on its type (a letter of the letter board is as wide as its glyph):
// then it is a function of a 2D context, called once the fonts are in.
const measure = document.createElement('canvas').getContext('2d');
const sizeOf = (s) => (typeof s.size === 'function' ? (s._size ??= s.size(measure).map((v) => Math.round(v * 10) / 10)) : s.size);

window.studio = {
  list: () => SHEETS.map((s) => ({ name: s.name, size: sizeOf(s), ppm: s.ppm, kind: s.kind || 'sheet', group: s.group || s.kind || 'misc', paper: (s.age && s.age.paper) || 'bond', back: s.back || null, rough: s.rough })),
  async render(name, ppm) {
    const r = draw(name, ppm);
    return { W: r.W, H: r.H, rgba: await toB64(r.rgba), nrm: await toB64(r.nrm) };
  },
  // A swatch of plain aged paper (no ink): the back of a sheet, px pixels square.
  async renderBack(paper, px) {
    const S = sheetCanvas(100, 100, px * 10), R = rng(paper.length * 13 + px);
    const r = age(S, { paper, tone: 0.5, edgeTone: 0.2, foxing: 0.4, dirt: paper === 'poster' ? 0.9 : 0.3, cockle: 0.1 }, R);
    return { W: r.W, H: r.H, rgba: await toB64(r.rgba), nrm: await toB64(r.nrm) };
  },
  // A quick look at one sheet: its colour over a grey card, lit by its normal map from the top left.
  preview(name, ppm, lit = true) {
    const r = draw(name, ppm), c = document.createElement('canvas');
    c.width = r.W; c.height = r.H;
    const x = c.getContext('2d'), d = x.createImageData(r.W, r.H);
    for (let i = 0; i < r.W * r.H; i++) {
      const a = r.rgba[i * 4 + 3] / 255;
      const nx = r.nrm[i * 4] / 127.5 - 1, ny = r.nrm[i * 4 + 1] / 127.5 - 1, nz = r.nrm[i * 4 + 2] / 127.5 - 1;
      const l = lit ? Math.max(0.2, 1 + (-nx * 0.6 + ny * 0.6 + (nz - 1) * 0.7) * 1.6) : 1;
      for (let k = 0; k < 3; k++) d.data[i * 4 + k] = r.rgba[i * 4 + k] * l * a + 70 * (1 - a);
      d.data[i * 4 + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    return c.toDataURL('image/png');
  },
};
await loadFonts();
window.studio.ready = true;
