// Every surface in the game is painted here by code: no image files are downloaded.
// A "painter" is a function that is asked, for each pixel, "what color, how bumpy, how shiny?"
// From its answers we build three textures per surface:
//   map          the color
//   normalMap    which way each pixel faces (makes flat walls look bumpy when light hits them)
//   roughnessMap how blurry reflections are (0 = mirror, 1 = chalk), plus how metallic it is
import * as THREE from 'three';
import { fbm, fbm2, ridged, worley, hash, vnoise } from './noise.js';
import { lerp, smoothstep, saturate, nextFrame } from '../../util.js';
import { ORNATE, DECALS, IVY_SHEET, INLAY, COFFER_SHEET, noiseData } from './ornate.js';

const W = [0, 0, 0];
const fract = (x) => x - Math.floor(x);
const mix3 = (o, r, g, b, t) => { o.r += (r - o.r) * t; o.g += (g - o.g) * t; o.b += (b - o.b) * t; };

// Splits the texture into n x n tiles. Returns which tile we are in and how far from its edge.
function grid(u, v, nu, nv, G) {
  const x = u * nu, y = v * nv;
  G.ix = Math.floor(x); G.iy = Math.floor(y);
  G.fx = x - G.ix; G.fy = y - G.iy;
  G.edge = Math.min(G.fx, 1 - G.fx, G.fy, 1 - G.fy);
  return G;
}
const G = { ix: 0, iy: 0, fx: 0, fy: 0, edge: 0 };

// ---------------------------------------------------------------- painters
// Each painter fills o = { r, g, b (color 0..1), h (height 0..1), rough (0..1), metal (0..1) }.

