// town.skyline.js: the rest of the spa town and the wooded hills round it, seen from the quarter.
//
// The quarter you can walk in (town.layout.js) is a few streets. Past its edges the ground ran on,
// flat and empty, into the haze: from the bandstand the town simply stopped at the railing. Here
// it goes on: rows of three- to six-storey houses with mansard roofs and chimneys on every side
// (lower to the west, where the sun sets over them), and past them a ring of wooded hills, the
// valley the spa was built in. The hills stay low where the sun goes down (west to north-west), so
// the sun is still above them in every light of the evening.
//
// Cheap on purpose: three draw calls (walls, roofs, hills), about 30 000 triangles. No shadows
// (the light on the square stays as it was), no baked light (lit by the sky like the far parts of
// a photograph), nothing to walk into: it all stands past the edges of the walkable quarter.
// Underwater (the Deep, far below the square) it is hidden.
//
// The plan and the shapes are plain numbers (skylinePlan, skylineGeometry: tested in Node); only
// buildSkyline paints the two small pictures it needs, so it needs a browser.
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { rng } from '../../util.js';

const STOREY = 3.3, GROUND = 4.2, BAY = 3.1;
const C = [0, -40];                       // the middle of the quarter: house fronts face it
const Y0 = -3.2;                          // a little below the lowest street (the park), so no house floats

// Rows of houses: a front line from a to b, storeys [min, max]. The rows stand at least 10 m past
// every walkable edge (the square's area boxes, Rue du Parc, the street and the hotel's yard).
const ROWS = [
  { a: [-96, -66], b: [-27, -66], storeys: [3, 5] },    // north-west of the square, beside the Kursaal
  { a: [27, -66], b: [96, -66], storeys: [3, 5] },      // north-east
  { a: [-104, -94], b: [-30, -94], storeys: [4, 6] },   // and the rows behind them
  { a: [30, -94], b: [104, -94], storeys: [4, 6] },
  { a: [-130, -170], b: [130, -170], storeys: [4, 6] }, // behind the Kursaal
  { a: [-80, -120], b: [-80, 100], storeys: [2, 3] },   // west, past Rue du Parc and the park: low
  { a: [-108, -120], b: [-108, 100], storeys: [3, 4] },
  { a: [76, -120], b: [76, 100], storeys: [3, 5] },     // east
  { a: [102, -130], b: [102, 100], storeys: [4, 6] },
  { a: [-110, 90], b: [110, 90], storeys: [3, 5] },     // south, past the hotel's row
  { a: [-120, 118], b: [120, 118], storeys: [4, 6] },
];

// Wall tints (multiplying the facade picture): cream, ochre, pale grey, blue-grey, rose, chalk.
const TINTS = [[0.95, 0.89, 0.77], [0.92, 0.76, 0.54], [0.84, 0.84, 0.82], [0.74, 0.79, 0.83], [0.93, 0.79, 0.73], [0.97, 0.95, 0.9], [0.86, 0.8, 0.68]];
// Roof tints: blue-black slate, grey zinc, weathered slate.
const ROOFS = [[0.42, 0.45, 0.52], [0.62, 0.64, 0.66], [0.5, 0.5, 0.52]];

// Every house: position of its front's middle, width along the row, depth away from the quarter,
// storeys, the way its front faces, its tints.
export function skylinePlan(seed = 1911) {
  const R = rng(seed), houses = [];
  for (const row of ROWS) {
    const [ax, az] = row.a, [bx, bz] = row.b, len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    // the front faces the side of the row the quarter is on
    let nx = -uz, nz = ux;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (nx * (C[0] - mx) + nz * (C[1] - mz) < 0) { nx = -nx; nz = -nz; }
    let s = R() * 4, n = 0;
    while (s < len - 6) {
      const w = 8 + Math.floor(R() * 4) * BAY * 0.999 + (R() < 0.3 ? BAY : 0);
      if (s + w > len) break;
      const st = row.storeys[0] + Math.floor(R() * (row.storeys[1] - row.storeys[0] + 1));
      const c = s + w / 2;
      houses.push({ x: ax + ux * c, z: az + uz * c, ux, uz, nx, nz, w, d: 10 + R() * 4, storeys: st,
        tint: TINTS[Math.floor(R() * TINTS.length)], roof: ROOFS[Math.floor(R() * ROOFS.length)], hip: R() < 0.3, seed: Math.floor(R() * 1e6) });
      s += w + (R() < 0.12 ? 0.5 : 0);
      // a street between blocks now and then
      if (++n % 5 === 0) s += 7 + R() * 4;
    }
  }
  return houses;
}

