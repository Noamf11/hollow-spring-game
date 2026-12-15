// lightmapUV.js: where each surface keeps its baked light.
//
// Light that is ray-traced offline (tools/bake/) is stored in pictures called lightmaps. Every
// surface needs its own private patch of those pictures: two walls must never share a pixel, or
// the light of one would show on the other. This file hands out those patches. It is pure
// arithmetic on lists of triangles (no three.js), so Node tests it and the game and the bake tool
// get the very same answer every time: the game works the patches out again while it loads, so
// nothing big has to be shipped, and Blender bakes into exactly the same places.
//
// How:
//   1. charts: the triangles of one piece (a box, a wall, a moulding) are grouped into "charts",
//      connected triangles that face roughly the same way (within `angle` degrees of the first
//      one). A chart is laid flat by looking at it straight along that first triangle's normal.
//   2. size: a chart gets `density` pixels per metre (a hidden or unimportant material can ask for
//      fewer), at least one pixel, plus `pad` pixels of margin on every side. The bake fills the
//      margin with the colour of the nearest edge, so the smooth filtering of the graphics card
//      never mixes in a neighbour's light.
//   3. packing: charts are sorted tallest first and laid into square pages like books on shelves,
//      each one as low as it fits (a "skyline": the outline of what is already placed). A page that
//      is full opens the next one.
// The result for every vertex is (page + u, v): the whole part is the page, the fraction where on
// the page. Pages are size x size pixels.

export const LM_DEFAULTS = { density: 10, size: 2048, pad: 2, angle: 60 };

