// The wear sheet: sixteen pictures of what time does to a building, painted by code into one
// texture (an "atlas") so that every stain, crack and streak in a zone can share ONE material
// and be drawn together (see src/world/kit/wear.js, which lays them on walls and floors).
//
// 4 pictures across, 4 down. In each, x runs left to right and y bottom to top; on a wall, the
// top of the picture is up. Alpha says how much of the picture covers the surface below.
//   row 3  streaks: drips under a ledge, a wash stain under a sill, rust runs, algae runs
//   row 2  cracks: a hairline crack, a crack with the plaster spalled off, crazed paint,
//          plaster fallen away down to the bricks
//   row 1  damp patch with a white crust of salt, black mould, moss, a dried puddle
//   row 0  strips that repeat sideways without a seam (laid end to end along a wall): grime at
//          the foot of a wall, dirt along the floor's edge, a worn walking line; and a soft blotch
//
// Painted per pixel like the other painted textures (textures/library.js); the height turns into
// a normal map, so cracks are grooves and moss stands proud. Colours are mostly greys and browns:
// wear.js tints each decal (moss greener here, rust redder there) through its vertex colour.
import * as THREE from 'three';
import { fbm, fbm2, ridged, worley, hash } from './noise.js';
import { lerp, smoothstep, saturate } from '../../util.js';

export const WEAR_GRID = 4;
// the strip cells repeat across this share of the cell (the rest is a margin against mip bleeding)
export const WEAR_PAD = 0.03;
// [column, row] of each picture
export const CELL = {
  drips: [0, 3], wash: [1, 3], rust: [2, 3], algae: [3, 3],
  crack: [0, 2], spall: [1, 2], craze: [2, 2], loss: [3, 2],
  damp: [0, 1], mould: [1, 1], moss: [2, 1], ring: [3, 1],
  base: [0, 0], edge: [1, 0], walk: [2, 0], blotch: [3, 0],
};
// cells that repeat sideways (laid as strips)
export const STRIP = new Set(['base', 'edge', 'walk']);

const mix3 = (o, r, g, b, t) => { o.r += (r - o.r) * t; o.g += (g - o.g) * t; o.b += (b - o.b) * t; };
const set3 = (o, r, g, b) => { o.r = r; o.g = g; o.b = b; };