// Builds the triangle lists. Facade cells of the picture (2 x 2): 0 window with open shutters,
// 1 shutters closed, 2 shop front, 3 plain wall with a small window.
export function skylineGeometry(houses = skylinePlan()) {
  const W = { p: [], n: [], uv: [], c: [] }, Rf = { p: [], n: [], uv: [], c: [] };
  // a quad a b c d (in order round its edge) facing the side its normal n points to: wound so
  // that side is its front, whichever way round the corners were given
  const quad = (T, a, b, c, d, n, uv, col) => {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const f = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
    const order = f >= 0 ? [[a, uv[0]], [b, uv[1]], [c, uv[2]], [a, uv[0]], [c, uv[2]], [d, uv[3]]] : [[a, uv[0]], [c, uv[2]], [b, uv[1]], [a, uv[0]], [d, uv[3]], [c, uv[2]]];
    for (const [p, t] of order) {
      T.p.push(p[0], p[1], p[2]); T.n.push(n[0], n[1], n[2]); T.uv.push(t[0], t[1]); T.c.push(col[0], col[1], col[2]);
    }
  };
  const cellUV = (k) => { const u0 = (k % 2) * 0.5, v0 = k < 2 ? 0.5 : 0; return [[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]]; };
  for (const h of houses) {
    const R = rng(h.seed);
    // a plinth from below the ground to the street (-0.9), the ground floor, the storeys above
    const levels = [Y0, -0.9, -0.9 + GROUND];
    for (let i = 1; i < h.storeys; i++) levels.push(-0.9 + GROUND + i * STOREY);
    const yTop = levels[levels.length - 1];
    // the four walls: front (faces the quarter), back, the two ends
    const hw = h.w / 2, P = (s, y, t) => [h.x + h.ux * s - h.nx * t, y, h.z + h.uz * s - h.nz * t];   // s along, t back
    const walls = [
      { s0: -hw, s1: hw, t0: 0, t1: 0, n: [h.nx, 0, h.nz], front: true },
      { s0: hw, s1: -hw, t0: h.d, t1: h.d, n: [-h.nx, 0, -h.nz] },
      { s0: hw, s1: hw, t0: 0, t1: h.d, n: [h.ux, 0, h.uz] },
      { s0: -hw, s1: -hw, t0: h.d, t1: 0, n: [-h.ux, 0, -h.uz] },
    ];
    for (const wl of walls) {
      const len = Math.hypot(wl.s1 - wl.s0, wl.t1 - wl.t0), bays = Math.max(1, Math.round(len / BAY));
      for (let i = 0; i + 1 < levels.length; i++) {
        const y0 = levels[i], y1 = levels[i + 1];
        for (let k = 0; k < bays; k++) {
          const f0 = k / bays, f1 = (k + 1) / bays;
          const a = P(wl.s0 + (wl.s1 - wl.s0) * f0, y0, wl.t0 + (wl.t1 - wl.t0) * f0), b = P(wl.s0 + (wl.s1 - wl.s0) * f1, y0, wl.t0 + (wl.t1 - wl.t0) * f1);
          const c = [b[0], y1, b[2]], d = [a[0], y1, a[2]];
          let cell;
          if (i === 0) cell = 3;
          else if (!wl.front) cell = R() < 0.55 ? 3 : 1;
          else if (i === 1) cell = R() < 0.7 ? 2 : 3;
          else cell = R() < 0.6 ? 0 : R() < 0.75 ? 1 : 3;
          // a little light and dark from storey to storey: grime runs down from the cornices
          const g = 0.92 + R() * 0.1 - (i === 0 ? 0.3 : i === 1 ? 0.08 : 0);
          quad(W, a, b, c, d, wl.n, cellUV(cell), h.tint.map((v) => v * g));
        }
      }
    }
    // the roof: a mansard (steep lower slope, low cap) or a hipped roof
    const rise = h.hip ? 4.2 : 3.0;
    addRoof(Rf, quad, P, hw, h.d, yTop, h.hip, rise, h.roof.map((v) => v * (0.9 + R() * 0.15)));
    // chimneys: brick stacks on the ridge line
    const nch = 1 + Math.floor(R() * 3);
    for (let k = 0; k < nch; k++) {
      const s = (R() - 0.5) * (h.w - 3), t = h.d * (0.3 + R() * 0.4), cw = 0.5 + R() * 0.4, cd = 0.7 + R() * 0.6, ch = 1.6 + R() * 1.2;
      const y0 = yTop + rise * 0.6, y1 = yTop + rise + ch;
      const col = [0.55, 0.38, 0.3].map((v) => v * (0.8 + R() * 0.3));
      const cs = [[-cw, -cd], [cw, -cd], [cw, cd], [-cw, cd]].map(([a, b]) => [s + a / 2, t + b / 2]);
      for (let i = 0; i < 4; i++) {
        const [s0, t0] = cs[i], [s1, t1] = cs[(i + 1) % 4];
        const a = P(s0, y0, t0), b = P(s1, y0, t1), m = P(s, y0, t);
        // outward: from the stack's middle to the middle of this side
        const n0 = [(a[0] + b[0]) / 2 - m[0], 0, (a[2] + b[2]) / 2 - m[2]], ln = Math.hypot(n0[0], n0[2]) || 1;
        const n = [n0[0] / ln, 0, n0[2] / ln];
        quad(Rf, a, b, [b[0], y1, b[2]], [a[0], y1, a[2]], n, [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]], col);
      }
      quad(Rf, P(cs[3][0], y1, cs[3][1]), P(cs[2][0], y1, cs[2][1]), P(cs[1][0], y1, cs[1][1]), P(cs[0][0], y1, cs[0][1]), [0, 1, 0], [[0, 0], [0.3, 0], [0.3, 0.3], [0, 0.3]], col.map((v) => v * 0.4));
    }
  }
  // the far town: plain blocks, one picture repeated per bay and storey (a quad per wall)
  const F = { p: [], n: [], uv: [], c: [] };
  for (const b of farPlan()) {
    const hw = b.w / 2, P = (s, y, t) => [b.x + s, y, b.z + t];
    const yTop = -0.9 + GROUND + (b.storeys - 1) * STOREY, v0 = (Y0 + 0.9) / STOREY, v1 = (yTop + 0.9) / STOREY;
    const sides = [[[-hw, -b.d / 2], [hw, -b.d / 2], [0, 0, -1]], [[hw, b.d / 2], [-hw, b.d / 2], [0, 0, 1]], [[hw, -b.d / 2], [hw, b.d / 2], [1, 0, 0]], [[-hw, b.d / 2], [-hw, -b.d / 2], [-1, 0, 0]]];
    for (const [[s0, t0], [s1, t1], n] of sides) {
      const u = Math.max(1, Math.round(Math.hypot(s1 - s0, t1 - t0) / BAY));
      quad(F, P(s0, Y0, t0), P(s1, Y0, t1), P(s1, yTop, t1), P(s0, yTop, t0), n, [[0, v0], [u, v0], [u, v1], [0, v1]], b.tint);
    }
    const P0 = (s, y, t) => P(s, y, t - b.d / 2);
    addRoof(Rf, quad, P0, hw, b.d, yTop, b.hip, b.hip ? 3.6 : 2.6, b.roof);
  }
  return { walls: toGeometry(W), roofs: toGeometry(Rf), far: toGeometry(F), hills: hillGeometry() };
}