const PAINTERS = {
  // Glazed cream wall tiles, 12 cm, with grime and the odd chipped tile.
  tileCream: { scale: 0.96, normal: 2.2, paint(u, v, o) {
    grid(u, v, 8, 8, G);
    const id = hash(G.ix, G.iy, 11);
    const grout = 1 - smoothstep(0.028, 0.055, G.edge);
    const pillow = smoothstep(0.03, 0.2, G.edge);
    const shade = 0.94 + 0.09 * (id - 0.5) + 0.06 * (fbm(u, v, 8, 3, 5) - 0.5);
    o.r = 0.92 * shade; o.g = 0.88 * shade; o.b = 0.77 * shade;
    if (hash(G.ix, G.iy, 23) > 0.82) { o.r *= 0.95; o.g *= 0.97; o.b *= 0.9; }
    worley(u, v, 40, 3, W);
    const crack = (hash(G.ix, G.iy, 31) > 0.7 ? 1 : 0) * smoothstep(0.035, 0.0, W[1] - W[0]);
    const grime = saturate(smoothstep(0.48, 0.8, fbm(u, v, 3, 4, 77)) * 0.7 + smoothstep(0.55, 0.9, fbm2(u, v, 14, 2, 3, 91)) * 0.4);
    const chip = hash(G.ix, G.iy, 41) > 0.95 ? smoothstep(0.55, 0.35, fbm(u, v, 24, 2, 7)) : 0;
    mix3(o, 0.45, 0.37, 0.27, crack * 0.45);
    mix3(o, 0.52, 0.46, 0.38, chip * 0.8);
    o.r *= 1 - 0.34 * grime; o.g *= 1 - 0.36 * grime; o.b *= 1 - 0.42 * grime;
    mix3(o, 0.36, 0.33, 0.28, grout);
    // Tiles set by hand are never quite flush: each one leans a little its own way, so the
    // reflections on a tiled wall break up from tile to tile instead of forming one mirror.
    const tilt = 0.16 * (hash(G.ix, G.iy, 61) - 0.5) * (G.fx - 0.5) + 0.16 * (hash(G.ix, G.iy, 67) - 0.5) * (G.fy - 0.5);
    o.h = lerp(0.5 + 0.4 * pillow - 0.2 * chip + tilt, 0.22, grout);
    o.rough = lerp(0.1 + 0.3 * grime + 0.5 * chip, 0.93, grout);
    o.metal = 0;
  } },

  // Small pool tiles in several shades of teal.
  tileTeal: { scale: 0.8, normal: 1.8, paint(u, v, o) {
    grid(u, v, 16, 16, G);
    const id = hash(G.ix, G.iy, 3);
    const pal = id < 0.3 ? [0.07, 0.42, 0.47] : id < 0.55 ? [0.12, 0.53, 0.56] : id < 0.75 ? [0.05, 0.33, 0.42] : id < 0.93 ? [0.2, 0.62, 0.6] : [0.74, 0.86, 0.82];
    const grout = 1 - smoothstep(0.05, 0.1, G.edge);
    const k = 0.92 + 0.14 * hash(G.ix, G.iy, 9);
    o.r = pal[0] * k; o.g = pal[1] * k; o.b = pal[2] * k;
    const scum = smoothstep(0.5, 0.85, fbm(u, v, 4, 4, 15));
    o.r *= 1 - 0.25 * scum; o.g *= 1 - 0.2 * scum; o.b *= 1 - 0.25 * scum;
    mix3(o, 0.5, 0.54, 0.5, grout);
    const tilt = 0.12 * (hash(G.ix, G.iy, 61) - 0.5) * (G.fx - 0.5) + 0.12 * (hash(G.ix, G.iy, 67) - 0.5) * (G.fy - 0.5);
    o.h = lerp(0.55 + 0.35 * smoothstep(0.05, 0.25, G.edge) + tilt, 0.25, grout);
    o.rough = lerp(0.09 + 0.25 * scum, 0.9, grout);
    o.metal = 0;
  } },

  // Fan-shaped ("fish scale") mosaic made of tiny stones: gold rims, cream, teal, deep blue.
  mosaic: { scale: 1.4, normal: 1.6, paint(u, v, o) {
    grid(u, v, 32, 32, G);
    const cu = (G.ix + 0.5) / 32, cv = (G.iy + 0.5) / 32; // the pattern is read at each stone's center
    // Each "scale" is a fan whose center sits at the bottom middle of its cell. Rows are
    // shifted by half a cell, and the row above overlaps the one below.
    const s = 4, pv = cv * s, row = Math.floor(pv);
    const lx0 = fract(cu * s + (row & 1) * 0.5) - 0.5, ly0 = pv - row;
    let best = Math.sqrt(lx0 * lx0 + ly0 * ly0);
    const lx1 = fract(cu * s + ((row + 1) & 1) * 0.5) - 0.5, ly1 = pv - (row + 1);
    const d1 = Math.sqrt(lx1 * lx1 + ly1 * ly1);
    if (d1 < 0.62) best = d1;
    const band = Math.min(4, Math.floor(best * 7.5));
    const pal = [[0.07, 0.2, 0.36], [0.1, 0.44, 0.5], [0.3, 0.66, 0.62], [0.9, 0.86, 0.74], [0.8, 0.6, 0.22]][band];
    const k = 0.86 + 0.26 * hash(G.ix, G.iy, 5);
    o.r = pal[0] * k; o.g = pal[1] * k; o.b = pal[2] * k;
    const grout = 1 - smoothstep(0.07, 0.16, G.edge + 0.05 * (hash(G.ix, G.iy, 2) - 0.5));
    mix3(o, 0.3, 0.29, 0.26, grout);
    o.h = lerp(0.5 + 0.3 * hash(G.ix, G.iy, 8), 0.2, grout);
    o.rough = lerp(band === 4 ? 0.22 : 0.3, 0.9, grout);
    o.metal = band === 4 ? 0.85 * (1 - grout) : 0;
  } },

  // Honed limestone slabs, 60 x 40 cm, laid in a running bond: warm cream with a faint cloud
  // and the odd darker slab, worn smooth. (The hall's main floors are terrazzo, see ornate.js;
  // this is for the dais and the stair landings.)
  floorStone: { scale: 2.4, normal: 0.9, paint(u, v, o) {
    const row = Math.floor(v * 6), x = u * 4 + (row & 1) * 0.5;
    grid(x / 4, v, 4, 6, G);
    const id = hash(Math.floor(x) & 3, row, 41);
    const cloud = fbm(u, v, 6, 4, 70);
    const wu = u + 0.05 * (fbm(u, v, 4, 3, 40) - 0.5), wv = v + 0.05 * (fbm(u, v, 4, 3, 44) - 0.5);
    const vein = smoothstep(0.8, 0.98, ridged(wu, wv, 3, 4, 60)) * (id > 0.6 ? 1 : 0.3);
    const k = 0.9 + 0.1 * (id - 0.5) + 0.08 * (cloud - 0.5);
    o.r = 0.86 * k; o.g = 0.8 * k; o.b = 0.68 * k;
    if (id < 0.18) { o.r *= 0.9; o.g *= 0.9; o.b *= 0.86; }
    mix3(o, 0.66, 0.56, 0.42, vein * 0.5);
    const joint = 1 - smoothstep(0.004, 0.012, G.edge);
    const wear = smoothstep(0.42, 0.75, fbm(u, v, 3, 5, 88));
    const dust = fbm(u, v, 16, 3, 99);
    o.r *= 0.97 - 0.1 * wear * dust; o.g *= 0.97 - 0.1 * wear * dust; o.b *= 0.96 - 0.12 * wear * dust;
    mix3(o, 0.36, 0.33, 0.28, joint);
    o.h = lerp(0.6 + 0.04 * dust, 0.3, joint);
    o.rough = lerp(0.3 + 0.35 * wear + 0.1 * dust, 0.9, joint);
    o.metal = 0;
  } },

  // Warm white marble for columns.
  marble: { scale: 2.2, normal: 0.5, paint(u, v, o) {
    const wu = u + 0.09 * (fbm(u, v, 3, 4, 12) - 0.5), wv = v + 0.09 * (fbm(u, v, 3, 4, 17) - 0.5);
    const vein = smoothstep(0.7, 0.98, ridged(wu, wv, 3, 5, 31));
    const fine = smoothstep(0.82, 1.0, ridged(wu, wv, 9, 3, 37));
    const cloud = fbm(u, v, 5, 4, 51);
    o.r = 0.9 + 0.06 * cloud; o.g = 0.87 + 0.06 * cloud; o.b = 0.81 + 0.07 * cloud;
    mix3(o, 0.5, 0.5, 0.53, vein * 0.7);
    mix3(o, 0.7, 0.56, 0.36, fine * 0.4);
    const grime = smoothstep(0.55, 0.9, fbm2(u, v, 10, 2, 3, 71));
    o.r *= 1 - 0.18 * grime; o.g *= 1 - 0.2 * grime; o.b *= 1 - 0.25 * grime;
    o.h = 0.5 - 0.15 * vein;
    o.rough = 0.24 + 0.2 * cloud + 0.3 * grime;
    o.metal = 0;
  } },

  // Old plaster: a limewash gone uneven, hairline cracks, flakes where the wash came off.
  // Kept quiet on purpose: a texture repeats every 4 m and cannot know where a wall's foot or a
  // window sill is, so the real decay (rising damp, rain runs under sills, soot over lamps, fallen
  // plaster) is laid on by the zone as decals, where water and smoke would really put it. Big
  // random brown blotches in the middle of a wall would read as camouflage, not age.
  plaster: { scale: 4.0, normal: 1.2, paint(u, v, o) {
    const m = fbm(u, v, 6, 5, 3);
    o.r = 0.83 + 0.06 * (m - 0.5); o.g = 0.8 + 0.06 * (m - 0.5); o.b = 0.72 + 0.06 * (m - 0.5);
    // the wash: brushed on in broad strokes, thinner and thicker (a soft cloud, not stains)
    const wash = fbm2(u, v, 3, 9, 4, 27);
    o.r *= 0.96 + 0.06 * wash; o.g *= 0.96 + 0.06 * wash; o.b *= 0.95 + 0.06 * wash;
    const stain = smoothstep(0.6, 0.85, fbm(u, v, 3, 4, 21));
    mix3(o, 0.72, 0.65, 0.53, stain * 0.18);
    worley(u, v, 5, 9, W);
    const crackZone = smoothstep(0.58, 0.7, fbm(u, v, 2, 3, 33));
    const crack = crackZone * smoothstep(0.022, 0.004, W[1] - W[0]);
    const peelN = fbm(u, v, 7, 5, 45);
    const peel = smoothstep(0.72, 0.74, peelN);
    const peelEdge = smoothstep(0.68, 0.72, peelN) * (1 - peel);
    // where the top coat flaked, the older, greyer coat under it shows (lighter, not brown)
    mix3(o, 0.76, 0.73, 0.66, peel);
    if (peel > 0.5) { const b = fbm(u, v, 40, 2, 51); o.r *= 0.9 + 0.15 * b; o.g *= 0.9 + 0.15 * b; o.b *= 0.9 + 0.15 * b; }
    mix3(o, 0.4, 0.35, 0.28, crack * 0.6);
    o.h = 0.55 + 0.1 * (fbm(u, v, 48, 2, 57) - 0.5) - 0.22 * peel + 0.08 * peelEdge - 0.2 * crack;
    o.rough = 0.86 + 0.1 * peel;
    o.metal = 0;
  } },

  // Brass: bright where hands polished it, tarnished and spotted green elsewhere.
  brass: { scale: 1.0, normal: 0.7, paint(u, v, o) {
    const tarnish = smoothstep(0.38, 0.72, fbm(u, v, 4, 5, 3));
    const scratch = fbm2(u, v, 3, 96, 3, 9);
    o.r = 0.86; o.g = 0.64; o.b = 0.27;
    mix3(o, 0.4, 0.29, 0.13, tarnish * 0.8);
    const verd = smoothstep(0.7, 0.8, fbm(u, v, 9, 4, 19)) * tarnish;
    mix3(o, 0.3, 0.52, 0.44, verd);
    o.h = 0.5 + 0.08 * (scratch - 0.5) + 0.1 * verd;
    o.rough = 0.2 + 0.22 * scratch + 0.3 * tarnish + 0.3 * verd;
    o.metal = 1 - 0.9 * verd;
  } },

  // Cast iron under dark green paint, rusting through.
  iron: { scale: 1.2, normal: 1.4, paint(u, v, o) {
    const n = fbm(u, v, 5, 5, 21);
    const rust = smoothstep(0.52, 0.66, n);
    const edge = smoothstep(0.46, 0.52, n) * (1 - rust);
    const rn = fbm(u, v, 24, 3, 29);
    o.r = 0.15; o.g = 0.21; o.b = 0.18;   // bottle-green paint: dark, but no paint is black
    mix3(o, 0.5, 0.47, 0.4, edge * 0.5);
    mix3(o, lerp(0.22, 0.46, rn), lerp(0.09, 0.2, rn), lerp(0.04, 0.07, rn), rust);
    o.h = 0.5 + 0.06 * edge + rust * (0.1 + 0.25 * rn);
    o.rough = lerp(0.38, 0.95, rust);
    o.metal = 0.25 * (1 - rust);
  } },

  // Wooden planks.
  wood: { scale: 1.2, normal: 1.0, paint(u, v, o) {
    grid(u, v, 1, 6, G);
    const id = hash(G.iy, 3, 61);
    const g1 = fbm2(u + id * 0.37, v, 3, 72, 4, 50 + G.iy);
    const g2 = 0.5 + 0.5 * Math.sin((g1 * 9 + fbm(u, v, 3, 2, 67) * 5) * 6.283);
    const t = saturate(0.35 + 0.5 * g1 + 0.15 * g2 + 0.2 * (id - 0.5));
    o.r = lerp(0.3, 0.52, t); o.g = lerp(0.18, 0.33, t); o.b = lerp(0.09, 0.17, t);
    const gap = 1 - smoothstep(0.01, 0.03, Math.min(G.fy, 1 - G.fy));
    mix3(o, 0.07, 0.05, 0.03, gap);
    const wear = smoothstep(0.55, 0.85, fbm(u, v, 4, 3, 71));
    mix3(o, 0.6, 0.52, 0.42, wear * 0.3);
    o.h = lerp(0.5 + 0.12 * (g2 - 0.5), 0.15, gap);
    o.rough = 0.5 + 0.2 * wear + 0.3 * gap;
    o.metal = 0;
  } },

  // Rough grey concrete with pores and water marks.
  concrete: { scale: 2.4, normal: 1.3, paint(u, v, o) {
    const m = fbm(u, v, 5, 5, 5);
    worley(u, v, 56, 8, W);
    const pore = smoothstep(0.16, 0.05, W[0]) * (W[2] > 0.55 ? 1 : 0);
    const stain = smoothstep(0.5, 0.9, fbm2(u, v, 9, 1, 4, 13));
    const k = 0.5 + 0.14 * (m - 0.5);
    o.r = k * 1.02; o.g = k; o.b = k * 0.95;
    o.r *= 1 - 0.3 * stain - 0.4 * pore; o.g *= 1 - 0.28 * stain - 0.4 * pore; o.b *= 1 - 0.3 * stain - 0.4 * pore;
    const seam = 1 - smoothstep(0.0, 0.006, Math.abs(fract(v * 4) - 0.5));
    o.h = 0.5 + 0.2 * (fbm(u, v, 32, 3, 17) - 0.5) - 0.4 * pore - 0.15 * seam;
    o.rough = 0.88;
    o.metal = 0;
  } },

  // Copper gone green (verdigris), brown metal showing through.
  copper: { scale: 1.6, normal: 1.0, paint(u, v, o) {
    const n = fbm(u, v, 5, 5, 7);
    const bare = smoothstep(0.6, 0.72, n);
    const streak = fbm2(u, v, 12, 2, 3, 15);
    o.r = 0.3 + 0.08 * streak; o.g = 0.6 + 0.1 * streak; o.b = 0.52 + 0.08 * streak;
    mix3(o, 0.5, 0.28, 0.15, bare);
    o.h = 0.5 + 0.15 * (fbm(u, v, 20, 3, 23) - 0.5);
    o.rough = lerp(0.8, 0.4, bare);
    o.metal = lerp(0.1, 0.9, bare);
  } },
};