// ---- 1. charts --------------------------------------------------------------------------------
// pos: Float32Array, 9 numbers per triangle (no index). scale: pixels per metre for this piece.
// Returns { loc: Float32Array (2 per vertex: position on the chart, in pixels from its corner),
//           tri: Int32Array (chart number of each triangle, counted from 0 in this piece),
//           sizes: [[w, h], ...] (each chart's size in whole pixels, at least 1) }
export function chartPiece(pos, scale, angle = LM_DEFAULTS.angle) {
  const nt = (pos.length / 9) | 0, nv = nt * 3;
  // Weld: corners at the same place (to a millimetre) are one point, so triangles that share an
  // edge can find each other. Positions are taken relative to the piece's own corner, which keeps
  // the numbers small enough to pack three of them into one exact key.
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, ext = 0;
  for (let i = 0; i < pos.length; i += 3) { if (pos[i] < x0) x0 = pos[i]; if (pos[i + 1] < y0) y0 = pos[i + 1]; if (pos[i + 2] < z0) z0 = pos[i + 2]; }
  for (let i = 0; i < pos.length; i += 3) ext = Math.max(ext, pos[i] - x0, pos[i + 1] - y0, pos[i + 2] - z0);
  const K = 131072, q = Math.max(1e-3, ext / (K - 2));
  const ids = new Int32Array(nv), seen = new Map();
  for (let v = 0; v < nv; v++) {
    const key = (Math.round((pos[v * 3] - x0) / q) * K + Math.round((pos[v * 3 + 1] - y0) / q)) * K + Math.round((pos[v * 3 + 2] - z0) / q);
    let id = seen.get(key);
    if (id === undefined) { id = seen.size; seen.set(key, id); }
    ids[v] = id;
  }
  // Face normals (unit length; zero for a triangle with no area).
  const fn = new Float32Array(nt * 3), flat = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const i = t * 9;
    const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2];
    const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) { flat[t] = 1; continue; }
    fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
  }
  // Neighbours across shared edges (up to three per triangle; an edge shared by more than two
  // triangles links only the first two, which is enough to grow a chart).
  const nb = new Int32Array(nt * 3).fill(-1), edges = new Map(), nid = seen.size;
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const a = ids[t * 3 + k], b = ids[t * 3 + ((k + 1) % 3)];
    if (a === b) continue;
    const key = a < b ? a * nid + b : b * nid + a, o = edges.get(key);
    if (o === undefined) edges.set(key, t * 3 + k);
    else if (o >= 0) { nb[t * 3 + k] = (o / 3) | 0; nb[o] = t; edges.set(key, -1); }
  }
  // Grow charts from the first triangle not yet taken.
  const tri = new Int32Array(nt).fill(-1), cosA = Math.cos((angle * Math.PI) / 180);
  const seeds = [], stack = [];
  for (let s = 0; s < nt; s++) {
    if (tri[s] >= 0 || flat[s]) continue;
    const c = seeds.length; seeds.push(s); tri[s] = c; stack.push(s);
    const sx = fn[s * 3], sy = fn[s * 3 + 1], sz = fn[s * 3 + 2];
    while (stack.length) {
      const t = stack.pop();
      for (let k = 0; k < 3; k++) {
        const o = nb[t * 3 + k];
        if (o < 0 || tri[o] >= 0) continue;
        if (!flat[o] && fn[o * 3] * sx + fn[o * 3 + 1] * sy + fn[o * 3 + 2] * sz < cosA) continue;
        tri[o] = c; stack.push(o);
      }
    }
  }
  // Triangles with no area left over (not touching any chart) share one last tiny chart: they
  // cannot be seen, they only need some valid place.
  let spare = -1;
  for (let t = 0; t < nt; t++) if (tri[t] < 0) { if (spare < 0) { spare = seeds.length; seeds.push(t); } tri[t] = spare; }
  // Lay each chart flat: look along its first triangle's normal. "Across" is horizontal where it
  // can be, so walls and floors get pixel rows that run level with the building.
  const nc = seeds.length, basis = new Float32Array(nc * 6);
  for (let c = 0; c < nc; c++) {
    const s = seeds[c];
    let nx = fn[s * 3], ny = fn[s * 3 + 1], nz = fn[s * 3 + 2];
    if (!nx && !ny && !nz) ny = 1;
    // t = up x n (or forward x n for a face that looks up or down), b = n x t
    let tx, ty, tz;
    if (Math.abs(ny) < 0.99) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; }
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    basis.set([tx, ty, tz, bx, by, bz], c * 6);
  }
  const loc = new Float32Array(nv * 2), lo = new Float64Array(nc * 2).fill(Infinity), hi = new Float64Array(nc * 2).fill(-Infinity);
  for (let v = 0; v < nv; v++) {
    const c = tri[(v / 3) | 0], B = c * 6, px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2];
    const s = px * basis[B] + py * basis[B + 1] + pz * basis[B + 2], t = px * basis[B + 3] + py * basis[B + 4] + pz * basis[B + 5];
    loc[v * 2] = s; loc[v * 2 + 1] = t;
    if (s < lo[c * 2]) lo[c * 2] = s; if (s > hi[c * 2]) hi[c * 2] = s;
    if (t < lo[c * 2 + 1]) lo[c * 2 + 1] = t; if (t > hi[c * 2 + 1]) hi[c * 2 + 1] = t;
  }
  // Whole pixels per chart, and the chart stretched to fill them exactly (at most one pixel more
  // than the true size, so the stretch is small except on slivers, which do not matter).
  const sizes = [], k = new Float64Array(nc * 2);
  for (let c = 0; c < nc; c++) {
    const w = hi[c * 2] - lo[c * 2], h = hi[c * 2 + 1] - lo[c * 2 + 1];
    const pw = Math.max(1, Math.ceil(w * scale - 1e-6)), ph = Math.max(1, Math.ceil(h * scale - 1e-6));
    sizes.push([pw, ph]);
    k[c * 2] = w > 1e-9 ? pw / w : 0; k[c * 2 + 1] = h > 1e-9 ? ph / h : 0;
  }
  for (let v = 0; v < nv; v++) {
    const c = tri[(v / 3) | 0];
    loc[v * 2] = (loc[v * 2] - lo[c * 2]) * k[c * 2];
    loc[v * 2 + 1] = (loc[v * 2 + 1] - lo[c * 2 + 1]) * k[c * 2 + 1];
  }
  return { loc, tri, sizes };
}