// A roof over a box: base at yTop (a little overhang), the top inset; hip = to a ridge, else a
// mansard with a flat cap. P(s, y, t) places a point: s along the front, t back from it.
function addRoof(Rf, quad, P, hw, d, yTop, hip, rise, tint) {
  const o = 0.35, inset = hip ? Math.min(hw * 2, d) / 2 - 0.4 : 1.1;
  const base = [P(-hw - o, yTop, -o), P(hw + o, yTop, -o), P(hw + o, yTop, d + o), P(-hw - o, yTop, d + o)];
  const upper = [P(-hw + inset, yTop + rise, inset), P(hw - inset, yTop + rise, inset), P(hw - inset, yTop + rise, d - inset), P(-hw + inset, yTop + rise, d - inset)];
  for (let i = 0; i < 4; i++) {
    const a = base[i], b = base[(i + 1) % 4], c = upper[(i + 1) % 4], e = upper[i];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
    if (n[1] < 0) n = n.map((v) => -v);
    const L = Math.hypot(...e1) / 2, S = Math.hypot(...e2) / 2;
    quad(Rf, a, b, c, e, n, [[0, 0], [L, 0], [L, S], [0, S]], tint);   // quad() winds it to face n
  }
  if (!hip) quad(Rf, upper[3], upper[2], upper[1], upper[0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], tint.map((v) => v * 0.9));
}

