// Ageing: turns a freshly printed sheet (ink on white, drawn by a sheet's own code) into the
// paper you would find in the Kursaal 47 years after the flood. Everything here is per pixel on
// plain arrays, so the result is exact (no canvas premultiplication) and repeatable from a seed.
//
// What it does, in the order it happens to real paper:
//   paper    the stock: its colour, fibre and cloudiness (newsprint, bond, card, buff, photo...)
//   tone     yellowing, strongest at the edges where air reaches the paper (edge burn)
//   fade     sunlight bleaches ink: magenta and yellow go first, cyan and black last, so faded
//            posters drift towards blue; a rectangle a frame or another poster covered stays bright
//   wear     ink rubbed off where hands and shoulders touched the sheet
//   dirt     grime gathered at the edges and the bottom
//   foxing   rust-brown spots of mould in the paper
//   rings    rings from wet glasses and cups, with darker rims (tide marks)
//   tide     the flood's line: below it the paper is stained, at it a brown edge with a wavy crest
//   mould    dark speckles where the paper stayed damp
//   folds    straight folds (also in the height map), dirt and cracked ink along them
//   crumple  a random network of creases (only in the height map, plus a little shading)
//   cockle   the waviness of paper that was wet and dried again
//   tears    ragged edges, missing corners, rips, pin and staple holes with rust halos (alpha)
//   tape     yellowed sticky tape, glossier than the paper
//
// Output: rgba (colour, alpha = cut-out) and nrm (rgb = tangent-space normal, a = roughness),
// both Uint8ClampedArray of W x H x 4. The normal map is OpenGL style (green = up the sheet),
// which is what three.js expects with its default flipped textures.
import { field, fbm, clamp, smooth, lerp } from './core.js';

// Paper stocks: colour (sRGB 0..1), fibre (fine mottle), cloud (formation: the uneven thickness
// you see against the light), rough (how matte), core (the colour inside torn edges), yellow
// (how fast it yellows: newsprint fast, rag paper slowly), tooth (height of the fibre).
export const PAPERS = {
  newsprint: { color: [0.87, 0.85, 0.77], fibre: 0.07, cloud: 0.07, rough: 0.92, core: [0.93, 0.91, 0.84], yellow: 1.5, tooth: 0.05 },
  bond: { color: [0.96, 0.95, 0.91], fibre: 0.035, cloud: 0.04, rough: 0.85, core: [0.98, 0.97, 0.94], yellow: 0.8, tooth: 0.035 },
  card: { color: [0.95, 0.92, 0.85], fibre: 0.03, cloud: 0.03, rough: 0.8, core: [0.97, 0.95, 0.9], yellow: 0.7, tooth: 0.04 },
  coated: { color: [0.97, 0.96, 0.93], fibre: 0.012, cloud: 0.015, rough: 0.55, core: [0.97, 0.96, 0.94], yellow: 0.5, tooth: 0.01 },
  poster: { color: [0.95, 0.94, 0.9], fibre: 0.04, cloud: 0.05, rough: 0.82, core: [0.97, 0.96, 0.93], yellow: 1.0, tooth: 0.04 },
  buff: { color: [0.91, 0.84, 0.68], fibre: 0.06, cloud: 0.07, rough: 0.9, core: [0.93, 0.88, 0.76], yellow: 1.1, tooth: 0.06 },
  music: { color: [0.94, 0.9, 0.8], fibre: 0.04, cloud: 0.05, rough: 0.86, core: [0.96, 0.94, 0.87], yellow: 0.9, tooth: 0.04 },
  photo: { color: [0.97, 0.96, 0.93], fibre: 0.006, cloud: 0.01, rough: 0.32, core: [0.96, 0.95, 0.93], yellow: 0.6, tooth: 0.005 },
  enamel: { color: [1, 1, 1], fibre: 0.006, cloud: 0.01, rough: 0.2, core: [0.25, 0.16, 0.11], yellow: 0.15, tooth: 0.005 },
  plastic: { color: [1, 1, 1], fibre: 0.004, cloud: 0.008, rough: 0.38, core: [0.9, 0.9, 0.88], yellow: 0.5, tooth: 0.003 },
};

