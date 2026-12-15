// The painted surfaces of the hall's architecture and decay, in the same "painter" form as
// library.js (each painter answers, for one pixel: color, height, roughness, metal, and here
// also alpha). Kept in a file of their own because several are not tiling textures but sheets
// of pictures: the decal sheet (puddles, moss, stains), the ivy sheet, and the "inlay" sheet with
// one-of-a-kind pieces (the mosaic medallion on the pool floor, the entrance carpet, glazed tile
// pictures for the walls).
//
// The look we aim for: a spa of about 1910 in Central Europe. Warm limestone, gold leaf worn
// down to its red ground, iridescent glazed tiles in deep green and gold ("eosin" glaze),
// terrazzo floors with inlaid borders, painted coffered ceilings.
import { fbm, fbm2, ridged, worley, hash, vnoise } from './noise.js';
import { lerp, smoothstep, saturate } from '../../util.js';

const W = [0, 0, 0];
const fract = (x) => x - Math.floor(x);
const mix3 = (o, r, g, b, t) => { o.r += (r - o.r) * t; o.g += (g - o.g) * t; o.b += (b - o.b) * t; };
const set3 = (o, c, k = 1) => { o.r = c[0] * k; o.g = c[1] * k; o.b = c[2] * k; };
const mixc = (o, c, t) => mix3(o, c[0], c[1], c[2], t);
// distance from point (px, py) to the segment a-b
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, t = saturate(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
// distance to a polyline (list of [x, y]); far from its bounding box we only need "far"
function lineDist(px, py, pts) {
  if (!pts.bb) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); pts.bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  const b = pts.bb;
  if (px < b[0] - 0.1 || px > b[2] + 0.1 || py < b[1] - 0.1 || py > b[3] + 0.1) return 9;
  let d = 9;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return d;
}
// a smooth curve through control points (Catmull-Rom), as a polyline, for stems and whiplashes
function spline(ctrl, n = 24) {
  const out = [];
  const P = (i) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  for (let s = 0; s < ctrl.length - 1; s++) for (let k = 0; k < n; k++) {
    const t = k / n, p0 = P(s - 1), p1 = P(s), p2 = P(s + 1), p3 = P(s + 2), t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

// ---------------------------------------------------------------- tiling surfaces

const DEEP = [0.12, 0.22, 0.38], TEAL2 = [0.12, 0.45, 0.46], PALE2 = [0.4, 0.66, 0.62], CREAM2 = [0.86, 0.8, 0.66];

// A painter for plain glazed tiles of one color (see tileGreen, tileOchre).
function glazedTiles(base, seed) {
  return { scale: 0.6, normal: 2.0, paint(u, v, o) {
    const x = u * 4, y = v * 4, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const id = hash(ix, iy, seed), id2 = hash(ix, iy, seed + 7);
    const glaze = fbm(u, v, 8, 4, seed + 11);
    const k = 0.84 + 0.22 * id + 0.12 * (glaze - 0.5);
    o.r = base[0] * k; o.g = base[1] * k; o.b = base[2] * k;
    const run = smoothstep(0.16, 0.02, edge);                 // glaze pooled darker at the rim
    o.r *= 1 - 0.3 * run; o.g *= 1 - 0.3 * run; o.b *= 1 - 0.25 * run;
    worley(u, v, 22, seed + 13, W);
    const craze = smoothstep(0.03, 0.006, W[1] - W[0]) * (id2 > 0.4 ? 0.6 : 0.2);
    o.r *= 1 - 0.25 * craze; o.g *= 1 - 0.25 * craze; o.b *= 1 - 0.25 * craze;
    const grime = smoothstep(0.55, 0.85, fbm(u, v, 3, 4, seed + 17)) * 0.35;
    o.r *= 1 - grime; o.g *= 1 - grime; o.b *= 1 - grime;
    const grout = 1 - smoothstep(0.015, 0.035, edge);
    mix3(o, 0.38, 0.35, 0.3, grout);
    const tilt = 0.14 * (id - 0.5) * (fx - 0.5) + 0.14 * (id2 - 0.5) * (fy - 0.5);
    o.h = lerp(0.45 + 0.25 * smoothstep(0.02, 0.12, edge) + tilt, 0.12, grout);
    o.rough = lerp(0.1 + 0.2 * grime + 0.15 * craze, 0.92, grout);
    o.metal = 0;
  } };
}

export const ORNATE = {
  // Limestone for mouldings, cornices, pilasters and coffer beams: fine grain, faint bedding
  // lines, shell flecks, soot gathered in blotches.
  stone: { scale: 2.0, normal: 1.0, paint(u, v, o) {
    const cloud = fbm(u, v, 5, 5, 201);
    const grain = vnoise(u * 256, v * 256, 256, 256, 207);
    const bed = fbm2(u, v, 2, 14, 3, 211);
    const k = 0.92 + 0.12 * (cloud - 0.5) + 0.06 * (grain - 0.5) + 0.05 * (bed - 0.5);
    o.r = 0.8 * k; o.g = 0.72 * k; o.b = 0.6 * k;
    worley(u, v, 22, 215, W);
    const fleck = smoothstep(0.09, 0.03, W[0]) * (W[2] > 0.72 ? 1 : 0);
    mix3(o, 0.92, 0.88, 0.8, fleck * 0.45);
    const grime = smoothstep(0.52, 0.86, fbm(u, v, 3, 4, 219));
    o.r *= 1 - 0.2 * grime; o.g *= 1 - 0.22 * grime; o.b *= 1 - 0.25 * grime;
    const pore = smoothstep(0.7, 0.82, vnoise(u * 160, v * 160, 160, 160, 223));
    o.r *= 1 - 0.18 * pore; o.g *= 1 - 0.18 * pore; o.b *= 1 - 0.18 * pore;
    o.h = 0.5 + 0.14 * (grain - 0.5) + 0.1 * (cloud - 0.5) - 0.25 * pore;
    o.rough = 0.74 + 0.14 * grime + 0.08 * grain;
    o.metal = 0;
  } },

  // Gold leaf on the high points of the ornament, rubbed through in places to the red clay
  // ground ("bole") that gilders lay under the leaf, and dulled by a century of steam.
  gilt: { scale: 0.7, normal: 0.8, paint(u, v, o) {
    const n = fbm(u, v, 6, 5, 301);
    const wear = smoothstep(0.68, 0.72, n);
    const tarn = fbm(u, v, 3, 4, 305);
    const scratch = fbm2(u, v, 4, 80, 2, 309);
    o.r = 0.96; o.g = 0.76; o.b = 0.4;
    mix3(o, 0.6, 0.44, 0.2, smoothstep(0.45, 0.8, tarn) * 0.6);
    mix3(o, 0.46, 0.22, 0.13, wear);
    o.h = 0.5 + 0.06 * (scratch - 0.5) - 0.1 * wear;
    o.rough = lerp(0.24 + 0.22 * tarn + 0.1 * scratch, 0.75, wear);
    o.metal = 1 - wear;
  } },

  // Glazed relief tiles, 15 cm, in the iridescent "eosin" manner of the period: a deep green
  // glaze that pools dark in the hollows, raised petals in amber lustre, a gold ring and corner
  // arcs that join into circles across four tiles.
  eosin: { scale: 0.6, normal: 2.4, paint(u, v, o) {
    const x0 = u * 4, y0 = v * 4, ix = Math.floor(x0), iy = Math.floor(y0);
    const fx = x0 - ix, fy = y0 - iy, x = fx * 2 - 1, y = fy * 2 - 1;
    const id = hash(ix, iy, 401);
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    const pr = 0.6 * (0.36 + 0.64 * Math.pow(Math.abs(Math.cos(2 * a)), 0.8));
    const petal = smoothstep(pr + 0.05, pr - 0.03, r) * smoothstep(0.12, 0.2, r);
    const midrib = petal * smoothstep(0.06, 0.0, Math.abs(Math.sin(2 * a)) * r);
    const ring = 1 - smoothstep(0.035, 0.075, Math.abs(r - 0.76));
    const boss = smoothstep(0.17, 0.12, r);
    const cx = x - Math.sign(x || 1), cy = y - Math.sign(y || 1), rc = Math.hypot(cx, cy);
    const arc = 1 - smoothstep(0.03, 0.065, Math.abs(rc - 0.36));
    const dot = smoothstep(0.13, 0.09, rc);
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const grout = 1 - smoothstep(0.012, 0.03, edge);
    const bevel = smoothstep(0.012, 0.09, edge);
    const raised = Math.max(petal, ring, boss, arc, dot);
    const glazeN = fbm(u, v, 8, 4, 405);
    // the glaze: deep green, a little bluer on every other tile, darker where it pooled
    const alt = id > 0.55 ? 1 : 0;
    o.r = (alt ? 0.1 : 0.12) * (0.8 + 0.4 * glazeN); o.g = (alt ? 0.33 : 0.38) * (0.8 + 0.4 * glazeN); o.b = (alt ? 0.32 : 0.27) * (0.8 + 0.4 * glazeN);
    const pool = smoothstep(0.0, 0.25, raised) * (1 - raised);   // glaze collects at the foot of the relief
    o.r *= 1 - 0.5 * pool; o.g *= 1 - 0.5 * pool; o.b *= 1 - 0.45 * pool;
    // lustre: amber petals shifting to green-gold toward their tips, gold on ring, arcs, boss
    const tip = smoothstep(0.2, 0.6, r);
    mix3(o, lerp(0.8, 0.55, tip), lerp(0.5, 0.56, tip), lerp(0.14, 0.18, tip), petal * 0.92);
    mix3(o, 0.62, 0.34, 0.12, midrib * 0.6);
    mix3(o, 0.88, 0.68, 0.3, Math.max(ring, boss, arc, dot));
    worley(u, v, 26, 409, W);
    const craze = smoothstep(0.03, 0.006, W[1] - W[0]) * 0.5;
    o.r *= 1 - 0.3 * craze; o.g *= 1 - 0.3 * craze; o.b *= 1 - 0.3 * craze;
    const grime = smoothstep(0.55, 0.85, fbm(u, v, 3, 4, 413)) * 0.4;
    o.r *= 1 - grime; o.g *= 1 - grime; o.b *= 1 - grime;
    mix3(o, 0.42, 0.4, 0.35, grout);
    o.h = lerp(0.3 + 0.2 * bevel + 0.3 * raised + 0.06 * midrib, 0.1, grout);
    o.rough = lerp(lerp(0.12, 0.24, raised) + 0.25 * grime + craze * 0.2, 0.9, grout);
    o.metal = lerp(0.55 * Math.max(ring, boss, arc, dot) + 0.35 * petal, 0, grout);
  } },

  // Terrazzo: chips of marble set in a pale cement and ground smooth. Painted neutral, because
  // the floor is laid in fields and bands of different colors: each piece is tinted (see the
  // builder's `tint`), the way real terrazzo is mixed with a different pigment per field.
  // Ground and polished: away from the worn paths it still gives back a soft mirror image of the
  // windows and columns. Kept below 0.86 even in the palest chip, so that times the field's tint
  // the floor stays under 0.7 in reflectance (no real stone floor is whiter than that).
  terrazzo: { scale: 1.6, normal: 0.35, paint(u, v, o) {
    const m = fbm(u, v, 8, 3, 501);
    o.r = 0.8 + 0.04 * (m - 0.5); o.g = 0.78 + 0.04 * (m - 0.5); o.b = 0.74 + 0.04 * (m - 0.5);
    let h = 0.45, chip = 0;
    // Chips of 1-2 cm and of 5-8 mm, close in tone to the cement: from a few steps away the
    // floor reads as one color (the field's pigment), up close as stone. (Chips of strongly
    // different darkness would make every field look like gravel; a polished floor has no relief
    // either, so the chips barely show in the bumps.)
    const pal = (t, k) => {
      const c = t < 0.34 ? [0.85, 0.83, 0.79] : t < 0.5 ? [0.72, 0.69, 0.64] : t < 0.55 ? [0.58, 0.58, 0.53] : t < 0.66 ? [0.84, 0.75, 0.6] : t < 0.72 ? [0.8, 0.66, 0.58] : null;
      if (!c) return false;
      set3(o, c, k); return true;
    };
    worley(u, v, 90, 503, W);
    if (smoothstep(0.14, 0.2, W[1] - W[0]) > 0.5 && pal(W[2], 0.95 + 0.06 * hash(Math.floor(W[2] * 1e4), 1, 507))) { chip = 1; h = 0.5; }
    else {
      worley(u, v, 220, 509, W);
      if (smoothstep(0.2, 0.3, W[1] - W[0]) > 0.5 && pal(W[2], 0.97)) { chip = 1; h = 0.48; }
    }
    const wear = smoothstep(0.45, 0.85, fbm(u, v, 3, 4, 513));
    const dirt = fbm(u, v, 20, 3, 517);
    o.r *= 0.98 - 0.07 * wear * dirt; o.g *= 0.98 - 0.07 * wear * dirt; o.b *= 0.97 - 0.09 * wear * dirt;
    o.h = h + 0.02 * (dirt - 0.5);
    // The polish: a satin sheen, not a mirror. It was ground and waxed, but a century of feet,
    // grit and dust took the gloss down, more where the floor was worn. (Only a film of water
    // makes it a mirror again: see the wet band round the pool, materials.js withMacro.)
    o.rough = 0.26 + 0.22 * wear + 0.08 * dirt + (chip ? -0.02 : 0.02);
    o.metal = 0;
  } },

  // Limewash on the roof glass, painted on long ago to keep the summer sun off the bathers, seen
  // from inside against the sky. A milky film brushed on in broad strokes (thick where the brush
  // was loaded, thin at the ends of strokes), greyed by soot and by rain that seeped in and ran
  // down the slope, flaked off in places to the clear glass. o.ao says how much daylight gets
  // through (see paintedGlass in materials.js): thin wash glows, thick wash is a duller grey, and
  // through a flake the sky shines straight in. u runs down the slope of the vault, v along it.
  limewash: { scale: 1.5, normal: 0.5, paint(u, v, o) {
    const stroke = fbm2(u, v, 12, 2, 4, 1301);                 // brush strokes along the hall
    const load = fbm(u, v, 3, 4, 1303);
    let t = saturate(0.5 + 0.8 * (stroke - 0.5) + 0.6 * (load - 0.5));
    t = 0.3 + 0.7 * t;                                         // how thick the wash is, 0.3 .. 1
    const flakeN = fbm(u, v, 6, 4, 1307);
    const flake = smoothstep(0.67, 0.7, flakeN);
    const rim = smoothstep(0.62, 0.67, flakeN) * (1 - flake);   // a little thicker at a flake's edge
    t = Math.min(1, lerp(t, 0.0, flake) + 0.2 * rim);
    // rain runs: grey streaks down the slope, only where the putty let water in
    const run = fbm2(u, v, 2, 16, 3, 1309) * smoothstep(0.45, 0.8, fbm(u, v, 2, 3, 1311));
    const soot = smoothstep(0.5, 0.85, fbm(u, v, 4, 3, 1313));
    const k = 0.9 + 0.1 * load;
    set3(o, [0.86 * k, 0.84 * k, 0.78 * k]);
    mix3(o, 0.52, 0.49, 0.43, saturate(run * 0.9 + soot * 0.35));
    mix3(o, 0.22, 0.24, 0.24, flake);                          // bare glass reflects little
    o.ao = saturate((1 - 0.78 * t) * (1 - 0.45 * run - 0.25 * soot) + 0.04);
    o.h = 0.5 + 0.06 * t - 0.03 * flake;
    o.rough = lerp(0.88, 0.12, flake);
    o.metal = 0;
  } },

  // Plain glazed field tiles, 15 cm, for wall dados and the frames of tile pictures. Hand-made:
  // every tile a little different in shade, leaning a little its own way, the glaze thicker and
  // darker toward the edges where it ran, crazed, grimy in the grout.
  tileGreen: glazedTiles([0.14, 0.34, 0.26], 1101),
  tileOchre: glazedTiles([0.78, 0.56, 0.26], 1131),

  // The mosaic band laid round the pool: a running wave in teal and cream between rows of deep
  // blue, a gold stone at every crest. One wave per texture repeat along u; v runs across the band.
  // Read at the center of each small stone, so it looks laid stone by stone.
  waveBand: { scale: 1, normal: 1.6, paint(u, v, o) {
    const NU = 18, NV = 16, gx = u * NU, gy = v * NV, ix = Math.floor(gx), iy = Math.floor(gy);
    const jx = (hash(ix, iy, 1201) - 0.5) * 0.22, jy = (hash(ix, iy, 1203) - 0.5) * 0.22;
    const x = (ix + 0.5 + jx) / NU, y = (iy + 0.5 + jy) / NV;
    let c = CREAM2, gold = 0;
    if (y < 0.1 || y > 0.9) c = DEEP;
    else if (y < 0.17 || y > 0.83) { c = CREAM2; if ((ix % 3) === 1 && (y < 0.17)) { c = GOLD; gold = 1; } }
    else {
      // the wave: a crest that rolls over into a curl
      const yy = (y - 0.17) / 0.66;
      const crest = 0.42 + 0.26 * Math.sin((x - 0.1) * Math.PI * 2);
      const cx = x - 0.62, cy = yy - 0.62, rr = Math.hypot(cx, cy * 1.1);
      const curl = rr < 0.2 && rr > 0.09 && Math.atan2(cy, cx) > -2.2;
      c = yy < crest || curl ? TEAL2 : CREAM2;
      if (yy < crest - 0.18) c = PALE2;
      if (rr < 0.05) { c = GOLD; gold = 1; }
    }
    const k = 0.85 + 0.28 * hash(ix, iy, 1207);
    set3(o, c, k);
    const fx = gx - ix, fy = gy - iy, e = Math.min(fx, 1 - fx, fy, 1 - fy) + 0.05 * (hash(ix, iy, 1209) - 0.5);
    const grout = 1 - smoothstep(0.06, 0.15, e);
    const dirt = smoothstep(0.5, 0.85, fbm(u, v, 3, 4, 1211));
    o.r *= 1 - 0.22 * dirt; o.g *= 1 - 0.2 * dirt; o.b *= 1 - 0.22 * dirt;
    mix3(o, 0.42, 0.4, 0.35, grout);
    o.h = lerp(0.5 + 0.2 * hash(ix, iy, 1213), 0.2, grout);
    o.rough = lerp(gold ? 0.22 : 0.3, 0.9, grout) + 0.15 * dirt;
    o.metal = gold ? 0.85 * (1 - grout) : 0;
  } },

};

// ---------------------------------------------------------------- sheets of pictures
// These have an alpha channel (o.a): where it is 0 the picture is see-through.

// The painted coffer panels of the ceilings: a sheet of four designs (2 x 2), one per coffer, so
// a ceiling is not the same picture repeated a hundred times. The palette is the muted one of a
// painted ceiling a century old: dull ochre, faded teal and olive, gilding gone brown.
//   bottom left:  a wreath of eight leaves round the ring where the boss hangs (the middle coffers)
//   bottom right: a quatrefoil, four interlaced circles in teal line
//   top left:     plain field, a fine gilt line and small fans in the corners
//   top right:    "lost": the paint has fallen with the damp, bare grey plaster and lath show,
//                 only scraps of the border survive
// Each design gets its own water stains and flaking (the zone also turns and mirrors them).
export const COFFER_SHEET = { w: 1, h: 1, scale: 1, normal: 1.6, paint(u, v, o) {
  const cu = Math.min(1, Math.floor(u * 2)), cv = Math.min(1, Math.floor(v * 2)), cell = cv * 2 + cu;
  const lu = u * 2 - cu, lv = v * 2 - cv;
  const x = lu * 2 - 1, y = lv * 2 - 1, ax = Math.abs(x), ay = Math.abs(y), edge = Math.max(ax, ay);
  const r = Math.hypot(x, y), a = Math.atan2(y, x);
  const sd = 601 + cell * 37;
  const n = fbm(lu, lv, 4, 4, sd);
  set3(o, [0.62, 0.53, 0.39], 0.92 + 0.14 * (n - 0.5));
  let gold = 0, h = 0.5, line = 0;
  // every design keeps the border: a faded teal band with gilt dots, a fine line inside it
  const band = smoothstep(0.8, 0.81, edge) * smoothstep(0.975, 0.965, edge);
  mix3(o, 0.3, 0.36, 0.32, band * 0.85);
  const along = (ax > ay ? y : x) * 7;
  const gdot = band * smoothstep(0.3, 0.22, Math.hypot(fract(along) - 0.5, (edge - 0.89) * 9));
  const lineIn = 1 - smoothstep(0.006, 0.014, Math.abs(edge - 0.78));
  const ringBoss = 1 - smoothstep(0.008, 0.016, Math.abs(r - 0.17));
  if (cell === 0) {
    const seg = Math.PI / 4, la = ((a % seg) + seg) % seg - seg / 2, lr = (r - 0.36) / 0.17;
    const lw = 0.32 * Math.sqrt(Math.max(0, 1 - lr * lr));
    const leafM = smoothstep(lw, lw - 0.04, Math.abs(la)) * (Math.abs(lr) < 1 ? 1 : 0);
    const odd = Math.floor((a + Math.PI) / seg) % 2;
    mix3(o, 0.42, 0.45, 0.37, smoothstep(0.58, 0.57, r) * 0.45);
    mix3(o, odd ? 0.6 : 0.42, odd ? 0.5 : 0.45, odd ? 0.32 : 0.31, leafM * 0.9);
    gold = Math.max(gdot, lineIn, 1 - smoothstep(0.012, 0.024, Math.abs(r - 0.585)), ringBoss);
    h += 0.04 * leafM;
  } else if (cell === 1) {
    // four circles through the middle, their centres on the diagonals, drawn as a teal line
    let lq = 0;
    for (const [px, py] of [[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) lq = Math.max(lq, 1 - smoothstep(0.012, 0.026, Math.abs(Math.hypot(x - px, y - py) - 0.42)));
    const inner = smoothstep(0.43, 0.41, Math.min(Math.hypot(x - 0.3, y - 0.3), Math.hypot(x + 0.3, y - 0.3), Math.hypot(x - 0.3, y + 0.3), Math.hypot(x + 0.3, y + 0.3)));
    mix3(o, 0.66, 0.58, 0.44, inner * 0.35);
    mix3(o, 0.25, 0.33, 0.3, lq);
    line = lq;
    gold = Math.max(gdot * 0.8, lineIn * 0.7, ringBoss);
  } else if (cell === 2) {
    const cr = Math.hypot(ax - 0.8, ay - 0.8), cx = ax - 0.78, cy = ay - 0.78;
    const fan = (ax > 0.56 && ay > 0.56) ? (1 - smoothstep(0.008, 0.02, Math.abs(cr - 0.2))) + (cr < 0.2 ? smoothstep(0.08, 0.02, Math.abs(Math.sin(Math.atan2(cy, cx) * 5)) * cr * 2) * 0.8 : 0) : 0;
    mix3(o, 0.55, 0.44, 0.3, saturate(fan) * 0.7);
    gold = Math.max(gdot, lineIn, ringBoss * 0.8);
  } else {
    // lost: bare plaster, the laths showing where it fell too, scraps of the border left
    const keep = smoothstep(0.6, 0.66, fbm(lu, lv, 3, 4, sd + 5));
    const bare = [0.6, 0.58, 0.53], lath = fract(lv * 14 + 0.3 * fbm(lu, lv, 2, 3, sd + 9));
    const deep = smoothstep(0.55, 0.62, fbm(lu, lv, 5, 4, sd + 11)) * (1 - keep);
    const board = smoothstep(0.08, 0.16, Math.min(lath, 1 - lath));
    set3(o, bare, 0.9 + 0.2 * (n - 0.5));
    mix3(o, 0.38 * board + 0.12, 0.3 * board + 0.1, 0.2 * board + 0.08, deep);
    mix3(o, 0.62, 0.53, 0.39, keep * band);
    gold = gdot * keep;
    h = 0.5 - 0.15 * deep;
  }
  mix3(o, 0.74, 0.58, 0.3, gold);
  h += 0.06 * gold + 0.02 * line;
  // decay: rings of water stain, flakes of paint gone to bare grey plaster
  const st = fbm(lu, lv, 2, 4, sd + 6);
  const tide = 1 - smoothstep(0.0, 0.025, Math.abs(st - 0.62));
  const wet = smoothstep(0.58, 0.66, st);
  o.r *= 1 - 0.22 * wet; o.g *= 1 - 0.24 * wet; o.b *= 1 - 0.26 * wet;
  mix3(o, 0.42, 0.33, 0.22, tide * 0.45);
  const flake = cell === 3 ? 0 : smoothstep(0.72, 0.74, fbm(lu, lv, 9, 4, sd + 10));
  mix3(o, 0.64, 0.62, 0.57, flake);
  o.h = h - 0.1 * flake;
  o.rough = lerp(0.72, 0.4, gold) + 0.1 * flake;
  o.metal = gold * (1 - flake) * 0.75;
  o.a = 1;
} };

// The decal sheet: 4 pictures across, 2 down. Row 0 (bottom): puddle, worn path, moss, litter.
// Row 1: stain run below a window, rising damp, soot, fallen plaster with the bricks showing.
export const DECALS = { w: 2, h: 1, scale: 1, normal: 1.6, paint(u, v, o) {
  const cu = Math.min(3, Math.floor(u * 4)), cv = Math.min(1, Math.floor(v * 2));
  const lu = u * 4 - cu, lv = v * 2 - cv, x = lu * 2 - 1, y = lv * 2 - 1;
  const fade = smoothstep(1.0, 0.86, Math.max(Math.abs(x), Math.abs(y)));   // nothing reaches the cell's edge
  const n = fbm(lu, lv, 3, 5, 701 + cu * 17 + cv * 53);
  o.metal = 0; o.h = 0.5; o.rough = 0.8;
  const cell = cv * 4 + cu;
  if (cell === 0) {
    // puddle: dark wet stone, nearly a mirror, a pale tide line of dried lime round it
    const s = Math.hypot(x, y * 1.15) + 0.6 * (n - 0.5);
    const wet = smoothstep(0.82, 0.62, s);
    const rim = (1 - smoothstep(0.0, 0.07, Math.abs(s - 0.86))) * 0.55;
    set3(o, [0.12, 0.11, 0.095]);
    mix3(o, 0.62, 0.58, 0.5, rim * (1 - wet));
    o.a = Math.max(wet * 0.8, rim * 0.5) * fade;
    o.rough = lerp(0.6, 0.03, wet);
  } else if (cell === 1) {
    // a path worn by feet: a little lighter and polished smooth
    const s = Math.hypot(x * 0.75, y * 1.35) + 0.4 * (n - 0.5);
    set3(o, [0.85, 0.8, 0.72]);
    o.a = smoothstep(1.0, 0.2, s) * 0.42 * fade;
    o.rough = 0.12;
  } else if (cell === 2) {
    // moss: cushions of green, browner at the edges, on damp stone
    const s = Math.hypot(x, y) + 0.7 * (n - 0.5);
    const hi = fbm(lu, lv, 24, 3, 731);
    const body = smoothstep(0.85, 0.45, s);
    set3(o, [0.15 + 0.12 * hi, 0.24 + 0.14 * hi, 0.07 + 0.03 * hi]);
    mix3(o, 0.32, 0.27, 0.12, smoothstep(0.35, 0.8, s));
    o.a = saturate(body * (0.6 + 0.6 * hi)) * fade;
    o.h = 0.5 + 0.3 * body * hi;
    o.rough = 0.95;
  } else if (cell === 3) {
    // litter: dust, grit, and a few dead leaves blown in through the broken panes
    const s = Math.hypot(x, y) + 0.6 * (n - 0.5);
    set3(o, [0.46, 0.39, 0.29]);
    let a = smoothstep(0.95, 0.3, s) * (0.25 + 0.35 * fbm(lu, lv, 16, 3, 741));
    for (let i = 0; i < 7; i++) {
      const px = (hash(i, 1, 743) - 0.5) * 1.3, py = (hash(i, 2, 743) - 0.5) * 1.3, rot = hash(i, 3, 743) * 6.28, sz = 0.1 + 0.08 * hash(i, 4, 743);
      const qx = (x - px) * Math.cos(rot) + (y - py) * Math.sin(rot), qy = -(x - px) * Math.sin(rot) + (y - py) * Math.cos(rot);
      const e = Math.hypot(qx / sz, qy / (sz * 0.45));
      if (e < 1) { const k = 0.7 + 0.5 * hash(i, 5, 743); set3(o, [0.44 * k, 0.28 * k, 0.12 * k]); a = 1; o.h = 0.56 - 0.05 * Math.abs(qy / sz); o.rough = 0.7; }
    }
    o.a = a * fade;
  } else if (cell === 4) {
    // a stain run: water from a leaking sill carried rust and soot down the wall
    const runs = fbm2(lu, lv, 9, 1, 3, 751);
    const top = Math.pow(saturate(lv), 0.7);
    const side = Math.pow(saturate(1 - Math.abs(x)), 0.6);
    const body = smoothstep(0.38, 0.62, runs + 0.25 * top - 0.12 + 0.15 * (n - 0.5));
    set3(o, [0.3, 0.23, 0.13]);
    mix3(o, 0.1, 0.12, 0.08, smoothstep(0.4, 0.7, n));
    o.a = saturate(body * (0.25 + 0.6 * top) * side) * smoothstep(0.0, 0.12, lv) * smoothstep(1.0, 0.94, lv);
    o.rough = 0.85;
  } else if (cell === 5) {
    // rising damp: a dark band from the floor up, edged with a white bloom of salts
    const line = 0.15 + 0.35 * fbm(lu, 0.5, 4, 4, 761);
    const below = smoothstep(line + 0.04, line - 0.06, y * 0.5 + 0.5 - 0.2);
    // (the salts make a soft powdery haze along the tide line, not a crisp white line)
    const salt = (1 - smoothstep(0.0, 0.11, Math.abs(y * 0.5 + 0.5 - 0.2 - line))) * fbm(lu, lv, 14, 3, 763);
    set3(o, [0.22, 0.2, 0.16]);
    mix3(o, 0.74, 0.72, 0.66, saturate(salt * 1.1));
    o.a = saturate(below * 0.5 + salt * 0.4) * smoothstep(1.0, 0.75, Math.abs(x));
    o.rough = 0.9;
  } else if (cell === 6) {
    // soot and grime: a soft dark cloud
    const s = Math.hypot(x, y * 0.8) + 0.8 * (n - 0.5);
    set3(o, [0.13, 0.115, 0.1]);
    o.a = smoothstep(0.95, 0.1, s) * 0.55 * fade;
    o.rough = 0.9;
  } else {
    // fallen plaster: the finish coat has come away in a ragged patch, showing the coarse grey
    // render under it; only in the middle, where that fell too, do the bricks show
    const s = Math.hypot(x, y * 1.2) + 0.55 * (n - 0.5);
    const hole = smoothstep(0.66, 0.6, s);
    const deep = smoothstep(0.4, 0.34, s + 0.3 * (fbm(lu, lv, 6, 3, 773) - 0.5));
    const rimL = (1 - smoothstep(0.0, 0.05, Math.abs(s - 0.66)));
    const bx = lu * 6 + (Math.floor(lv * 12) % 2) * 0.5, by = lv * 12;
    const mort = 1 - smoothstep(0.04, 0.09, Math.min(fract(bx), 1 - fract(bx), (fract(by)) * 0.5, (1 - fract(by)) * 0.5));
    const bk = 0.8 + 0.4 * hash(Math.floor(bx), Math.floor(by), 771);
    const grit = fbm(lu, lv, 40, 3, 775);
    set3(o, [0.62 + 0.1 * grit, 0.58 + 0.1 * grit, 0.52 + 0.08 * grit]);           // the render coat
    mix3(o, 0.56 * bk, 0.36 * bk, 0.27 * bk, deep * (1 - mort));                     // bricks
    mix3(o, 0.6, 0.57, 0.52, deep * mort);
    mix3(o, 0.88, 0.83, 0.74, rimL * (1 - hole));
    o.a = saturate(hole + rimL * 0.8);
    o.h = lerp(0.62, 0.42 - 0.12 * deep - 0.05 * mort * deep, hole);
    o.rough = 0.92;
  }
} };

// The ivy sheet: 2 x 2 sprigs, each a wandering stem with lobed leaves (one of them autumn
// brown). Laid on thin cards that hang from broken panes and creep up damp corners.
const IVY = [0, 1, 2, 3].map((c) => {
  const R = (k) => hash(c, k, 801);
  const stem = spline([[0.5 + (R(1) - 0.5) * 0.2, 1.0], [0.5 + (R(2) - 0.5) * 0.4, 0.72], [0.5 + (R(3) - 0.5) * 0.45, 0.45], [0.5 + (R(4) - 0.5) * 0.4, 0.2], [0.5 + (R(5) - 0.5) * 0.3, 0.02]], 10);
  const leaves = [];
  for (let i = 0; i < 11; i++) {
    const t = 0.04 + 0.92 * (i / 10), p = stem[Math.min(stem.length - 1, Math.round(t * (stem.length - 1)))];
    const side = i % 2 ? 1 : -1;
    leaves.push({ x: p[0] + side * (0.06 + 0.04 * R(10 + i)), y: p[1] - 0.02, s: 0.085 + 0.05 * R(30 + i), rot: side * (0.6 + 0.5 * R(50 + i)) + Math.PI, k: 0.8 + 0.35 * R(70 + i), brown: c === 3 ? R(90 + i) < 0.6 : R(90 + i) < 0.08 });
  }
  return { stem, leaves };
});
export const IVY_SHEET = { w: 1, h: 1, scale: 1, normal: 1.4, paint(u, v, o) {
  const cu = Math.min(1, Math.floor(u * 2)), cv = Math.min(1, Math.floor(v * 2)), lu = u * 2 - cu, lv = v * 2 - cv;
  const S = IVY[cv * 2 + cu];
  o.a = 0; o.metal = 0; o.rough = 0.5; o.h = 0.5; set3(o, [0.1, 0.16, 0.06]);
  const ds = lineDist(lu, lv, S.stem);
  if (ds < 0.008) { o.a = 1; set3(o, [0.2, 0.15, 0.09]); o.rough = 0.8; o.h = 0.6; }
  for (const L of S.leaves) {
    const dx = lu - L.x, dy = lv - L.y;
    if (Math.abs(dx) > L.s * 1.3 || Math.abs(dy) > L.s * 1.3) continue;
    const c = Math.cos(L.rot), s = Math.sin(L.rot), qx = dx * c + dy * s, qy = -dx * s + dy * c;
    const r = Math.hypot(qx, qy) / L.s, a = Math.atan2(qx, qy);
    // five lobes: the classic ivy leaf, the middle lobe longest
    const lobe = 0.62 + 0.38 * Math.pow(Math.abs(Math.cos(a * 2.5)), 1.6) * (Math.abs(a) < 0.7 ? 1.15 : 1);
    if (r < lobe) {
      const vein = smoothstep(0.06, 0.0, Math.abs(Math.sin(a * 2.5)) * r) * 0.7;
      const k = L.k * (0.85 + 0.3 * r);
      if (L.brown) set3(o, [0.36 * k, 0.22 * k, 0.08 * k]); else set3(o, [0.09 * k, 0.21 * k, 0.06 * k]);
      mix3(o, L.brown ? 0.5 : 0.3, L.brown ? 0.36 : 0.42, L.brown ? 0.16 : 0.18, vein);
      o.a = 1; o.h = 0.55 + 0.1 * (1 - r) - 0.05 * vein; o.rough = L.brown ? 0.75 : 0.4;
    }
  }
} };

// ---------------------------------------------------------------- the inlay sheet
// Four one-of-a-kind pictures, each a quarter of the sheet:
//   top left:     the mosaic medallion on the pool floor (a disk)
//   top right:    the mosaic carpet inside the entrance
//   bottom left:  a glazed tile picture of a water lily (for wall panels)
//   bottom right: a glazed tile picture of irises (for wall panels)
// Mosaic is read at the center of each small stone (tessera), so it looks built of stones.
const BLUE = [0.05, 0.13, 0.3], TEAL = [0.08, 0.4, 0.42], PALE = [0.42, 0.68, 0.64], CREAM = [0.9, 0.85, 0.72], GOLD = [0.86, 0.64, 0.24], RUST = [0.66, 0.3, 0.16], LEAF = [0.2, 0.42, 0.18], OCHRE = [0.82, 0.6, 0.26];

function medallion(x, y) {
  // x, y in -1..1; returns [color, gold?]
  const r = Math.hypot(x, y), a = Math.atan2(y, x);
  if (r > 0.985) return [TEAL, 0];
  if (r > 0.93) { const d = Math.hypot(fract(a / (Math.PI * 2) * 64) - 0.5, (r - 0.957) * 30); return d < 0.32 ? [GOLD, 1] : [BLUE, 0]; }
  if (r > 0.9) return [CREAM, 0];
  if (r > 0.68) {
    // water lilies on a teal pond, eight of them, with whiplash stems between
    const seg = Math.PI / 4, k = Math.floor((a + Math.PI) / seg), la = ((a + Math.PI) % seg) - seg / 2;
    const px = (r - 0.79) / 0.09, py = la * r / 0.09;
    if (Math.hypot(px, py) < 0.95 && !(Math.abs(Math.atan2(py, px)) < 0.35)) return [k % 2 ? LEAF : [0.3, 0.52, 0.22], 0];
    const pp = Math.hypot(px + 0.1, py);
    if (pp < 0.42) return [Math.abs(Math.sin(Math.atan2(py, px + 0.1) * 4)) > 0.5 ? [0.92, 0.6, 0.56] : CREAM, 0];
    const wl = Math.abs(Math.sin(la * 9 + (r - 0.79) * 40)) < 0.18 && Math.abs(la) > 0.28;
    return [wl ? PALE : TEAL, 0];
  }
  if (r > 0.64) return [GOLD, 1];
  if (r > 0.52) {
    // a running wave scroll
    const t = a / (Math.PI * 2) * 24, f = fract(t), yy = (r - 0.52) / 0.12;
    const crest = 0.5 + 0.38 * Math.sin(f * Math.PI * 2);
    return [yy < crest ? TEAL : CREAM, 0];
  }
  if (r > 0.5) return [BLUE, 0];
  if (r > 0.17) {
    // a lotus of sixteen petals, cream and pale teal, outlined in blue
    const seg = Math.PI / 8, la = ((a + Math.PI) % seg) - seg / 2, k = Math.floor((a + Math.PI) / seg);
    const t = (r - 0.17) / 0.33, w = 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * (1 - 0.3 * t);
    const inP = Math.abs(la) / (seg / 2) < w * 1.9;
    if (!inP) return [BLUE, 0];
    if (Math.abs(la) / (seg / 2) > w * 1.9 - 0.18) return [BLUE, 0];
    return [k % 2 ? CREAM : PALE, 0];
  }
  if (r > 0.15) return [BLUE, 0];
  // the sun at the center, with short rays
  const ray = Math.abs(Math.sin(a * 8)) > 0.6 && r > 0.1;
  return [ray ? OCHRE : GOLD, 1];
}

function carpet(x, y) {
  const ax = Math.abs(x), ay = Math.abs(y), e = Math.max(ax, ay), r = Math.hypot(x, y), a = Math.atan2(y, x);
  if (e > 0.97) return [[0.22, 0.2, 0.17], 0];
  if (e > 0.85) {
    // a key (meander) border in gold on deep green
    const t = (ax > ay ? y : x) * 14, f = fract(t), g = (e - 0.85) / 0.12;
    const key = (g < 0.2 || g > 0.8) || (f < 0.18 && g < 0.8) || (f > 0.5 && f < 0.68 && g > 0.2) || (g > 0.42 && g < 0.58 && f > 0.18 && f < 0.68);
    return [key ? GOLD : [0.1, 0.24, 0.2], key ? 1 : 0];
  }
  if (e > 0.82) return [RUST, 0];
  if (r < 0.62) {
    // an eight-pointed star rosette: rays of spring water, in gold, rust and teal
    const k8 = Math.abs(Math.cos(a * 4)), star = 0.62 * (0.55 + 0.45 * Math.pow(k8, 3));
    if (r > star) return [CREAM, 0];
    if (r < 0.12) return [GOLD, 1];
    if (r < 0.16) return [BLUE, 0];
    if (r > star - 0.04) return [BLUE, 0];
    const band = Math.floor(r / 0.1) % 3;
    return [band === 0 ? TEAL : band === 1 ? RUST : OCHRE, 0];
  }
  // corner fans and a scatter of small crosses on the cream field
  const cr = Math.hypot(ax - 0.82, ay - 0.82);
  if (cr < 0.3) { const rr = Math.floor(cr / 0.075); return [rr % 2 ? TEAL : OCHRE, 0]; }
  const gx = fract(x * 5 + 0.5) - 0.5, gy = fract(y * 5 + 0.5) - 0.5;
  if ((Math.abs(gx) < 0.03 && Math.abs(gy) < 0.12) || (Math.abs(gy) < 0.03 && Math.abs(gx) < 0.12)) return [RUST, 0];
  return [CREAM, 0];
}

// Glazed tile pictures (tube-lined: a raised line of clay keeps the glazes apart). Their curves
// are worked out once, here, not for every pixel.
const LILY_STEM = spline([[0, -0.75], [-0.05, -0.3], [0.04, 0.05], [0, 0.28]], 8);
const LILY_WHIP = [-1, 1].map((s) => spline([[s * 0.15, -0.8], [s * 0.45, -0.4], [s * 0.3, 0.0], [s * 0.55, 0.4], [s * 0.72, 0.62], [s * 0.6, 0.78], [s * 0.5, 0.68]], 10));
const IRIS = [[-0.45, 0.25, 0.3], [0, 0.55, 0], [0.45, 0.2, 0.7]].map(([sx, h, ph]) => ({ sx, h,
  blades: [-1, 1].map((k) => spline([[sx + k * 0.05, -0.9], [sx + k * 0.12, -0.3], [sx + k * 0.22 + 0.05 * Math.sin(ph * 6), h - 0.3]], 8)) }));
function lilyPanel(x, y, out) {
  // background: green deepening downward, a lustre sky above the water
  const t = y * 0.5 + 0.5;
  out.c = [lerp(0.04, 0.12, t), lerp(0.2, 0.4, t), lerp(0.16, 0.33, t)]; out.m = 0; out.line = 0;
  if (y > 0.35) out.c = [lerp(0.5, 0.78, (y - 0.35) / 0.65), lerp(0.5, 0.62, (y - 0.35) / 0.65), lerp(0.3, 0.3, 0)];
  // water bands
  if (y < -0.45 && Math.abs(Math.sin(y * 30 + Math.sin(x * 4) * 1.4)) < 0.25) out.c = PALE;
  // stem
  const ds = lineDist(x, y, LILY_STEM);
  // whiplash curls in gold either side
  for (const s of [-1, 1]) {
    const dw = (x * s > -0.05 ? lineDist(x, y, LILY_WHIP[(s + 1) / 2]) : 9);
    if (dw < 0.03) { out.c = GOLD; out.m = 1; }
    else if (dw < 0.045) out.line = 1;
    // a lily pad on each side at the foot
    const px = (x - s * 0.42) / 0.3, py = (y + 0.68) / 0.12;
    const pr = Math.hypot(px, py);
    if (pr < 1 && Math.abs(Math.atan2(py, px * s) - 1.2) > 0.25) out.c = pr > 0.9 ? [0.1, 0.2, 0.1] : [0.26 + 0.1 * px, 0.48, 0.16];
  }
  if (ds < 0.022) out.c = [0.28, 0.46, 0.18]; else if (ds < 0.035) out.line = 1;
  // the flower: pointed petals in cream and rose round an amber heart
  const fx = x, fy = y - 0.42, fr = Math.hypot(fx * 0.85, fy), fa = Math.atan2(fy, fx);
  if (fy > -0.1 || fr < 0.12) {
    const pet = 0.34 * Math.pow(Math.abs(Math.cos(fa * 3.5)), 0.6) + 0.06;
    if (fr < pet && fy > -0.12) { out.c = fr < 0.1 ? OCHRE : (Math.cos(fa * 7) > 0 ? CREAM : [0.92, 0.62, 0.6]); out.m = fr < 0.1 ? 0.6 : 0; }
    if (Math.abs(fr - pet) < 0.015 && fy > -0.12) out.line = 1;
  }
  // frame
  const e = Math.max(Math.abs(x), Math.abs(y));
  if (e > 0.92) { out.c = GOLD; out.m = 1; } else if (e > 0.9) out.line = 1;
}
function irisPanel(x, y, out) {
  const t = y * 0.5 + 0.5;
  out.c = [lerp(0.06, 0.3, t), lerp(0.22, 0.42, t), lerp(0.3, 0.5, t)]; out.m = 0; out.line = 0;
  for (const { sx, h, blades } of IRIS) {
    // tall blades
    if (Math.abs(x - sx) > 0.36) continue;
    for (const blade of blades) {
      const db = lineDist(x, y, blade);
      if (db < 0.025 * (1 - (y + 0.9) * 0.3)) out.c = [0.22, 0.44, 0.2]; else if (db < 0.035) out.line = 1;
    }
    const st = lineDist(x, y, [[sx, -0.9], [sx, h]]);
    if (st < 0.015) out.c = [0.25, 0.42, 0.16];
    // the flower: three falls hanging, three standards rising
    const fx = x - sx, fy = y - h - 0.08, fr = Math.hypot(fx, fy), fa = Math.atan2(fy, fx);
    const pet = 0.16 * Math.pow(Math.abs(Math.cos(fa * 1.5)), 0.7) + 0.03;
    if (fr < pet) out.c = fy < 0 ? [0.36, 0.22, 0.56] : [0.52, 0.38, 0.72];
    if (fr < 0.035) { out.c = OCHRE; out.m = 0.6; }
    if (Math.abs(fr - pet) < 0.012) out.line = 1;
  }
  if (y < -0.7 && Math.abs(Math.sin(y * 34 + Math.sin(x * 5))) < 0.3) out.c = PALE;
  const e = Math.max(Math.abs(x), Math.abs(y));
  if (e > 0.92) { out.c = GOLD; out.m = 1; } else if (e > 0.9) out.line = 1;
}

const PIC = { c: null, m: 0, line: 0 };
export const INLAY = { w: 1, h: 1, scale: 1, normal: 1.6, paint(u, v, o) {
  const cu = Math.min(1, Math.floor(u * 2)), cv = Math.min(1, Math.floor(v * 2)), lu = u * 2 - cu, lv = v * 2 - cv;
  o.a = 1; o.metal = 0;
  if (cv === 1) {
    // mosaic: snap to the center of the tessera, then paint
    const N = cu === 0 ? 96 : 110, gx = lu * N, gy = lv * N, ix = Math.floor(gx), iy = Math.floor(gy);
    const jx = (hash(ix, iy, 901) - 0.5) * 0.25, jy = (hash(ix, iy, 903) - 0.5) * 0.25;
    const x = ((ix + 0.5 + jx) / N) * 2 - 1, y = ((iy + 0.5 + jy) / N) * 2 - 1;
    const [c, gold] = cu === 0 ? medallion(x, y) : carpet(x, y);
    const k = 0.84 + 0.3 * hash(ix, iy, 907);
    set3(o, c, k);
    const fx = gx - ix, fy = gy - iy, e = Math.min(fx, 1 - fx, fy, 1 - fy) + 0.05 * (hash(ix, iy, 909) - 0.5);
    const grout = 1 - smoothstep(0.06, 0.14, e);
    const dirt = smoothstep(0.5, 0.85, fbm(lu, lv, 4, 4, 911 + cu));
    o.r *= 1 - 0.25 * dirt; o.g *= 1 - 0.22 * dirt; o.b *= 1 - 0.25 * dirt;
    mix3(o, 0.4, 0.38, 0.34, grout);
    o.h = lerp(0.5 + 0.2 * hash(ix, iy, 913), 0.2, grout);
    o.rough = lerp(gold ? 0.25 : 0.32, 0.9, grout) + 0.2 * dirt;
    o.metal = gold ? 0.85 * (1 - grout) : 0;
  } else {
    // glazed tile picture: 10 x 10 tiles of 15 cm on a 1.5 m panel
    const x = lu * 2 - 1, y = lv * 2 - 1;
    if (cu === 0) lilyPanel(x, y, PIC); else irisPanel(x, y, PIC);
    const glaze = fbm(lu, lv, 6, 4, 921 + cu);
    set3(o, PIC.c, 0.88 + 0.24 * glaze);
    const tx = fract(lu * 10), ty = fract(lv * 10), te = Math.min(tx, 1 - tx, ty, 1 - ty);
    const grout = 1 - smoothstep(0.012, 0.03, te);
    mix3(o, 0.18, 0.16, 0.12, PIC.line * 0.85);
    mix3(o, 0.45, 0.43, 0.38, grout);
    const craze = (worley(lu, lv, 40, 925 + cu, W), smoothstep(0.025, 0.006, W[1] - W[0]) * 0.35);
    o.r *= 1 - craze * 0.3; o.g *= 1 - craze * 0.3; o.b *= 1 - craze * 0.3;
    o.h = lerp(0.45 + 0.15 * PIC.line + 0.08 * smoothstep(0.01, 0.08, te), 0.15, grout);
    o.rough = lerp(0.14 + 0.1 * PIC.m + 0.15 * craze, 0.9, grout);
    o.metal = PIC.m * 0.7 * (1 - grout);
  }
} };

// ---------------------------------------------------------------- helpers for the shaders
// A small tiling noise texture the materials use to vary color and shine over metres, so that
// a texture repeating every two metres never shows its repeat across a big floor or wall.
// r: slow clouds, g: medium patches, b: finer mottling, a: ridged creases.
export function noiseData(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size, i = (y * size + x) * 4;
    data[i] = fbm(u, v, 3, 5, 1001) * 255;
    data[i + 1] = fbm(u, v, 7, 4, 1003) * 255;
    data[i + 2] = fbm(u, v, 19, 3, 1005) * 255;
    data[i + 3] = ridged(u, v, 5, 4, 1007) * 255;
  }
  return data;
}