// A small random generator with a seed, for the crack paths (the same every time).
function rnd(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// Crack paths: a wandering main line with side branches, as segments [ax, ay, bx, by, halfWidth]
// in the cell's -1..1 square. Made once per crack picture.
function crackPath(seed, { from, dir, steps, step, width, branches, jitter }) {
  const R = rnd(seed), segs = [];
  const walk = (x, y, a, n, w, depth) => {
    for (let i = 0; i < n; i++) {
      a += (R() - 0.5) * jitter;
      const l = step * (0.6 + 0.8 * R());
      const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
      const ww = w * (1 - 0.6 * i / n);
      segs.push([x, y, nx, ny, ww]);
      if (depth < 2 && R() < branches) walk(nx, ny, a + (R() < 0.5 ? -1 : 1) * (0.5 + 0.7 * R()), Math.floor(n * (0.25 + 0.3 * R())), ww * 0.55, depth + 1);
      x = nx; y = ny;
      if (Math.abs(x) > 0.92 || Math.abs(y) > 0.92) break;
    }
  };
  walk(from[0], from[1], dir, steps, width, 0);
  return segs;
}
function crackDist(px, py, segs) {
  let best = 9, bw = 0;
  for (const s of segs) {
    const dx = s[2] - s[0], dy = s[3] - s[1];
    const t = saturate(((px - s[0]) * dx + (py - s[1]) * dy) / (dx * dx + dy * dy || 1));
    const d = Math.hypot(px - s[0] - dx * t, py - s[1] - dy * t);
    if (d - s[4] < best - bw) { best = d; bw = s[4]; }
  }
  return [best, bw];
}

const CRACKS = {
  crack: crackPath(11, { from: [-0.1, 0.88], dir: -1.75, steps: 52, step: 0.045, width: 0.0035, branches: 0.07, jitter: 0.5 }),
  spall: crackPath(23, { from: [-0.75, 0.6], dir: -0.55, steps: 40, step: 0.05, width: 0.012, branches: 0.06, jitter: 0.45 }),
};

const W4 = [0, 0, 0];
// One pixel of one picture. lu, lv: 0..1 across the cell; o: colour, alpha, height, roughness.
function paintCell(name, lu, lv, o, px) {
  const x = lu * 2 - 1, y = lv * 2 - 1;
  const ax = Math.abs(x), ay = Math.abs(y);
  // nothing reaches the edge of a picture that is not a strip
  const fade = smoothstep(1.0, 0.84, Math.max(ax, ay));
  // strips: the pattern repeats exactly across the padded width (t from 0 to 1)
  const t = (lu - WEAR_PAD) / (1 - 2 * WEAR_PAD);
  o.h = 0.5; o.rough = 0.9; o.a = 0;
  switch (name) {
    case 'drips': {
      // dirty water ran off a ledge for decades: soft grey runs of many widths and lengths,
      // darkest just under the ledge where it dripped most, thinning and breaking up downwards
      const d = 1 - y;                                                       // distance from the top
      const u = lu + 0.05 * (fbm(lu, lv, 3, 2, 309) - 0.5) * d;              // runs wander a little
      const wide = fbm(u, 0.5, 7, 3, 301), thin = fbm(u, 0.5, 23, 2, 303);
      const len = 0.35 + 1.5 * Math.pow(fbm(u, 0.5, 5, 2, 311), 1.6) + 0.3 * thin;
      const along = 1 - smoothstep(len * 0.25, len, d + 0.35 * (fbm(lu, lv, 6, 3, 315) - 0.5));
      const runs = smoothstep(0.4, 0.78, wide) * 0.65 + smoothstep(0.52, 0.8, thin) * 0.45;
      const top = (1 - smoothstep(0.0, 0.18 + 0.2 * wide, d)) * 0.5;
      const breakup = 0.55 + 0.45 * fbm2(lu, lv, 28, 5, 3, 317);
      set3(o, 0.22, 0.2, 0.17);
      mix3(o, 0.34, 0.31, 0.26, smoothstep(0.2, 1.4, d));
      o.a = saturate(Math.max(runs * along, top) * 0.62 * breakup) * smoothstep(1, 0.8, ax) * smoothstep(-1, -0.85, y);
      o.h = 0.5 - 0.03 * o.a;
      o.rough = 0.85;
      break;
    }
    case 'wash': {
      // a broad stain below a window sill: rain ran down here for years and left a tide of dirt,
      // with the darker rims where it dried
      const d = 1 - y;
      const n = fbm(lu, lv, 4, 4, 311);
      const half = 0.86 - 0.22 * d / 2 + 0.25 * (n - 0.5);
      const inside = smoothstep(half, half - 0.25, ax + 0.12 * (fbm(lu, lv, 9, 3, 313) - 0.5));
      const down = 1 - smoothstep(0.9, 1.95, d + 0.5 * (n - 0.5));
      const s = d * 2.6 + 1.8 * n;
      const rim = (1 - smoothstep(0.0, 0.05, Math.abs(s - Math.round(s)))) * smoothstep(0.2, 0.6, d) * 0.5;
      const streak = fbm2(lu, lv, 20, 1, 3, 315);
      set3(o, 0.36, 0.31, 0.24);
      mix3(o, 0.22, 0.19, 0.15, rim * 0.6 + 0.3 * streak);
      o.a = saturate(inside * down * (0.34 + 0.3 * streak) + rim * inside * down * 0.25) * smoothstep(-1, -0.88, y);
      o.rough = 0.85;
      break;
    }
    case 'rust': {
      // rust bled from iron (a balcony anchor, a bracket, a railing) and ran down in tongues that
      // spread and fade as they go, with a stain round the place it came from
      const d = 1 - y;
      let a = 0;
      for (let i = 0; i < 4; i++) {
        const sx = -0.55 + 1.1 * hash(i, 1, 321), w0 = 0.025 + 0.05 * hash(i, 2, 321), L = 0.5 + 1.3 * hash(i, 3, 321);
        const wob = 0.1 * (fbm(lu, lv, 2, 3, 323 + i) - 0.5) * d + 0.02 * (fbm(lu, lv, 9, 2, 327 + i) - 0.5);
        const w = w0 * (1 + 1.6 * d / 2);
        const core = 1 - smoothstep(w * 0.1, w, Math.abs(x - sx - wob));
        a = Math.max(a, core * (1 - smoothstep(L * 0.3, L, d)) * (0.45 + 0.55 * fbm2(lu, lv, 30, 6, 3, 325 + i)));
      }
      const top = (1 - smoothstep(0.0, 0.2, d + 0.15 * (fbm(lu, lv, 8, 2, 329) - 0.5))) * smoothstep(0.75, 0.35, ax);
      set3(o, 0.4, 0.22, 0.11);
      mix3(o, 0.26, 0.14, 0.07, smoothstep(0.5, 0.9, a));
      o.a = saturate(Math.max(a * 0.7, top * 0.55));
      o.rough = 0.75;
      break;
    }
    case 'algae': {
      // a leaking gutter or cornice: green-black runs, with a cushion of growth where it drips from
      const d = 1 - y;
      const runs = smoothstep(0.4, 0.7, fbm2(lu, lv, 18, 1, 4, 331));
      const len = 0.6 + 1.3 * fbm(lu, 0.5, 6, 2, 333);
      const along = 1 - smoothstep(len * 0.5, len, d);
      const top = (1 - smoothstep(0.05, 0.35 + 0.2 * fbm(lu, lv, 12, 2, 335), d));
      const speck = smoothstep(0.55, 0.75, fbm(lu, lv, 40, 2, 337));
      set3(o, 0.09, 0.11, 0.06);
      mix3(o, 0.2, 0.24, 0.1, speck * top);
      o.a = saturate(Math.max(runs * along * 0.7, top * (0.55 + 0.45 * speck))) * smoothstep(1, 0.85, ax) * smoothstep(-1, -0.9, y);
      o.h = 0.5 + 0.12 * top * speck;
      o.rough = lerp(0.6, 0.95, speck);
      break;
    }
    case 'crack':
    case 'spall': {
      const [d, w] = crackDist(x, y, CRACKS[name]);
      const aa = 2.2 / px;
      const line = 1 - smoothstep(w - aa * 0.5, w + aa, d);
      const lip = (1 - smoothstep(w, w + 0.035, d)) * (1 - line);
      if (name === 'crack') {
        // a hairline crack: a dark groove with a faint lighter lip, a shadow of dirt along it
        set3(o, 0.16, 0.145, 0.125);
        o.a = saturate(line * 0.75 + lip * 0.1) * fade;
        mix3(o, 0.4, 0.36, 0.3, lip * (1 - line));
        o.h = 0.5 - 0.35 * line + 0.05 * lip;
        o.rough = 0.95;
      } else {
        // the same, but the plaster has come away along it, showing the grey render beneath, the
        // broken edge throwing a little shadow into the hollow
        const n = fbm(lu, lv, 7, 4, 341);
        const r = 0.035 + 0.11 * smoothstep(0.35, 0.75, n) * smoothstep(0.95, 0.4, Math.hypot(x * 0.8, y));
        const gone = 1 - smoothstep(r - aa, r + aa, d);
        const edge = (1 - smoothstep(0, 0.015, Math.abs(d - r))) * (1 - line);
        const coat = fbm(lu, lv, 30, 3, 343);
        set3(o, 0.43 + 0.08 * coat, 0.41 + 0.07 * coat, 0.37 + 0.05 * coat);
        mix3(o, 0.24, 0.22, 0.19, smoothstep(r * 0.45, r, d) * 0.55);              // the hollow's shaded rim
        mix3(o, 0.15, 0.14, 0.12, line * 0.85);
        mix3(o, 0.66, 0.64, 0.59, edge * 0.6);                                    // the broken edge, a little paler
        o.a = saturate(Math.max(gone * 0.92, line) + edge * 0.3) * fade;
        o.h = 0.5 - 0.22 * gone - 0.3 * line + 0.04 * edge + 0.06 * (coat - 0.5) * gone;
        o.rough = 0.97;
      }
      break;
    }
    case 'craze': {
      // old paint crazed into small islands, the cracks filled with dirt; denser in the middle
      worley(lu, lv, 9, 351, W4);
      const border = 1 - smoothstep(0.02, 0.06, W4[1] - W4[0]), island = W4[2];
      worley(lu, lv, 23, 353, W4);
      const fine = (1 - smoothstep(0.02, 0.07, W4[1] - W4[0])) * 0.6;
      const s = Math.hypot(x, y) + 0.5 * (fbm(lu, lv, 4, 3, 355) - 0.5);
      const zone = smoothstep(0.95, 0.35, s);
      set3(o, 0.14, 0.12, 0.1);
      o.a = saturate(Math.max(border, fine) * zone) * 0.6 * fade;
      // a few islands have curled up and flaked off
      const flake = smoothstep(0.86, 0.88, island) * zone * (1 - border);
      if (flake > 0) { set3(o, 0.38, 0.33, 0.27); o.a = Math.max(o.a, flake * 0.9 * fade); }
      o.h = 0.5 - 0.15 * o.a;
      o.rough = 0.95;
      break;
    }
    case 'loss': {
      // a patch of plaster has fallen off: bricks and mortar showing, the plaster's broken edge round it
      const n = fbm(lu, lv, 5, 4, 361);
      const s = Math.hypot(x * 0.9, y * 1.1) + 0.55 * (n - 0.5) + 0.12 * (fbm(lu, lv, 17, 3, 363) - 0.5);
      const hole = 1 - smoothstep(0.66, 0.68, s);
      const edge = (1 - smoothstep(0.0, 0.025, Math.abs(s - 0.685))) * (1 - hole);
      const halo = (1 - smoothstep(0.69, 0.92, s)) * (1 - hole);
      // bricks: 4 courses across the patch, running bond; old soft bricks, more brown than red
      const bx = (x + 1) * 2.6, by = (y + 1) * 5.6;
      const row = Math.floor(by), bxx = bx + (row % 2) * 0.5, col = Math.floor(bxx);
      const fx = bxx - col, fy = by - row;
      const mortar = Math.max(1 - smoothstep(0.03, 0.07, Math.min(fx, 1 - fx) * 2.2), 1 - smoothstep(0.06, 0.12, Math.min(fy, 1 - fy)));
      const k = hash(col, row, 365), gr = fbm(lu, lv, 40, 2, 367);
      set3(o, 0.33 + 0.08 * k + 0.08 * gr, 0.24 + 0.05 * k + 0.05 * gr, 0.2 + 0.03 * k + 0.04 * gr);
      mix3(o, 0.5, 0.48, 0.44, mortar * 0.85);
      // a skin of old render still stuck in places
      const render = smoothstep(0.45, 0.6, fbm(lu, lv, 9, 3, 369)) * hole;
      mix3(o, 0.46, 0.43, 0.38, render);
      // the hollow's rim in shadow (the plaster was two centimetres thick)
      mix3(o, 0.16, 0.15, 0.13, smoothstep(0.55, 0.675, s) * hole * 0.5);
      // outside the hole: the broken edge of the plaster, and a dirty halo round it
      mix3(o, 0.66, 0.64, 0.58, 1 - hole);
      mix3(o, 0.3, 0.27, 0.22, halo * (1 - hole) * (1 - edge));
      o.a = saturate(hole + edge * 0.45 + halo * 0.22) * fade;
      o.h = lerp(0.5 + 0.06 * edge, 0.32 + 0.1 * (1 - mortar) + 0.08 * render, hole);
      o.rough = 0.97;
      break;
    }
    case 'damp': {
      // a damp patch: darker plaster, tide rings where it dried and wetted again, and a crust of
      // salts brought out of the wall here and there along its edge
      const n = fbm(lu, lv, 4, 4, 371);
      const s = Math.hypot(x, y * 1.08) + 0.6 * (n - 0.5) + 0.1 * (fbm(lu, lv, 15, 3, 373) - 0.5);
      const stain = smoothstep(0.95, 0.35, s);
      // two or three dried edges near the rim, not a contour map
      const ring = (1 - smoothstep(0, 0.03, Math.abs(((s * 4) % 1) - 0.5) - 0.44)) * stain * 0.2 * smoothstep(0.35, 0.75, s);
      const crust = smoothstep(0.6, 0.75, fbm(lu, lv, 28, 3, 375)) * (1 - smoothstep(0.0, 0.1, Math.abs(s - 0.84)));
      const specks = smoothstep(0.84, 0.9, fbm(lu, lv, 60, 2, 377)) * stain * 0.5;
      set3(o, 0.29, 0.27, 0.23);
      mix3(o, 0.21, 0.19, 0.16, ring * 2);
      const salt = Math.max(crust, specks);
      mix3(o, 0.8, 0.79, 0.74, salt);
      o.a = saturate(Math.max(stain * (0.3 + 0.18 * n) + ring, salt * 0.6)) * fade;
      o.h = 0.5 + 0.1 * salt;
      o.rough = lerp(0.6, 1.0, salt);
      break;
    }
    case 'mould': {
      // black mould: clusters of fine dots in a grey film, thickest in the middle, thinning out
      worley(lu, lv, 40, 381, W4);
      const s = Math.hypot(x, y) + 0.7 * (fbm(lu, lv, 4, 3, 383) - 0.5);
      const dens = smoothstep(0.9, 0.1, s);
      const r = 0.06 + 0.24 * dens * hash(Math.floor(lu * 40), Math.floor(lv * 40), 385);
      const dot = 1 - smoothstep(r - 0.05, r + 0.04, W4[0]);
      const film = dens * 0.45 * fbm(lu, lv, 12, 3, 387);
      set3(o, 0.06, 0.065, 0.05);
      o.a = saturate(dot * dens * 0.7 + film) * fade;
      o.h = 0.5 + 0.04 * dot;
      o.rough = 0.9;
      break;
    }
    case 'moss': {
      // moss: a mat of olive green, yellower where it catches the light, thin and brownish at its
      // edges; clumps of it, never a clean outline
      const s = Math.hypot(x, y * 1.25) + 0.55 * (fbm(lu, lv, 4, 4, 391) - 0.5);
      const clump = fbm(lu, lv, 10, 4, 395), fine = fbm(lu, lv, 48, 3, 393);
      const body = smoothstep(0.78, 0.25, s) * smoothstep(0.32, 0.62, clump + 0.35 * (1 - s));
      set3(o, 0.06 + 0.14 * fine, 0.085 + 0.17 * fine, 0.03 + 0.04 * fine);
      mix3(o, 0.2, 0.18, 0.11, smoothstep(0.55, 0.12, body));
      o.a = saturate(body * (0.7 + 0.45 * fine) + 0.12 * smoothstep(0.95, 0.5, s)) * fade;
      o.h = 0.5 + 0.3 * body * (0.5 + 0.5 * fine);
      o.rough = 0.95;
      break;
    }
    case 'ring': {
      // a dried puddle on a floor: a pale film of silt, a darker rim, the mud cracked in the middle
      const n = fbm(lu, lv, 4, 4, 401);
      const s = Math.hypot(x, y) + 0.55 * (n - 0.5);
      const film = smoothstep(0.86, 0.7, s);
      const rim = (1 - smoothstep(0.0, 0.05, Math.abs(s - 0.82))) * 0.8;
      worley(lu, lv, 14, 403, W4);
      const cracks = (1 - smoothstep(0.015, 0.045, W4[1] - W4[0])) * smoothstep(0.55, 0.2, s);
      set3(o, 0.55, 0.5, 0.42);
      mix3(o, 0.3, 0.26, 0.2, Math.max(rim, cracks));
      o.a = saturate(film * (0.35 + 0.25 * n) + rim * 0.5 + cracks * 0.5) * fade;
      o.h = 0.5 + 0.06 * film - 0.1 * cracks;
      o.rough = 0.92;
      break;
    }
    case 'base': {
      // the foot of a wall: splashes from mopping and rain, shoe scuffs, dirt that crept up
      const n = fbm(t, lv, 5, 3, 411) - 0.5;
      const reach = 0.1 + 0.45 * (fbm(t, 0.5, 4, 3, 413));
      const g = 1 - smoothstep(-1, -1 + reach * 2 + 0.3 * n, y);
      const splash = smoothstep(0.55, 0.85, fbm2(t, lv, 16, 3, 3, 415)) * (1 - smoothstep(-1, 0.2, y));
      const kick = smoothstep(0.62, 0.8, fbm2(t, lv, 14, 9, 3, 417)) * (1 - smoothstep(-0.85, -0.4, y)) * 0.35;   // shoe scuffs: smudges, not stripes
      set3(o, 0.2, 0.18, 0.15);
      o.a = saturate(Math.pow(g, 1.2) * 0.62 + splash * 0.3 + kick) * smoothstep(1, 0.9, y);
      o.rough = 0.85;
      break;
    }
    case 'edge': {
      // the edge of a floor: dust and grit swept against the wall and never swept up
      const n = fbm(t, lv, 6, 4, 421) - 0.5;
      const g = smoothstep(0.1 + 0.5 * n, 1, y);
      const grit = smoothstep(0.6, 0.8, fbm(t, lv, 64, 2, 423)) * smoothstep(-0.3, 0.8, y);
      const fluff = smoothstep(0.55, 0.8, fbm2(t, lv, 18, 9, 4, 425)) * smoothstep(0.3, 0.95, y);
      set3(o, 0.24, 0.21, 0.17);
      mix3(o, 0.52, 0.48, 0.42, fluff * 0.7);
      o.a = saturate(Math.pow(g, 1.3) * 0.75 + grit * 0.3 + fluff * 0.35) * smoothstep(-1, -0.85, y);
      o.h = 0.5 + 0.06 * grit;
      o.rough = 0.95;
      break;
    }
    case 'walk': {
      // where people walked for 67 years: scuffs and fine scratches along the way, the dust trodden
      // out of the middle, polished a little by shoes
      const across = smoothstep(1, 0.25, ay + 0.35 * (fbm(t, lv, 6, 3, 431) - 0.5));
      const scratch = smoothstep(0.6, 0.8, fbm2(t, lv, 3, 48, 3, 433));
      const scuff = smoothstep(0.55, 0.8, fbm2(t, lv, 6, 20, 4, 435));
      set3(o, 0.13, 0.12, 0.1);
      mix3(o, 0.55, 0.52, 0.46, scratch * 0.6);
      o.a = saturate(across * (0.22 + 0.25 * scuff + 0.3 * scratch));
      o.rough = lerp(0.55, 0.35, across);
      o.h = 0.5 - 0.05 * scratch;
      break;
    }
    case 'blotch':
    default: {
      // a soft patch of dirt, for under things and in corners
      const n = fbm(lu, lv, 4, 4, 441);
      const s = Math.hypot(x, y) + 0.65 * (n - 0.5);
      const grit = fbm(lu, lv, 30, 2, 443);
      set3(o, 0.2, 0.18, 0.15);
      mix3(o, 0.33, 0.3, 0.25, grit);
      o.a = saturate(smoothstep(0.92, 0.15, s) * (0.55 + 0.35 * grit)) * fade;
      o.rough = 0.9;
      break;
    }
  }
}

const NAMES = Object.keys(CELL);
const BY_CELL = {};
for (const n of NAMES) BY_CELL[CELL[n][1] * WEAR_GRID + CELL[n][0]] = n;

// Paints the sheet into plain arrays (no canvas, so it also runs in Node). size: pixels across.
// paintWearSheet yields to the browser every `yieldEvery` rows, so a loading screen stays alive;
// paintWearSheetSync does it in one go (about a second for 1024 px).
function newSheet(size) {
  const n = size * size;
  return { size, color: new Uint8Array(n * 4), orm: new Uint8Array(n * 4), norm: new Uint8Array(n * 4), height: new Float32Array(n) };
}
function paintRows(S, y0, y1) {
  const { size, color, orm, height } = S, cell = size / WEAR_GRID;
  const o = { r: 0, g: 0, b: 0, a: 0, h: 0.5, rough: 0.9 };
  for (let y = y0; y < y1; y++) {
    const cv = Math.floor(y / cell), lv = (y - cv * cell + 0.5) / cell;
    for (let x = 0; x < size; x++) {
      const cu = Math.floor(x / cell), lu = (x - cu * cell + 0.5) / cell;
      paintCell(BY_CELL[cv * WEAR_GRID + cu], lu, lv, o, cell);
      const i = (y * size + x) * 4;
      color[i] = saturate(o.r) * 255; color[i + 1] = saturate(o.g) * 255; color[i + 2] = saturate(o.b) * 255; color[i + 3] = saturate(o.a) * 255;
      orm[i] = 255; orm[i + 1] = saturate(o.rough) * 255; orm[i + 2] = 0; orm[i + 3] = 255;
      height[y * size + x] = o.h;
    }
  }
}
// height -> normal (slopes facing right tilt the normal left), clamped at the sheet's border
function finish(S) {
  const { size, norm, height } = S, k = size / 96;
  for (let y = 0; y < size; y++) {
    const ym = Math.max(0, y - 1) * size, yp = Math.min(size - 1, y + 1) * size, y0 = y * size;
    for (let x = 0; x < size; x++) {
      const xm = Math.max(0, x - 1), xp = Math.min(size - 1, x + 1);
      const dx = (height[y0 + xp] - height[y0 + xm]) * k, dy = (height[yp + x] - height[ym + x]) * k;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (y0 + x) * 4;
      norm[i] = (-dx * il * 0.5 + 0.5) * 255; norm[i + 1] = (-dy * il * 0.5 + 0.5) * 255; norm[i + 2] = (il * 0.5 + 0.5) * 255; norm[i + 3] = 255;
    }
  }
  delete S.height;
  return S;
}
export function paintWearSheetSync(size = 1024) {
  const S = newSheet(size);
  paintRows(S, 0, size);
  return finish(S);
}
export async function paintWearSheet(size = 1024, { yieldEvery = 64, onProgress = null } = {}) {
  const S = newSheet(size);
  for (let y = 0; y < size; y += yieldEvery) {
    paintRows(S, y, Math.min(size, y + yieldEvery));
    if (onProgress) onProgress(y / size);
    await new Promise((r) => setTimeout(r, 0));
  }
  return finish(S);
}

// The three textures of the sheet, ready for a material.
export function wearTextures(sheet, anisotropy = 4) {
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, sheet.size, sheet.size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(sheet.color, true), ormMap: mk(sheet.orm, false), normalMap: mk(sheet.norm, false) };
}

// Where a picture sits in the sheet: [u0, v0, u1, v1]. Strips use the padded width, so that
// pieces laid end to end continue the pattern; other pictures use a small inset.
export function cellRect(name) {
  const c = CELL[name];
  if (!c) throw new Error('no wear picture called ' + name);
  const s = 1 / WEAR_GRID, pu = STRIP.has(name) ? WEAR_PAD : 0.02, pv = 0.02;
  return [(c[0] + pu) * s, (c[1] + pv) * s, (c[0] + 1 - pu) * s, (c[1] + 1 - pv) * s];
}