// How strongly sunlight bleaches each ink, by the channel it absorbs: black and cyan (which
// absorb red) last; magenta (absorbs green) and yellow (absorbs blue) go first.
const FADE_RATE = [0.5, 0.88, 0.97];

// Distance from point (px, py) to segment a-b, and which side of the line it is on.
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2);
  const cx = ax + dx * t, cy = ay + dy * t;
  return { d: Math.hypot(px - cx, py - cy), side: Math.sign((px - ax) * dy - (py - ay) * dx), t };
}

// Spots of a kind spread over the sheet: { x, y (px), r (px), k (strength), ... }.
function spots(R, W, H, n, rMin, rMax, bias) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let x = R() * W, y = R() * H;
    if (bias === 'edges' && R() < 0.6) { const e = Math.floor(R() * 4); if (e === 0) x = R() * W * 0.12; else if (e === 1) x = W - R() * W * 0.12; else if (e === 2) y = R() * H * 0.12; else y = H - R() * H * 0.12; }
    if (bias === 'bottom') y = H - Math.pow(R(), 2) * H * 0.5;
    const cl = R() < 0.35 ? 1 + Math.floor(R() * 5) : 1;    // spots come in small clusters
    for (let c = 0; c < cl; c++) out.push({ x: x + (R() - 0.5) * rMax * 8 * (c > 0), y: y + (R() - 0.5) * rMax * 8 * (c > 0), r: lerp(rMin, rMax, Math.pow(R(), 2)), k: 0.4 + R() * 0.6, s: R() });
  }
  return out;
}