// The town goes on past the rows, out to the foot of the hills: blocks on a 24 m grid, some left
// out (a park, a yard, a wider street), lower where the sun sets so its glow stays open.
export function farPlan(seed = 1912) {
  const R = rng(seed), out = [], G = 24;
  for (let gx = -16; gx <= 16; gx++) for (let gz = -16; gz <= 16; gz++) {
    const x = C[0] + gx * G + (R() - 0.5) * 3, z = C[1] + gz * G + (R() - 0.5) * 3;
    const w = 13 + R() * 7, d = 11 + R() * 7, st = R(), tint = TINTS[Math.floor(R() * TINTS.length)], roof = ROOFS[Math.floor(R() * ROOFS.length)], hip = R() < 0.4, skip = R();
    const r = Math.hypot(x - C[0], z - C[1]);
    if (r > 390 || r < 60) continue;
    // inside the rows (and their yards) the near houses stand
    if (x - w / 2 < 128 && x + w / 2 > -128 && z - d / 2 < 140 && z + d / 2 > -190) continue;
    if (skip < 0.22) continue;
    const a = Math.atan2(-(z - C[1]), -(x - C[0]));
    const sunset = Math.min(1, Math.max(0, (0.9 - Math.abs(Math.atan2(Math.sin(a - 0.35), Math.cos(a - 0.35)))) / 0.5));
    const storeys = Math.max(2, Math.round(3 + st * 4 - sunset * 2));
    const g = 0.9 + R() * 0.12;
    out.push({ x, z, w, d, storeys, tint: tint.map((v) => v * g), roof, hip });
  }
  return out;
}