// ---------------------------------------------------------------- baking a painter into textures

// w x h pixels. Painters may also set o.a (alpha, for the decal and ivy sheets) and o.ao (kept in
// the first channel of the roughness texture, which three.js does not read: the limewashed glass
// uses it for how much light gets through); both are reset to 1 before every pixel, so painters
// without them need not touch them.
function bake(size, P, anisotropy, h = size) {
  const w = size, n = w * h;
  const color = new Uint8Array(n * 4), orm = new Uint8Array(n * 4), norm = new Uint8Array(n * 4);
  const height = new Float32Array(n);
  const o = { r: 0, g: 0, b: 0, h: 0.5, rough: 0.5, metal: 0, a: 1, ao: 1 };
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      o.a = 1; o.ao = 1;
      P.paint((x + 0.5) / w, v, o);
      const i = (y * w + x) * 4;
      color[i] = saturate(o.r) * 255; color[i + 1] = saturate(o.g) * 255; color[i + 2] = saturate(o.b) * 255; color[i + 3] = saturate(o.a) * 255;
      orm[i] = saturate(o.ao) * 255; orm[i + 1] = saturate(o.rough) * 255; orm[i + 2] = saturate(o.metal) * 255; orm[i + 3] = 255;
      height[y * w + x] = o.h;
    }
  }
  // Turn the height field into a normal map: a slope to the right tilts the surface normal left.
  const k = (P.normal || 1) * w / 128 / (P.w || 1);
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, y0 = y * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w, xp = (x + 1) % w;
      const dx = (height[y0 + xp] - height[y0 + xm]) * k, dy = (height[yp + x] - height[ym + x]) * k;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y0 + x) * 4;
      norm[i] = (-dx * il * 0.5 + 0.5) * 255; norm[i + 1] = (-dy * il * 0.5 + 0.5) * 255; norm[i + 2] = (il * 0.5 + 0.5) * 255; norm[i + 3] = 255;
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(color, true), normalMap: mk(norm, false), ormMap: mk(orm, false), scale: P.scale };
}