export function age(S, A = {}, R) {
  const { W, H } = S, u = S.u, N = W * H;
  const P = { ...PAPERS[A.paper || 'bond'], ...(A.paperOverride || {}) };
  const src = S.x.getImageData(0, 0, W, H).data;
  // cut-outs (letter-board letters, stencilled paint): the drawing is white shapes on black;
  // its brightness becomes the alpha and the colour is the bare material (paint, plastic)
  let cutLuma = null;
  if (A.cutout) {
    cutLuma = new Float32Array(N);
    for (let i = 0; i < N; i++) { cutLuma[i] = src[i * 4] / 255; src[i * 4] = src[i * 4 + 1] = src[i * 4 + 2] = 255; }
  }
  const col = new Float32Array(N * 3), alpha = new Float32Array(N).fill(1), rough = new Float32Array(N).fill(P.rough);
  const hgt = new Float32Array(N);          // height in mm (only its slopes matter)
  const mm = (v) => v * u;                   // mm -> px

  // ---- the paper itself
  const fine = field(W, H, Math.max(8, W / mm(0.35)), R), fib2 = field(W, H, Math.max(8, W / mm(1.2)), R);
  const cloud = fbm(W, H, Math.max(3, W / mm(25)), 3, R);
  const big = fbm(W, H, 3, 3, R);           // the big, slow variation: patchy toning, cockle
  const tone = (A.tone ?? 0.4) * P.yellow, edgeTone = (A.edgeTone ?? 0.5) * P.yellow;
  const fadeAmt = A.fade ?? 0.2, fd = A.fadeDir || [0, -1];
  const fdl = Math.hypot(fd[0], fd[1]) || 1;
  const wear = A.wear ?? 0, dirt = A.dirt ?? 0.2;
  const wearMask = wear ? fbm(W, H, Math.max(4, W / mm(18)), 3, R) : null;
  const dirtMask = dirt ? fbm(W, H, Math.max(4, W / mm(30)), 4, R) : null;
  const shade = (A.shade || []).map((r) => [r[0] * W, r[1] * H, r[2] * W, r[3] * H]);
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const de = Math.min(x, W - 1 - x, y, H - 1 - y) / u;      // mm to the nearest edge
      const fx = x / W - 0.5, fy = y / H - 0.5;
      // paper colour, fibre, formation
      const f = (fine[i] - 0.5) * P.fibre * 1.4 + (fib2[i] - 0.5) * P.fibre + (cloud[i] - 0.5) * P.cloud;
      const t = clamp(tone * (0.7 + 0.6 * big[i]) + edgeTone * Math.exp(-de / 7) * (0.6 + 0.8 * cloud[i]), 0, 1.6);
      const pr = P.color[0] * (1 + f) * (1 - 0.05 * t), pg = P.color[1] * (1 + f) * (1 - 0.1 * t), pb = P.color[2] * (1 + f) * (1 - 0.3 * t);
      // ink: what the print absorbs, faded by the sun along fadeDir (plus patchiness)
      let fa = fadeAmt * clamp(0.55 + (fx * fd[0] + fy * fd[1]) / fdl * 0.9 + (big[i] - 0.5) * 0.5, 0, 1.3);
      for (const s of shade) if (x >= s[0] && x <= s[2] && y >= s[1] && y <= s[3]) {
        // under a frame or an overlapping sheet: not faded, with a soft edge
        const e = Math.min(x - s[0], s[2] - x, y - s[1], s[3] - y) / u;
        fa *= 1 - 0.85 * smooth(0, 1.5, e);
      }
      const w = wear ? clamp((wearMask[i] - (1 - wear * 0.6)) * 3.5) : 0;
      const j = i * 4;
      for (let c = 0; c < 3; c++) {
        let a = 1 - src[j + c] / 255;
        a *= 1 - clamp(fa * FADE_RATE[c]) * 0.92;
        a *= 1 - w * 0.85;
        a = Math.min(a, 0.97);
        col[i * 3 + c] = (c === 0 ? pr : c === 1 ? pg : pb) * (1 - a);
      }
      // printed ink is a touch glossier than bare paper
      const inkAmt = 1 - (src[j] + src[j + 1] + src[j + 2]) / 765;
      rough[i] = P.rough - inkAmt * (A.inkGloss ?? 0.08) * (1 - w);
      // dirt at the edges and near the bottom, in cloudy patches
      if (dirt) {
        const dk = dirt * clamp(Math.pow(dirtMask[i], 1.6) * (0.5 + 1.2 * Math.exp(-de / 18) + 0.6 * clamp(fy + 0.2)));
        col[i * 3] *= 1 - dk * 0.32; col[i * 3 + 1] *= 1 - dk * 0.36; col[i * 3 + 2] *= 1 - dk * 0.42;
      }
      hgt[i] = (fine[i] - 0.5) * P.tooth + (fib2[i] - 0.5) * P.tooth * 0.8 + (big[i] - 0.5) * (A.cockle ?? 0.1) * 2.2 + (cloud[i] - 0.5) * (A.cockle ?? 0.1) * 0.5;
    }
  }
  const stain = (i, k, sc) => { col[i * 3] *= 1 - k * (1 - sc[0]); col[i * 3 + 1] *= 1 - k * (1 - sc[1]); col[i * 3 + 2] *= 1 - k * (1 - sc[2]); };

  // ---- foxing: brown spots with a darker core and a soft halo
  const nf = Math.round((A.foxing ?? 0) * (W * H) / (u * u) / 900);
  for (const s of spots(R, W, H, nf, mm(0.25), mm(A.foxSize || 2.2), A.foxBias || 'edges')) {
    const r = s.r * 2.2, x0 = Math.max(0, Math.floor(s.x - r)), x1 = Math.min(W - 1, Math.ceil(s.x + r)), y0 = Math.max(0, Math.floor(s.y - r)), y1 = Math.min(H - 1, Math.ceil(s.y + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, d = Math.hypot(x - s.x, y - s.y) / s.r * (0.85 + fine[i] * 0.3);
      if (d > 2.2) continue;
      const k = s.k * (Math.exp(-d * d * 2.2) * 0.55 + Math.exp(-d * d * 0.5) * 0.18);
      stain(i, k, [0.66, 0.46, 0.26]);
    }
  }
  // ---- rings left by wet glasses and cups: a darker rim, a faint fill, often a second ring
  for (const g of A.rings || []) {
    const cx = g.x * W, cy = g.y * H, r = mm(g.r || 38), wv = mm(g.w || 1.2), k = g.k ?? 0.35, col0 = g.color || [0.7, 0.52, 0.32];
    const n = field(W, H, 6, R);
    const x0 = Math.max(0, Math.floor(cx - r * 1.3)), x1 = Math.min(W - 1, Math.ceil(cx + r * 1.3)), y0 = Math.max(0, Math.floor(cy - r * 1.3)), y1 = Math.min(H - 1, Math.ceil(cy + r * 1.3));
    const arc = g.arc ?? 1, a0 = R() * Math.PI * 2;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, d = Math.hypot(x - cx, y - cy), rr = r * (1 + (n[i] - 0.5) * 0.06);
      let ang = (Math.atan2(y - cy, x - cx) - a0) / (Math.PI * 2); ang -= Math.floor(ang);
      const keep = ang < arc ? 1 : smooth(arc + 0.08, arc, ang);    // broken rings: a cup put down at an angle
      const rim = Math.exp(-Math.pow((d - rr) / wv, 2)) * (d < rr ? 1 : 0.5);
      const inner = d < rr ? 0.12 * (0.6 + n[i] * 0.8) : 0;
      const sec = g.double ? Math.exp(-Math.pow((d - rr * 0.94) / (wv * 0.7), 2)) * 0.5 : 0;
      const kk = k * keep * clamp(rim + inner + sec);
      if (kk > 0.002) { stain(i, kk, col0); hgt[i] += kk * 0.03; }
    }
  }
  // ---- the flood's tide line: stained below, a brown wavy edge, a fainter second crest
  if (A.tide) {
    const tl = field(W, 1, 7, R), tl2 = field(W, 1, 23, R), k = A.tideK ?? 0.5, tc = A.tideColor || [0.62, 0.48, 0.3];
    for (let x = 0; x < W; x++) {
      const yl = H * (1 - A.tide) + (tl[x] - 0.5) * mm(14) + (tl2[x] - 0.5) * mm(3.5);
      for (let y = Math.max(0, Math.floor(yl - mm(12))); y < H; y++) {
        const i = y * W + x, d = (y - yl) / u;                     // mm below the line
        const edge = Math.exp(-Math.pow(d / 1.3, 2)) * 0.9 + Math.exp(-Math.pow((d + 6) / 1.0, 2)) * 0.25;
        const body = d > 0 ? 0.28 * (0.6 + cloud[i] * 0.8) * (1 - 0.4 * smooth(0, 60, d)) : 0;
        const kk = k * clamp(edge + body);
        stain(i, kk, tc);
        rough[i] = Math.min(1, rough[i] + kk * 0.1);
        hgt[i] += kk * 0.04 + (d > 0 ? (big[i] - 0.5) * 0.25 : 0);   // dried after soaking: wavier below
      }
    }
  }
  // ---- mould: dark grey-green speckle in clusters, mostly low down or where it was damp
  const nm = Math.round((A.mould ?? 0) * (W * H) / (u * u) / 400);
  for (const s of spots(R, W, H, nm, mm(0.12), mm(0.6), A.mouldBias || 'bottom')) {
    const r = s.r * 1.8, x0 = Math.max(0, Math.floor(s.x - r)), x1 = Math.min(W - 1, Math.ceil(s.x + r)), y0 = Math.max(0, Math.floor(s.y - r)), y1 = Math.min(H - 1, Math.ceil(s.y + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, d = Math.hypot(x - s.x, y - s.y) / s.r;
      if (d < 1.8) stain(i, s.k * 0.7 * Math.exp(-d * d * 1.5), [0.36, 0.38, 0.3]);
    }
  }
  // ---- folds: straight lines across the sheet (a, b in 0..1 of the sheet); k > 0 a ridge
  // (mountain fold), k < 0 a valley. Dirt collects along the fold; ink cracks off its crest.
  const crackN = field(W, H, Math.max(8, W / mm(0.8)), R);
  const crease = (ax, ay, bx, by, k, wmm, dirtK, crack) => {
    const w = mm(wmm), x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
    const minx = Math.max(x0, Math.floor(Math.min(ax, bx) - w * 4)), maxx = Math.min(x1, Math.ceil(Math.max(ax, bx) + w * 4));
    const miny = Math.max(y0, Math.floor(Math.min(ay, by) - w * 4)), maxy = Math.min(y1, Math.ceil(Math.max(ay, by) + w * 4));
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const s = segDist(x, y, ax, ay, bx, by);
      if (s.d > w * 4) continue;
      const i = y * W + x, e = s.t <= 0 || s.t >= 1 ? 0 : 1;       // ends of a crease taper off
      const taper = Math.min(1, s.t * 8, (1 - s.t) * 8) * (e || 1);
      const q = s.d / w;
      hgt[i] += k * taper * (Math.exp(-q * 1.6) * 0.6 + Math.exp(-q * q * 0.2) * 0.4) * 0.45;
      const line = Math.exp(-q * q * 3) * taper;
      if (dirtK) stain(i, dirtK * line, [0.55, 0.5, 0.44]);
      if (crack && line > 0.3 && crackN[i] > 0.55) {
        // ink and surface rubbed off along the crest: back towards bare paper
        const b = crack * line * clamp((crackN[i] - 0.55) * 5);
        col[i * 3] = lerp(col[i * 3], P.core[0] * 0.95, b); col[i * 3 + 1] = lerp(col[i * 3 + 1], P.core[1] * 0.95, b); col[i * 3 + 2] = lerp(col[i * 3 + 2], P.core[2] * 0.95, b);
      }
    }
  };
  for (const f of A.folds || []) crease(f[0] * W, f[1] * H, f[2] * W, f[3] * H, f[4] ?? 1, f[5] ?? 0.9, A.foldDirt ?? 0.18, A.foldCrack ?? 0.6);
  const nc = Math.round((A.crumple ?? 0) * 40);
  for (let c = 0; c < nc; c++) {
    const x = R() * W, y = R() * H, a = R() * Math.PI, L = (0.15 + R() * 0.5) * Math.min(W, H);
    crease(x - Math.cos(a) * L / 2, y - Math.sin(a) * L / 2, x + Math.cos(a) * L / 2, y + Math.sin(a) * L / 2, (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.6), 0.5 + R() * 1.2, 0.05, 0.25);
  }

  // ---- cut-outs: ragged edges, missing corners, rips, holes
  // cut(i) is the signed distance in mm into the paper (negative = gone)
  const cut = new Float32Array(N).fill(1e3);
  const jag = field(W, H, Math.max(6, W / mm(6)), R), jag2 = field(W, H, Math.max(8, W / mm(0.9)), R);
  if (A.torn) {
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const de = Math.min(x, W - 1 - x, y, H - 1 - y) / u;
      if (de > 6) continue;
      const depth = A.torn * (0.15 + 2.2 * Math.pow(jag[i], 2.2)) + (jag2[i] - 0.5) * 0.35 * A.torn;
      cut[i] = Math.min(cut[i], de - depth);
    }
  }
  for (const c of A.corners || []) {
    // a corner torn off: corner index 0 top-left, 1 top-right, 2 bottom-right, 3 bottom-left
    const cx = c.c === 1 || c.c === 2 ? W : 0, cy = c.c >= 2 ? H : 0, sx = mm(c.w || c.size || 30), sy = mm(c.h || c.size || 30);
    for (let y = Math.max(0, Math.floor(cy - sy * 1.4)); y < Math.min(H, Math.ceil(cy + sy * 1.4)); y++) for (let x = Math.max(0, Math.floor(cx - sx * 1.4)); x < Math.min(W, Math.ceil(cx + sx * 1.4)); x++) {
      const i = y * W + x, dx = Math.abs(x - cx) / sx, dy = Math.abs(y - cy) / sy;
      const v = (1 - (dx + dy) - (jag[i] - 0.5) * 0.35 - (jag2[i] - 0.5) * 0.05) * Math.min(sx, sy) / u / 1.4;
      cut[i] = Math.min(cut[i], -v);
    }
  }
  for (const r of A.rips || []) {
    // a rip from p to q (0..1 of the sheet); the side `side` of it is gone (poster torn down)
    const ax = r[0] * W, ay = r[1] * H, bx = r[2] * W, by = r[3] * H, side = r[4] ?? 1, amp = mm(r[5] ?? 6);
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const along = ((x - ax) * dx + (y - ay) * dy) / L, across = (x - ax) * nx + (y - ay) * ny;
      const wob = (jag[i] - 0.5) * amp + (jag2[i] - 0.5) * amp * 0.15;
      if (along < -mm(5) || along > L + mm(5)) continue;
      cut[i] = Math.min(cut[i], (-side * (across - wob)) / u);
    }
  }
  for (const h of A.pins || []) {
    // a drawing-pin hole: a small round hole with a rust halo and a short split in the paper
    const cx = h[0] * W, cy = h[1] * H, r = mm(h[2] || 0.55), halo = mm(3.2 + R() * 2);
    for (let y = Math.max(0, Math.floor(cy - halo * 1.5)); y < Math.min(H, cy + halo * 1.5); y++) for (let x = Math.max(0, Math.floor(cx - halo * 1.5)); x < Math.min(W, cx + halo * 1.5); x++) {
      const i = y * W + x, d = Math.hypot(x - cx, y - cy);
      cut[i] = Math.min(cut[i], (d - r) / u);
      const k = 0.55 * Math.exp(-Math.pow(d / halo, 2) * 2.5) * (0.6 + jag2[i] * 0.8);
      stain(i, k, [0.6, 0.38, 0.2]);
      hgt[i] -= 0.12 * Math.exp(-Math.pow(d / (halo * 0.6), 2));
    }
  }
  for (const s of A.staples || []) {
    const cx = s[0] * W, cy = s[1] * H, len = mm(s[2] || 12), a = s[3] || 0;
    for (const e of [-0.5, 0.5]) {
      const hx = cx + Math.cos(a) * len * e, hy = cy + Math.sin(a) * len * e;
      for (let y = Math.max(0, Math.floor(hy - mm(4))); y < Math.min(H, hy + mm(4)); y++) for (let x = Math.max(0, Math.floor(hx - mm(4))); x < Math.min(W, hx + mm(4)); x++) {
        const i = y * W + x, d = Math.hypot(x - hx, y - hy);
        cut[i] = Math.min(cut[i], (d - mm(0.35)) / u);
        stain(i, 0.5 * Math.exp(-Math.pow(d / mm(2.2), 2)), [0.55, 0.35, 0.2]);
      }
    }
  }
  // alpha from the cut: one pixel of soft edge; the torn rim shows the whiter core of the paper
  const tornEdge = A.torn || (A.corners && A.corners.length) || (A.rips && A.rips.length);
  for (let i = 0; i < N; i++) {
    const c = cut[i];
    if (c > 2) continue;
    alpha[i] = clamp(c * u + 0.5);
    if (tornEdge && c < 0.9 && c > -0.3) {
      const k = (1 - smooth(0, 0.9, c)) * 0.55 * (0.5 + jag2[i]);
      col[i * 3] = lerp(col[i * 3], P.core[0], k); col[i * 3 + 1] = lerp(col[i * 3 + 1], P.core[1], k); col[i * 3 + 2] = lerp(col[i * 3 + 2], P.core[2], k);
      hgt[i] += 0.06 * k;
    }
  }
  // ---- sticky tape: yellowed, a little darker at its edges, glossy
  for (const t of A.tape || []) {
    const cx = t[0] * W, cy = t[1] * H, tw = mm(t[2] || 40), th = mm(t[3] || 18), a = t[4] || 0, ca = Math.cos(a), sa = Math.sin(a);
    const rr = Math.hypot(tw, th) / 2;
    for (let y = Math.max(0, Math.floor(cy - rr)); y < Math.min(H, cy + rr); y++) for (let x = Math.max(0, Math.floor(cx - rr)); x < Math.min(W, cx + rr); x++) {
      const lx = (x - cx) * ca + (y - cy) * sa, ly = -(x - cx) * sa + (y - cy) * ca;
      const i = y * W + x, ex = tw / 2 - Math.abs(lx) - (jag2[i] - 0.5) * mm(0.8), ey = th / 2 - Math.abs(ly);
      if (ex < 0 || ey < 0) continue;
      const edge = Math.exp(-Math.min(ex, ey) / mm(0.6));
      stain(i, 0.16 + 0.3 * edge, [0.88, 0.7, 0.38]);
      rough[i] = 0.3 + 0.2 * edge;
      hgt[i] += 0.05;
      if (cut[i] < 0.5) { alpha[i] = 1; }   // tape holds a torn corner together
    }
  }

  // ---- enamel signs: chips where the glass coat flaked off down to rusty iron, rust running down
  if (A.chips) {
    const ch = fbm(W, H, Math.max(5, W / mm(9)), 4, R), ch2 = field(W, H, Math.max(8, W / mm(1.5)), R);
    const runs = field(W, 1, Math.max(8, W / mm(3)), R);
    const holes = A.holes || [];
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const de = Math.min(x, W - 1 - x, y, H - 1 - y) / u;
      let nearHole = 0;
      for (const h of holes) nearHole = Math.max(nearHole, Math.exp(-Math.hypot(x - h[0] * W, y - h[1] * H) / mm(9)));
      const v = ch[i] * 0.75 + ch2[i] * 0.25 + Math.exp(-de / 4) * 0.35 + nearHole * 0.45;
      const thr = 1 - A.chips * 0.32;
      if (v > thr) {
        const k = smooth(thr, thr + 0.015, v);
        const iron = [0.2 + ch2[i] * 0.1, 0.13 + ch2[i] * 0.05, 0.09];
        for (let c = 0; c < 3; c++) col[i * 3 + c] = lerp(col[i * 3 + c], iron[c] * (1.2 + (ch[i] - 0.5)), k);
        rough[i] = lerp(rough[i], 0.85, k); hgt[i] -= 0.25 * k;
      }
      // rust bleeding down from the chips above (streaks follow gravity)
      const streak = clamp((ch[Math.max(0, i - W * Math.round(mm(4)))] - thr + 0.1) * 3) * runs[x] * 0.4 * A.chips;
      if (streak > 0.01) stain(i, streak, [0.62, 0.42, 0.26]);
    }
  }

  // ---- shapes: a cut-out's own outline (with a rounded bevel in the height), rounded or oval plates
  if (cutLuma) {
    const bev = new Float32Array(N);
    const r = Math.max(1, Math.round(u * (A.bevel ?? 0.8)));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s2 = 0, n = 0; for (let k = -r; k <= r; k += Math.max(1, r >> 1)) { const xx = Math.min(W - 1, Math.max(0, x + k)); s2 += cutLuma[y * W + xx]; n++; } bev[y * W + x] = s2 / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s2 = 0, n = 0; for (let k = -r; k <= r; k += Math.max(1, r >> 1)) { const yy = Math.min(H - 1, Math.max(0, y + k)); s2 += bev[yy * W + x]; n++; } const i = y * W + x; hgt[i] += (s2 / n) * (A.height ?? 0.6); alpha[i] = Math.min(alpha[i], clamp((cutLuma[i] - 0.25) * 2)); }
  }
  if (A.round || A.oval) {
    const rr = mm(A.round || 0);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      let d;   // mm inside the plate's outline
      if (A.oval) { const ex = (x + 0.5 - W / 2) / (W / 2), ey = (y + 0.5 - H / 2) / (H / 2); d = (1 - Math.hypot(ex, ey)) * Math.min(W, H) / 2 / u; }
      else { const qx = Math.max(0, rr - x, x - (W - 1 - rr)), qy = Math.max(0, rr - y, y - (H - 1 - rr)); d = qx > 0 && qy > 0 ? (rr - Math.hypot(qx, qy)) / u : Math.min(x, W - 1 - x, y, H - 1 - y) / u; }
      alpha[i] = Math.min(alpha[i], clamp(d * u + 0.5));
      if (A.rim) hgt[i] += A.rim * smooth(0, 2.5, d);   // the pressed rim of an enamel plate
    }
  }
  // ---- drips: water that ran down the wall over the sheet, brown streaks from the top
  for (let k = 0; k < (A.drips || 0); k++) {
    const cx = R() * W, wd = mm(4 + R() * 14), len = H * (0.2 + R() * 0.8), str = 0.25 + R() * 0.35;
    const wob = field(1, H, 9, R);
    for (let y = 0; y < Math.min(H, len); y++) {
      const fade = 1 - y / len, c0 = cx + (wob[y] - 0.5) * mm(10);
      for (let x = Math.max(0, Math.floor(c0 - wd)); x < Math.min(W, c0 + wd); x++) {
        const q = Math.abs(x - c0) / wd, i = y * W + x;
        const edge = Math.exp(-Math.pow((q - 0.9) / 0.12, 2)) * 0.8 + (q < 0.9 ? 0.25 : 0);
        stain(i, str * fade * edge * (0.6 + cloud[i] * 0.8), [0.68, 0.55, 0.38]);
      }
    }
  }

  // ---- encode: colour + alpha, normal + roughness
  const rgba = new Uint8ClampedArray(N * 4), nrm = new Uint8ClampedArray(N * 4);
  const lift = A.lift ?? 1;          // overall brightness of the finished sheet (in the dark)
  const gamma = (v) => clamp(v * lift);
  for (let i = 0; i < N; i++) {
    rgba[i * 4] = Math.round(gamma(col[i * 3]) * 255); rgba[i * 4 + 1] = Math.round(gamma(col[i * 3 + 1]) * 255); rgba[i * 4 + 2] = Math.round(gamma(col[i * 3 + 2]) * 255);
    rgba[i * 4 + 3] = Math.round(alpha[i] * 255);
  }
  // normals from the height field: a slope of 1 mm per mm is 45 degrees
  const strength = A.relief ?? 1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
    const dx = ((hgt[xr] - hgt[xl]) * u) / (xr - xl || 1) * strength, dy = ((hgt[yd] - hgt[yu]) * u) / ((yd - yu) / W || 1) * strength;
    // image y runs down the sheet, texture v runs up: so the up-slope is -dy
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nrm[i * 4] = Math.round((nx * 0.5 + 0.5) * 255); nrm[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255); nrm[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    nrm[i * 4 + 3] = Math.round(clamp(rough[i], 0.2, 1) * 255);
  }
  return { rgba, nrm, W, H };
}
