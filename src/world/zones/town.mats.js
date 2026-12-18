// town.mats.js: the square's own materials, added to the game's set before the town is built.
//
// Every big surface is a photographed one (CC0, assets/surfaces, see assets/SOURCES.md), tinted
// for what it stands for here: the same rusty iron photo is the 1912 ironwork painted bottle green
// in 1958 and now flaking back to black, the same peeling paint is the tram's cream and oxblood.
// Each gets withMacro's slow variation (materials.js), so 80 m of paving never shows its tile.
//
// Made only if the set lacks the name (so another builder of the town can share or replace any).
// The plane trees' leaf cards are painted here by code: no photo of a whole spray of leaves with
// its holes is in the repo yet (see "CC0 assets to look for" in docs/town.md).
import * as THREE from 'three';
import { loadSurface, photoMaterial } from '../../engine/textures/photo.js';
import { patchStandard } from '../../engine/materials.js';
import { rng } from '../../util.js';
import * as print from '../kit/print.js';

// [name, surface, photoMaterial options]
export const TOWN_MATERIALS = [
  ['sett', 'cobbles', { color: 0xc4bdb2, macro: 1.0, wet: true, roughness: 0.95 }],             // granite setts in fans
  ['granite', 'concrete_old', { color: 0xa8a49c, macro: 0.8, wet: true }],                       // curbs, plinths, the rails' granite
  ['sandstone', 'marble_white', { color: 0xe2cfae, macro: 0.9, roughness: 1 }],                   // the 1912 public buildings' cream stone
  ['sandstoneWorn', 'plaster_damaged', { color: 0xd8c6a4, macro: 0.9 }],                          // weathered stone, the fountain's rim
  ['ironGreen', 'iron_rusty', { color: 0x5d7a5e, metal: true, metalness: 0.3, macro: 0.8 }],      // 1958 bottle green over 1912 black
  ['ironBlack', 'iron_rusty', { color: 0x5a5450, metal: true, metalness: 0.4, macro: 0.6 }],
  ['zinc', 'iron_rusty', { color: 0xa4aaa6, metal: true, metalness: 0.25, macro: 0.7, roughness: 0.9 }],   // the bandstand's roof, the buvette's lead
  ['tramCream', 'paint_peeling', { color: 0xf0e2c0, macro: 0.6 }],
  ['tramOxblood', 'paint_peeling', { color: 0x8a3428, macro: 0.6 }],
  ['travertine', 'plaster_damaged', { color: 0xe8b680, macro: 1.0, wet: true, roughness: 0.8 }], // 47 years of lime from the warm water
  ['tufa', 'concrete_old', { color: 0xd6c8a4, macro: 1.2, wet: true }],   // pale lime rock, darker where the spray keeps it wet
  ['bronze', 'gold_worn', { color: 0x7f8a64, metal: true, roughness: 1.1, macro: 0.6 }],         // the lyre: bronze gone green
  ['bark', 'paint_peeling', { color: 0xa8a48a, macro: 0.9, roughness: 1 }],                       // plane bark flakes off in patches
  ['boards', 'planks_dark', { color: 0xb89a7a, macro: 0.7 }],                                     // the bandstand's floor, scaffold planks
  ['soffit', 'stage_boards', { color: 0xc8a882, macro: 0.5 }],                                    // the bandstand's tongue-and-groove ceiling
  ['marbleCounter', 'marble_white', { color: 0xe8e2d8, roughness: 0.5, macro: 0.5 }],
  ['brassTap', 'gold_worn', { color: 0xc09a58, metal: true, roughness: 0.6, macro: 0.3, env: 1.2 }],
  ['posterPaper', 'plaster_painted', { color: 0xe8dcc0, macro: 0.4 }],
  ['grass', 'moss', { color: 0x9cb070, macro: 1.0 }],
  ['enamel', 'plaster_painted', { color: 0x2c4a78, macro: 0.2, roughness: 0.5 }],                  // enamel signs: white on blue
  // the salvage company's van and kit (docs/dive.md)
  ['vanPaint', 'paint_peeling', { color: 0x8f9c94, macro: 0.7, roughness: 0.8 }],                // faded grey-green van paint
  ['rubber', 'concrete_old', { color: 0x2a2826, macro: 0.3, roughness: 0.95 }],                  // tyres, the wetsuit, hoses
  ['tankYellow', 'paint_peeling', { color: 0xd9a632, macro: 0.4, roughness: 0.6 }],              // dive cylinders, fins, spray paint
  ['tailRed', 'paint_peeling', { color: 0xa8301e, macro: 0.3, roughness: 0.5 }],                 // tail lamps, the compressor's motor
];