// ---- 3. packing -------------------------------------------------------------------------------
// rects: [[w, h], ...] in pixels, margin not included. Returns { at: [[page, x, y], ...] (the
// corner of each rect's margin box), pages }. The same list always packs the same way.
export function packRects(rects, size = LM_DEFAULTS.size, pad = LM_DEFAULTS.pad) {
  const n = rects.length, at = new Array(n);
  const order = Array.from({ length: n }, (_, i) => i);
  const W = (i) => Math.min(size, rects[i][0] + 2 * pad), H = (i) => Math.min(size, rects[i][1] + 2 * pad);
  order.sort((a, b) => H(b) - H(a) || W(b) - W(a) || a - b);
  const pages = [];       // each page: its skyline, a list of [x, y, w] segments covering 0..size
  for (const i of order) {
    const w = W(i), h = H(i);
    let placed = false;
    for (let p = 0; p < pages.length && !placed; p++) placed = place(pages[p], w, h, size, i, p, at);
    if (!placed) { pages.push([[0, 0, size]]); place(pages[pages.length - 1], w, h, size, i, pages.length - 1, at); }
  }
  return { at, pages: pages.length };
}
// Lowest place for a w x h box on a skyline (then the leftmost); raises the skyline under it.
function place(sky, w, h, size, i, p, at) {
  let best = -1, bestY = Infinity;
  for (let s = 0; s < sky.length; s++) {
    const x = sky[s][0];
    if (x + w > size) break;
    let y = 0, rest = w;
    for (let r = s; r < sky.length && rest > 0; r++) { y = Math.max(y, sky[r][1]); rest -= sky[r][2]; }
    if (y + h <= size && y < bestY) { bestY = y; best = s; }
  }
  if (best < 0) return false;
  const x = sky[best][0], y = bestY;
  at[i] = [p, x, y];
  // replace the segments under [x, x + w) by one at height y + h
  const out = [];
  for (const seg of sky) {
    const a = seg[0], b = seg[0] + seg[2];
    if (b <= x || a >= x + w) { out.push(seg); continue; }
    if (a < x) out.push([a, seg[1], x - a]);
    if (b > x + w) out.push([x + w, seg[1], b - (x + w)]);
  }
  out.push([x, y + h, w]);
  out.sort((m, n) => m[0] - n[0]);
  // merge neighbours of equal height (keeps the skyline short)
  sky.length = 0;
  for (const seg of out) { const l = sky[sky.length - 1]; if (l && l[1] === seg[1] && l[0] + l[2] === seg[0]) l[2] += seg[2]; else sky.push(seg.slice()); }
  return true;
}

// ---- all together ------------------------------------------------------------------------------
// pieces: [{ pos: Float32Array, scale }] (scale = pixels per metre for that piece). Returns
// { uv: [Float32Array per piece, 3 numbers per vertex: page + u, v, 1], pages, charts, used }
// (used = share of the pages' pixels covered by charts and their margins).
export function lightmapUV(pieces, { size = LM_DEFAULTS.size, pad = LM_DEFAULTS.pad, angle = LM_DEFAULTS.angle } = {}) {
  const charted = pieces.map((p) => chartPiece(p.pos, p.scale, angle));
  const rects = [], first = [];
  for (const c of charted) { first.push(rects.length); for (const s of c.sizes) rects.push([Math.min(s[0], size - 2 * pad), Math.min(s[1], size - 2 * pad)]); }
  const { at, pages } = packRects(rects, size, pad);
  let used = 0; for (const r of rects) used += (r[0] + 2 * pad) * (r[1] + 2 * pad);
  const uv = charted.map((c, pi) => {
    const nv = c.loc.length / 2, out = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      const ci = first[pi] + c.tri[(v / 3) | 0], [pg, x, y] = at[ci], r = rects[ci], s = c.sizes[ci - first[pi]];
      // (a chart bigger than a page was squeezed to fit: scale its pixels down with it)
      const lx = c.loc[v * 2] * (r[0] / s[0]), ly = c.loc[v * 2 + 1] * (r[1] / s[1]);
      out[v * 3] = pg + (x + pad + lx) / size;
      out[v * 3 + 1] = (y + pad + ly) / size;
      out[v * 3 + 2] = 1;
    }
    return out;
  });
  return { uv, pages, charts: rects.length, used: used / (pages * size * size), rects, at };
}

// A short fingerprint of numbers (FNV-1a over values rounded to `step`), as 8 hex digits. Used
// to tell whether the baked light still belongs to this geometry: rounding keeps the answer the
// same on every computer, even where the last digit of a sine differs between browsers.
export function fingerprint(h, arr, step) {
  for (let i = 0; i < arr.length; i++) {
    let v = Math.round(arr[i] / step) | 0;
    for (let k = 0; k < 4; k++) { h = Math.imul(h ^ (v & 255), 0x01000193) >>> 0; v >>= 8; }
  }
  return h;
}
export function fingerprintText(h, s) { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h; }