function toGeometry(T) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(T.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(T.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(T.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(T.c, 3));
  g.computeBoundingSphere();
  return g;
}

// The wooded hills: a ring round the town, its height in degrees above the eye. Low (under 2
// degrees) where the sun sets, west to north-west, so the evening sun stays above the ridge.
export function hillHeight(a, seed = 7) {
  // a: compass angle of the direction from the town, 0 = west, turning to north (PI/2), east (PI),
  // south (3PI/2). The sun sets between 0 and about 0.6.
  const n = (k, f, p) => Math.sin(a * k + p + seed) * f;
  let deg = 4.2 + n(2, 1.4, 0.3) + n(5, 0.9, 1.7) + n(11, 0.45, 0.2) + n(23, 0.2, 2.1);
  const sunset = Math.min(1, Math.max(0, (0.9 - Math.abs(Math.atan2(Math.sin(a - 0.35), Math.cos(a - 0.35)))) / 0.5));   // flat over the sun's path, fading out past it
  deg = deg * (1 - sunset) + Math.min(deg, 1.6) * sunset;
  return Math.max(0.6, deg);
}

function hillGeometry() {
  const SEG = 144, RINGS = [430, 560, 760, 1000], p = [], c = [], idx = [];
  const forest = [0.07, 0.1, 0.055], far = [0.16, 0.2, 0.22];
  for (let r = 0; r < RINGS.length; r++) {
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      // compass angle to world: west is -x, north is -z
      const dx = -Math.cos(a), dz = -Math.sin(a);
      const R0 = RINGS[r], deg = hillHeight(a), k = r / (RINGS.length - 1);
      // the near ring rises from the plain; the far rings carry the ridge, the last one a second, bluer ridge
      const h = r === 0 ? 0 : Math.tan((deg * (r === 3 ? 1.15 : r === 2 ? 1 : 0.55) * Math.PI) / 180) * R0;
      const wob = 1 + 0.06 * Math.sin(a * 17 + r * 3) + 0.04 * Math.sin(a * 41 + r);
      p.push(C[0] + dx * R0, Y0 + h * wob, C[1] + dz * R0);
      const t = Math.min(1, k * 1.1), m = 0.85 + 0.3 * (0.5 + 0.5 * Math.sin(a * 29 + r * 2.3));
      c.push((forest[0] + (far[0] - forest[0]) * t) * m, (forest[1] + (far[1] - forest[1]) * t) * m, (forest[2] + (far[2] - forest[2]) * t) * m);
    }
  }
  const row = SEG + 1;
  for (let r = 0; r + 1 < RINGS.length; r++) for (let i = 0; i < SEG; i++) {
    const a = r * row + i, b = a + 1, d = a + row, e = d + 1;
    idx.push(a, b, d, b, e, d);   // (wound so the hills face up)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- pictures (browser only)
// The facade picture: four cells of one bay (3.1 m wide, one storey high), plaster a little
// stained, windows dark with a pale sky caught in the upper panes.
function facadeTexture() {
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), R = rng(77), H = N / 2;
  const cell = (k, draw) => { g.save(); g.translate((k % 2) * H, k < 2 ? 0 : H); draw(); g.restore(); };
  const plaster = () => {
    g.fillStyle = '#c9c2b4'; g.fillRect(0, 0, H, H);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${90 + R() * 60},${80 + R() * 50},${60 + R() * 40},${0.05 + R() * 0.06})`; g.fillRect(R() * H, R() * H, 2 + R() * 14, 2 + R() * 22); }
    // a cornice band at the top, grime running down from it
    g.fillStyle = 'rgba(70,60,50,0.35)'; g.fillRect(0, 0, H, 8);
    const gr = g.createLinearGradient(0, 8, 0, 60); gr.addColorStop(0, 'rgba(60,52,44,0.25)'); gr.addColorStop(1, 'rgba(60,52,44,0)'); g.fillStyle = gr; g.fillRect(0, 8, H, 52);
  };
  const glass = (x, y, w, h) => {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#6f7b86'); gr.addColorStop(0.35, '#2a3036'); gr.addColorStop(1, '#14171a');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.strokeStyle = '#e8e2d4'; g.lineWidth = 4; g.strokeRect(x, y, w, h);
    g.lineWidth = 3; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h * 0.36); g.lineTo(x + w, y + h * 0.36); g.stroke();
  };
  const shutter = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; for (let yy = y + 4; yy < y + h; yy += 7) { g.beginPath(); g.moveTo(x + 2, yy); g.lineTo(x + w - 2, yy); g.stroke(); } };
  const sill = (x, y, w) => { g.fillStyle = '#e4ddd0'; g.fillRect(x - 6, y, w + 12, 6); g.fillStyle = 'rgba(40,34,28,0.4)'; g.fillRect(x - 6, y + 6, w + 12, 3); };
  const greens = ['#4f6b55', '#5d6f7a', '#7a6a52', '#3f5a4c'];
  // 0: tall window, shutters open against the wall, a balcony rail
  cell(0, () => {
    plaster(); const x = 92, y = 52, w = 72, h = 150;
    const col = greens[0];
    shutter(x - 38, y, 34, h, col); shutter(x + w + 4, y, 34, h, col);
    glass(x, y, w, h); sill(x, y + h, w);
    g.strokeStyle = '#2b2b2b'; g.lineWidth = 3; g.strokeRect(x - 8, y + h - 52, w + 16, 46);
    for (let xx = x - 2; xx < x + w + 8; xx += 9) { g.beginPath(); g.moveTo(xx, y + h - 52); g.lineTo(xx, y + h - 6); g.stroke(); }
  });
  // 1: shutters closed
  cell(1, () => { plaster(); const x = 92, y = 52, w = 72, h = 150; g.fillStyle = '#e8e2d4'; g.fillRect(x - 4, y - 4, w + 8, h + 8); shutter(x, y, w / 2 - 1, h, greens[1]); shutter(x + w / 2 + 1, y, w / 2 - 1, h, greens[1]); sill(x, y + h, w); });
  // 2: a shop front: a dark window under a faded awning, a door
  cell(2, () => {
    plaster(); g.fillStyle = '#3b2f26'; g.fillRect(14, 70, H - 28, H - 70);
    glass(24, 84, 150, 140); g.fillStyle = '#20180f'; g.fillRect(184, 84, 50, H - 84);
    g.fillStyle = '#7d3b2c'; g.fillRect(8, 40, H - 16, 26); g.fillStyle = 'rgba(240,230,210,0.5)'; for (let xx = 8; xx < H - 8; xx += 24) g.fillRect(xx, 40, 12, 26);
    g.fillStyle = '#d8ccb0'; g.fillRect(30, 18, H - 60, 16);
  });
  // 3: plain wall, a small window
  cell(3, () => { plaster(); glass(104, 90, 48, 70); sill(104, 160, 48); });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// The far blocks' wall: one bay of one storey, repeated (plaster, a window, a sill).
function farTexture() {
  const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = '#c4bdaf'; g.fillRect(0, 0, N, N);
  g.fillStyle = 'rgba(70,60,50,0.3)'; g.fillRect(0, 0, N, 5);
  const gr = g.createLinearGradient(0, 26, 0, 100); gr.addColorStop(0, '#59636c'); gr.addColorStop(0.4, '#22272c'); gr.addColorStop(1, '#15181b');
  g.fillStyle = gr; g.fillRect(44, 26, 40, 74);
  g.fillStyle = '#e2dbcd'; g.fillRect(40, 100, 48, 5);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// Slate courses for the roofs (tiles every 2 m of roof).
function roofTexture() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), R = rng(5);
  g.fillStyle = '#8a8c90'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < N; y += 16) for (let x = (y / 16) % 2 ? -10 : 0; x < N; x += 20) {
    const v = 110 + R() * 50; g.fillStyle = `rgb(${v},${v + 2},${v + 8})`; g.fillRect(x + 1, y + 1, 18, 14);
  }
  g.fillStyle = 'rgba(30,30,34,0.5)'; for (let y = 0; y < N; y += 16) g.fillRect(0, y, N, 2);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// The whole backdrop: a group to add to the scene, and update(camera) to call once a frame.
export function buildSkyline() {
  const geo = skylineGeometry();
  const mat = (opts) => { const m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.95, metalness: 0 }, opts)); m.userData.lightmap = false; return patchStandard(m); };
  const walls = new THREE.Mesh(geo.walls, mat({ map: facadeTexture() }));
  const roofs = new THREE.Mesh(geo.roofs, mat({ map: roofTexture(), roughness: 0.75 }));
  const far = new THREE.Mesh(geo.far, mat({ map: farTexture() }));
  const hills = new THREE.Mesh(geo.hills, mat({ roughness: 1 }));
  const group = new THREE.Group(); group.name = 'skyline';
  walls.name = 'skyline:walls'; roofs.name = 'skyline:roofs'; far.name = 'skyline:far'; hills.name = 'skyline:hills';
  for (const m of [walls, roofs, far, hills]) { m.castShadow = false; m.receiveShadow = false; m.matrixAutoUpdate = false; m.updateMatrix(); group.add(m); }
  group.matrixAutoUpdate = false;
  return {
    group,
    // hidden underwater (the Deep lies below the square, and the water hides everything that far)
    // and when the camera is indoors
    update(camera, indoors = false) { group.visible = camera.position.y > -8 && !indoors; },
  };
}