// The leaf cards of the plane trees: a 512 px picture of a spray of five-lobed leaves, yellowing at
// the edges (late September), with holes between them (alpha), so a crown of 30-odd cards reads
// as thousands of leaves. Painted once.
function leafTexture() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), R = rng(1912);
  g.clearRect(0, 0, N, N);
  const leaf = (x, y, s, a, col) => {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s);
    g.fillStyle = col; g.beginPath();
    // five lobes: a plane (Platanus) leaf, palm-shaped
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * Math.PI * 1.25 - Math.PI * 1.125, r = i % 2 ? 0.55 : 1;
      const px = Math.cos(t) * r, py = Math.sin(t) * r;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.lineTo(0, 0.35); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(60,50,20,0.35)'; g.lineWidth = 0.04; g.beginPath(); g.moveTo(0, 0.35); g.lineTo(0, -0.9); g.stroke();
    g.restore();
  };
  for (let i = 0; i < 160; i++) {
    const x = N * (0.08 + R() * 0.84), y = N * (0.08 + R() * 0.84), d = Math.hypot(x / N - 0.5, y / N - 0.5);
    if (d > 0.46) continue;
    const yellow = R(), h = 70 + yellow * -35 + R() * 10, l = 26 + R() * 14 + yellow * 12;
    leaf(x, y, 18 + R() * 16, R() * 6.28, `hsl(${h}, ${45 + R() * 20}%, ${l}%)`);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// The square's own lettering, painted once into one picture (one material, one draw call for
// every sign): enamel street signs, the tram's route board and number, the stop's sign, the stop's
// clock face (stopped at 21:47, like every electric clock in the quarter), Adèle's plaque.
// Cells are [x, y, w, h] in a 1024 x 1024 picture; signUV turns one into texture coordinates.
export const SIGN_CELLS = {
  street: [0, 0, 512, 128],        // PLACE DU KURSAAL: white on blue enamel, chipped
  route: [512, 0, 512, 128],       // 1  GARE - KURSAAL: the tram's route board
  stop: [0, 128, 256, 128],        // KURSAAL: the stop's flag
  number: [256, 128, 128, 128],    // 12: the tram's number
  clock: [384, 128, 256, 256],     // the stop's clock: 21:47
  plaque: [640, 128, 384, 192],    // Adèle's bronze plaque
  rueParc: [0, 256, 384, 96],      // RUE DU PARC
  buvette: [0, 384, 1024, 128],    // BUVETTE DE LA SOURCE: gilt on green
  closed: [0, 512, 512, 256],      // the duty sheet on the tram's controller (town.note.tramSheet)
  fermeture: [512, 512, 512, 256], // a painted board on the scaffold: TRAVAUX
  company: [0, 800, 1024, 192],    // the salvage company's name on the van's sides
};
export const signUV = (name) => { const [x, y, w, h] = SIGN_CELLS[name]; return [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024]; };

function signTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), R = rng(47);
  g.fillStyle = '#6d6a62'; g.fillRect(0, 0, 1024, 1024);
  const box = (name, bg, fg, text, font, { border = null, chips = 0 } = {}) => {
    const [x, y, w, h] = SIGN_CELLS[name];
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    if (border) { g.strokeStyle = border; g.lineWidth = Math.max(4, h * 0.06); g.strokeRect(x + h * 0.08, y + h * 0.08, w - h * 0.16, h - h * 0.16); }
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = text.split('\n');
    lines.forEach((t, i) => g.fillText(t, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * h / (lines.length + 0.6)));
    // chips in the enamel: black iron shows through, rust runs from each
    for (let k = 0; k < chips; k++) {
      const cx = x + R() * w, cy = y + R() * h, r = 2 + R() * 7;
      g.fillStyle = '#1e1a18'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.fillStyle = 'rgba(120,60,30,0.35)'; g.fillRect(cx - r * 0.4, cy, r * 0.8, r * (2 + R() * 4));
    }
  };
  box('street', '#22406e', '#f1eee4', 'PLACE DU KURSAAL', 'bold 64px Georgia, serif', { border: '#f1eee4', chips: 14 });
  box('rueParc', '#22406e', '#f1eee4', 'RUE DU PARC', 'bold 52px Georgia, serif', { border: '#f1eee4', chips: 8 });
  box('route', '#efe8d4', '#1b1712', '1   GARE \u2013 KURSAAL', 'bold 66px Helvetica, Arial, sans-serif', { chips: 4 });
  box('stop', '#efe8d4', '#7a2a20', 'KURSAAL', 'bold 52px Helvetica, Arial, sans-serif', { border: '#7a2a20', chips: 3 });
  box('number', '#8a3428', '#f0e2c0', '12', 'bold 84px Georgia, serif');
  box('buvette', '#24402e', '#d8b060', 'BUVETTE  DE  LA  SOURCE', 'bold 88px Georgia, serif', { chips: 10 });
  box('fermeture', '#c9b48a', '#3a2a1a', 'TRAVAUX\nENTREPRISE RIGAL', 'bold 70px Helvetica, Arial, sans-serif', { chips: 6 });
  box('closed', '#e6dcc2', '#2a2420', 'TRAMWAYS D\u2019AIGUECREUSE\nService du 23 mars 1979\nVoiture 12 \u2013 22 h 15 retour\n21 h 47 courant coup\u00e9', '30px Courier New, monospace');
  // the plaque: bronze, raised letters, streaked white by the pigeons on the cornice above
  {
    const [x, y, w, h] = SIGN_CELLS.plaque;
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#6a5a38'); gr.addColorStop(1, '#4a3e26');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.strokeStyle = '#8a7a50'; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, w - 20, h - 20);
    g.fillStyle = '#c8b480'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 34px Georgia, serif'; g.fillText('BUVETTE DE LA SOURCE', x + w / 2, y + 50);
    g.font = 'italic 30px Georgia, serif'; g.fillText('1912', x + w / 2, y + 92);
    g.font = '24px Georgia, serif'; g.fillText('A. FONTANIEU', x + w / 2, y + 130); g.fillText('ing\u00e9nieure des eaux', x + w / 2, y + 160);
    for (let k = 0; k < 9; k++) { const sx = x + 30 + R() * (w - 60); g.fillStyle = 'rgba(235,232,220,0.75)'; g.fillRect(sx, y, 3 + R() * 6, 30 + R() * 140); }
  }
  // the salvage company's name, brush-painted on the van's grey-green sides; the company is new to
  // the job and the van is not: the letters are newer than the paint under them
  {
    const [x, y, w, h] = SIGN_CELLS.company;
    g.fillStyle = '#86928a'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${60 + R() * 40},${70 + R() * 30},${60 + R() * 30},${0.05 + R() * 0.12})`; g.fillRect(x + R() * w, y + R() * h, 2 + R() * 30, 1 + R() * 3); }
    g.fillStyle = '#1d2a3c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 76px Helvetica, Arial, sans-serif'; g.fillText('RENFLOUAGE DU LITTORAL', x + w / 2, y + 70);
    g.font = 'italic 34px Georgia, serif'; g.fillText('plong\u00e9e \u00b7 r\u00e9cup\u00e9ration \u00b7 tous travaux sous l\u2019eau', x + w / 2, y + 140);
    // a wave under the name, and scratches through the paint where crates were dragged out
    g.strokeStyle = '#1d2a3c'; g.lineWidth = 5; g.beginPath();
    for (let i = 0; i <= 60; i++) { const px = x + 150 + i * 12.3, py = y + 108 + Math.sin(i * 0.6) * 5; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.stroke();
    for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(210,205,190,${0.2 + R() * 0.3})`; g.lineWidth = 1 + R() * 2; const sx = x + R() * w, sy = y + R() * h; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + 20 + R() * 80, sy + (R() - 0.5) * 8); g.stroke(); }
  }
  // the clock: white dial, black numerals, the hands at 21:47 (the minute hand on 47)
  {
    const [x, y, w] = SIGN_CELLS.clock, cx = x + w / 2, cy = y + w / 2, r = w * 0.46;
    g.fillStyle = '#2a2622'; g.fillRect(x, y, w, w);
    g.fillStyle = '#ece6d6'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = '#1a1612'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#1a1612'; g.font = 'bold 26px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(String(i), cx + Math.sin(a) * r * 0.78, cy - Math.cos(a) * r * 0.78); }
    const hand = (a, len, wd) => { g.lineWidth = wd; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len); g.stroke(); };
    hand(((9 + 47 / 60) / 12) * Math.PI * 2, r * 0.5, 7); hand((47 / 60) * Math.PI * 2, r * 0.78, 4);
    g.fillStyle = 'rgba(90,80,60,0.25)'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();     // grime on the glass
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export async function townMaterials(mats, { size = 1024, anisotropy = 4, quality = 'medium' } = {}) {
  // the printed matter (posters, the closure notice, programmes, tickets, newspapers: kit/print.js)
  if (typeof document !== 'undefined') await print.load({ quality, anisotropy }).catch((e) => console.warn('Hollow Spring: print atlas', e.message));
  const todo = TOWN_MATERIALS.filter(([n]) => !mats[n]);
  const names = [...new Set(todo.map((m) => m[1]))];
  const sets = await Promise.all(names.map((n) => loadSurface(n, { anisotropy }).catch(() => null)));
  const by = Object.fromEntries(names.map((n, i) => [n, sets[i]]));
  for (const [name, surface, opts] of todo) {
    const t = by[surface];
    if (t) mats[name] = photoMaterial(name, t, opts);
    else { const m = new THREE.MeshStandardMaterial({ color: opts.color ?? 0x888888, roughness: 0.9 }); m.name = name; mats[name] = patchStandard(m); }
  }
  // the Lyre Fountain's basin: the same stone, lit by the probe grid and the live sun instead of
  // the light map (its turned outer face came out of the bake black)
  if (!mats.sandstoneBasin && mats.sandstoneWorn) {
    const m = mats.sandstoneWorn.clone(); m.name = 'sandstoneBasin';
    m.userData = Object.assign({}, mats.sandstoneWorn.userData, { lightmap: false });
    mats.sandstoneBasin = patchStandard(m);
  }
  // The tram rails and their granite band, 2-6 mm proud of the setts: left out of the bake
  // (bakeDecal: they neither block nor take its light) and lit by the probe grid instead.
  // Baked as solid things, the setts under them came out black, and at 6 pixels a metre that
  // black bled out round the rails as dark patches all along the track. Baked as decals, each
  // metre of band was a patch of 3 x 6 pixels, and neighbouring patches came out up to four
  // times apart: a checkerboard down the track wherever it lay in shadow.
  for (const [name, from] of [['railIron', 'ironBlack'], ['graniteBand', 'granite']]) if (!mats[name] && mats[from]) {
    const m = mats[from].clone(); m.name = name;
    m.userData = Object.assign({}, mats[from].userData, { bakeDecal: true, lightmap: false });
    mats[name] = patchStandard(m);
  }
  if (!mats.planeLeaves && typeof document !== 'undefined') {
    const m = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
    m.name = 'planeLeaves'; m.userData.texScale = 1; m.userData.lightmap = false;
    mats.planeLeaves = patchStandard(m);
  }
  if (!mats.townSigns && typeof document !== 'undefined') {
    const m = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
    m.name = 'townSigns'; m.userData.texScale = 1;
    mats.townSigns = patchStandard(m);
  }
  // the dark behind a grating or a blown-open door: nothing reflects in there
  if (!mats.voidDark) { const m = new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 1 }); m.name = 'voidDark'; m.userData.texScale = 1; mats.voidDark = patchStandard(m); }
  // The buvette's glass: clear above, frosted (acid-etched) below 1.2 m, as in a 1912 pavilion:
  // milky, nearly opaque, still letting the light through.
  if (!mats.frosted) {
    const m = new THREE.MeshStandardMaterial({ color: 0xe4e6e0, roughness: 0.55, metalness: 0, transparent: true, opacity: 0.82,
      depthWrite: false, side: THREE.DoubleSide, map: mats.glass ? mats.glass.map : null });
    m.forceSinglePass = true;   // (one draw for both faces, as the glass: src/engine/materials.js)
    m.name = 'frosted'; m.userData.texScale = mats.glass ? mats.glass.userData.texScale : 1; m.userData.lightmap = false;
    mats.frosted = patchStandard(m);
  }
  return mats;
}