// Grime for old glass: the color says what the dirt looks like, the alpha how much light it
// blocks. Rain streaks run downward; moss and soot collect in blotches.
export function makeGrime(size = 256, anisotropy = 4) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size, i = (y * size + x) * 4;
    const film = fbm(u, v, 4, 5, 61);
    const streak = fbm2(u, v, 22, 2, 4, 67) * smoothstep(0.2, 0.9, fbm(u, v, 3, 3, 71));
    const moss = smoothstep(0.62, 0.78, fbm(u, v, 5, 5, 73));
    const a = saturate(0.16 + 0.32 * film + 0.35 * streak + 0.55 * moss);
    const r = lerp(lerp(0.62, 0.46, streak), 0.24, moss), g = lerp(lerp(0.64, 0.47, streak), 0.33, moss), bl = lerp(lerp(0.58, 0.4, streak), 0.17, moss);
    data[i] = saturate(r) * 255; data[i + 1] = saturate(g) * 255; data[i + 2] = saturate(bl) * 255; data[i + 3] = a * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = anisotropy; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return { map: t, scale: 3.0 };
}

// The stained-glass windows are two pictures (assets/textures, see assets/SOURCES.md), read from
// our own site like the code itself. They go one above the other, south on top, into one
// texture (an "atlas"), so every shader needs only one picture slot for both.
// The region of each window in the atlas goes to the shaders as u0, v0, u1, v1.
// A few pieces of glass are broken out and replaced by plain pale glass, as in any old window
// (white light comes through there: a bright patch in the colored light on the floor).
async function loadStained(width, anisotropy) {
  const names = ['stained_south', 'stained_north'];
  const imgs = [];
  for (const n of names) {
    const img = new Image();
    img.src = new URL(`../../../assets/textures/${n}.webp`, import.meta.url).href;
    try { await img.decode(); imgs.push(img); } catch (e) { imgs.push(null); }
  }
  const ih = Math.round(width * 1638 / 2048), pad = Math.round(width / 32);
  const cv = document.createElement('canvas'); cv.width = width; cv.height = ih * 2 + pad * 3;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const regions = [];
  imgs.forEach((img, k) => {
    const y = pad + k * (ih + pad);
    if (img) g.drawImage(img, 0, y, width, ih);
    else {
      // the picture could not be read: a plain amber glass with a simple lead grid instead
      console.warn(`Hollow Spring: ${names[k]}.webp missing, using plain glass`);
      g.fillStyle = '#c99a4a'; g.fillRect(0, y, width, ih);
      g.strokeStyle = '#1a140c'; g.lineWidth = width / 200;
      for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo((width * i) / 8, y); g.lineTo((width * i) / 8, y + ih); g.stroke(); g.beginPath(); g.moveTo(0, y + (ih * i) / 8); g.lineTo(width, y + (ih * i) / 8); g.stroke(); }
    }
    breakGlass(g, 0, y, width, ih, 7 + k * 5, k);
    // with flipY the canvas top is v = 1: the south window (drawn first, on top) is the upper region
    regions.push(new THREE.Vector4(0, 1 - (y + ih) / cv.height, 1, 1 - y / cv.height));
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return { map: t, regions };
}

// Replaces a few pieces of the window (found by flood fill: neighbouring pixels of about the same
// color, stopped by the dark lead lines) with pale greenish clear glass, and scratches a few cracks.
function breakGlass(g, x0, y0, w, h, n, seed) {
  const im = g.getImageData(x0, y0, w, h), d = im.data;
  let s = seed * 7919 + 17;
  const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const lum = (i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  const maxPix = w * h * 0.004;
  for (let k = 0; k < n; k++) {
    const sx = Math.floor((0.12 + 0.76 * R()) * w), sy = Math.floor((0.25 + 0.7 * R()) * h);
    const i0 = (sy * w + sx) * 4;
    if (d[i0 + 3] < 200 || lum(i0) < 70) continue;
    const r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2];
    const stack = [sx, sy], seen = new Uint8Array(w * h); let count = 0;
    const fill = [];
    while (stack.length && count < maxPix) {
      const y = stack.pop(), x = stack.pop();
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const j = y * w + x; if (seen[j]) continue; seen[j] = 1;
      const i = j * 4;
      if (d[i + 3] < 200 || lum(i) < 60 || Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 90) continue;
      fill.push(i); count++;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    if (count >= maxPix || count < 40) continue;    // ran into a big background area, or a speck: leave it
    for (const i of fill) { const nz = 0.92 + 0.08 * R(); d[i] = 214 * nz; d[i + 1] = 222 * nz; d[i + 2] = 200 * nz; }
  }
  g.putImageData(im, x0, y0);
  // cracks: thin dark lines wandering across a few pieces
  g.strokeStyle = 'rgba(20,16,10,0.85)'; g.lineWidth = Math.max(1, w / 900);
  for (let k = 0; k < 4; k++) {
    let x = (0.2 + 0.6 * R()) * w, y = y0 + (0.35 + 0.6 * R()) * h, a = R() * Math.PI * 2;
    g.beginPath(); g.moveTo(x0 + x, y);
    for (let i = 0; i < 6; i++) { a += (R() - 0.5) * 1.2; x += Math.cos(a) * w * 0.012; y += Math.sin(a) * w * 0.012; g.lineTo(x0 + x, y); }
    g.stroke();
  }
}

// Paints all textures. Calls onProgress(0..1) and yields between textures so the page stays alive.
export async function buildTextures(size, anisotropy, onProgress) {
  const out = {};
  const all = { ...PAINTERS, ...ORNATE };
  const sheets = { decal: [DECALS, size], ivy: [IVY_SHEET, size], inlay: [INLAY, size * 2], coffer: [COFFER_SHEET, size] };
  const names = Object.keys(all), total = names.length + Object.keys(sheets).length + 2;
  let done = 0;
  const step = async () => { done++; if (onProgress) onProgress(done / total); await nextFrame(); };
  for (const n of names) { out[n] = bake(size, all[n], anisotropy); await step(); }
  for (const [n, [P, s]] of Object.entries(sheets)) {
    const t = bake(s * (P.w || 1), P, anisotropy, s * (P.h || 1));
    for (const k of ['map', 'normalMap', 'ormMap']) t[k].wrapS = t[k].wrapT = THREE.ClampToEdgeWrapping;
    out[n] = t; await step();
  }
  out.grime = makeGrime(Math.min(size, 512), anisotropy);
  // the noise the materials use to vary themselves over metres (linear data, not a color)
  const nz = new THREE.DataTexture(noiseData(256), 256, 256, THREE.RGBAFormat);
  nz.wrapS = nz.wrapT = THREE.RepeatWrapping; nz.generateMipmaps = true; nz.minFilter = THREE.LinearMipmapLinearFilter; nz.magFilter = THREE.LinearFilter; nz.needsUpdate = true;
  out.noise = nz; await step();
  out.stained = await loadStained(size >= 1024 ? 2048 : 1024, anisotropy); await step();
  return out;
}
