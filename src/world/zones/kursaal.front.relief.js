// Cast-plaster ornament for the Kursaal's front of house, in our own language: the lyre (music),
// the comedy and tragedy masks (the stage), garlands (festivity), and the town crest: a spring
// rising in three jets under a lyre, on a shield with a mural crown.
//
// Most of it is low relief, so each motif is a height field: a function h(u, v) over a plaque
// (u, v from -1 to 1) says how far the plaster stands out at each point. The plaque is cut into
// a grid; only the cells where something stands out become triangles (the flat background is
// the wall itself). Strokes are half-round, like a moulded bead, and domes are smooth, so the
// low sun rakes across them the way it does across real plaster.
// Geometry is made once per motif and drawn as instances wherever it repeats.
import * as THREE from 'three';
import { curve2d } from '../kit/geom.js';

// ---------------------------------------------------------------- drawing tools (2D, in u, v)
const segD = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
const lineD = (x, y, pts) => { let d = Infinity; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segD(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])); return d; };
// a half-round bead of width w (radius) and height hgt at distance d from its centre line
const bead = (d, w, hgt) => (d < w ? hgt * Math.sqrt(1 - (d / w) * (d / w)) : 0);
// a smooth dome over an ellipse
const dome = (x, y, cx, cy, a, b, hgt) => { const q = ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2; return q < 1 ? hgt * Math.sqrt(1 - q) : 0; };
// inside a polygon? (even-odd)
const inPoly = (x, y, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const mirror = (pts) => pts.map(([x, y]) => [-x, y]);

// ---------------------------------------------------------------- motifs
// Each returns h(u, v) in units of the plaque's half-width (the builder scales it to metres).

// The lyre: two arms swelling out from a round foot and rolling outward into curls at the top,
// a yoke across, five strings; a spray of laurel under the foot.
const LYRE_ARM = curve2d([[0.12, -0.62], [0.42, -0.42], [0.5, -0.05], [0.32, 0.3], [0.34, 0.62], [0.5, 0.8], [0.6, 0.7], [0.52, 0.6]], 40);
const LYRE_ARM_M = mirror(LYRE_ARM);
const LAUREL = curve2d([[0.0, -0.78], [0.35, -0.82], [0.62, -0.68], [0.78, -0.45]], 14);
export function lyre(u, v) {
  let h = 0;
  h = Math.max(h, bead(lineD(u, v, LYRE_ARM), 0.075, 0.09), bead(lineD(u, v, LYRE_ARM_M), 0.075, 0.09));
  h = Math.max(h, bead(segD(u, v, -0.36, 0.5, 0.36, 0.5), 0.045, 0.07));          // the yoke
  h = Math.max(h, dome(u, v, 0, -0.66, 0.24, 0.09, 0.08));                          // the foot
  for (let i = -2; i <= 2; i++) h = Math.max(h, bead(segD(u, v, i * 0.075, -0.6, i * 0.075, 0.5), 0.014, 0.03));
  // laurel: a stem with oval leaves along it, both sides
  for (const s of [-1, 1]) {
    const L = LAUREL.map(([x, y]) => [x * s, y]);
    h = Math.max(h, bead(lineD(u, v, L), 0.018, 0.025));
    for (let k = 1; k < L.length - 1; k += 2) {
      const [x, y] = L[k], [x2, y2] = L[k + 1], ang = Math.atan2(y2 - y, x2 - x) + (k % 4 === 1 ? 0.7 : -0.7);
      const cx = x + Math.cos(ang) * 0.07, cy = y + Math.sin(ang) * 0.07, ca = Math.cos(-ang), sa = Math.sin(-ang);
      const lx = (u - cx) * ca - (v - cy) * sa, ly = (u - cx) * sa + (v - cy) * ca;
      h = Math.max(h, dome(lx, ly, 0, 0, 0.075, 0.03, 0.035));
    }
  }
  return h;
}

// A theatre mask: comedy (happy = true) or tragedy. An oval face, the eyes and mouth cut deep,
// heavy brows, a nose, and ribbons flying from the temples.
export function mask(happy) {
  const s = happy ? 1 : -1;
  return (u, v) => {
    let h = dome(u, v, 0, 0.02, 0.62, 0.86, 0.32);
    if (h > 0) {
      // eyes: almond holes, tilted up at the outside (comedy) or down (tragedy)
      for (const e of [-1, 1]) {
        const ex = u - e * 0.24, ey = v - 0.2 - s * 0.05 * Math.abs(u - e * 0.24) * 3;
        const q = (ex / 0.14) ** 2 + (ey / 0.065) ** 2;
        if (q < 1) h -= 0.26 * (1 - q) ** 0.5;
        // the brow above: a ridge, arched up in surprise or knitted in grief
        const bx = u - e * 0.24, by = v - 0.36 - s * 0.06 * (1 - (bx / 0.2) ** 2);
        if (Math.abs(bx) < 0.2) h += bead(Math.abs(by), 0.04, 0.05);
      }
      // nose: a soft ridge down the middle
      h += dome(u, v, 0, 0.02, 0.07, 0.2, 0.06);
      // mouth: a crescent, wide and open
      const my = v + 0.36 - s * 2.0 * (u * u) * 0.9 + s * 0.08;
      if (Math.abs(u) < 0.34) { const q = (my / (0.06 + 0.05 * (1 - (u / 0.34) ** 2))) ** 2; if (q < 1) h -= 0.25 * Math.sqrt(1 - q); }
      h = Math.max(h, 0.02);
    }
    // ribbons from the temples, curling down and out
    for (const e of [-1, 1]) {
      const R = curve2d([[e * 0.58, 0.25], [e * 0.82, 0.12], [e * 0.78, -0.2], [e * 0.92, -0.45]], 12);
      h = Math.max(h, bead(lineD(u, v, R), 0.05, 0.05));
    }
    return h;
  };
}

// The town crest: a shield (a lyre over a spring of three jets rising from waves), a mural crown
// on top, and two laurel branches round the sides.
const SHIELD = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.05], [0.42, -0.4], [0.2, -0.62], [0, -0.72], [-0.2, -0.62], [-0.42, -0.4], [-0.5, -0.05]];
const JETS = [curve2d([[0, -0.38], [0, -0.1], [0.02, 0.05]], 6), curve2d([[0, -0.38], [0.1, -0.15], [0.22, -0.08], [0.28, -0.2]], 8), curve2d([[0, -0.38], [-0.1, -0.15], [-0.22, -0.08], [-0.28, -0.2]], 8)];
const BRANCH = curve2d([[0.2, -0.8], [0.58, -0.62], [0.72, -0.2], [0.66, 0.3]], 16);
export function crest(u, v) {
  let h = 0;
  const inside = inPoly(u, v, SHIELD);
  if (inside) h = 0.05;
  h = Math.max(h, bead(lineD(u, v, [...SHIELD, SHIELD[0]]), 0.03, 0.08));         // the shield's rim
  if (inside) {
    // the lyre, small, in the upper field
    const lu = u / 0.32, lv = (v - 0.18) / 0.3;
    if (Math.abs(lu) <= 1 && Math.abs(lv) <= 1) h = Math.max(h, 0.05 + lyre(lu, lv) * 0.3);
    // three jets of the spring, and three waves under them
    for (const J of JETS) h = Math.max(h, 0.05 + bead(lineD(u, v, J), 0.022, 0.05));
    for (let k = 0; k < 3; k++) {
      const y0 = -0.42 - k * 0.07, W = [];
      for (let i = 0; i <= 16; i++) { const x = -0.4 + (0.8 * i) / 16; W.push([x, y0 + 0.025 * Math.sin(x * 22)]); }
      h = Math.max(h, 0.05 + bead(lineD(u, v, W), 0.016, 0.035));
    }
  }
  // the mural crown: a band with three towers
  if (Math.abs(u) < 0.42 && v > 0.53 && v < 0.66) h = Math.max(h, 0.09);
  for (const tx of [-0.3, 0, 0.3]) if (Math.abs(u - tx) < 0.075 && v > 0.53 && v < 0.8) h = Math.max(h, 0.1);
  // laurel branches
  for (const s of [-1, 1]) {
    const L = BRANCH.map(([x, y]) => [x * s, y]);
    h = Math.max(h, bead(lineD(u, v, L), 0.02, 0.03));
    for (let k = 1; k < L.length - 1; k++) {
      const [x, y] = L[k], [x2, y2] = L[k + 1], ang = Math.atan2(y2 - y, x2 - x) + (k % 2 ? 0.8 : -0.8) * s;
      const cx = x + Math.cos(ang) * 0.07, cy = y + Math.sin(ang) * 0.07, ca = Math.cos(-ang), sa = Math.sin(-ang);
      const lx = (u - cx) * ca - (v - cy) * sa, ly = (u - cx) * sa + (v - cy) * ca;
      h = Math.max(h, dome(lx, ly, 0, 0, 0.08, 0.032, 0.04));
    }
  }
  return h;
}

// A cartouche: an oval frame whose rim rolls over into four C-scrolls, with a raised field
// inside (inner: a motif for the field, drawn at the given scale).
export function cartouche(inner = null, scale = 0.55) {
  return (u, v) => {
    const r = Math.hypot(u / 0.78, v / 0.92);
    let h = r < 0.82 ? 0.04 : 0;
    h = Math.max(h, bead(Math.abs(r - 0.86), 0.06, 0.07));
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const S = curve2d([[sx * 0.5, sy * 0.72], [sx * 0.82, sy * 0.86], [sx * 0.92, sy * 0.62], [sx * 0.8, sy * 0.52], [sx * 0.72, sy * 0.62]], 12);
      h = Math.max(h, bead(lineD(u, v, S), 0.045, 0.07));
    }
    if (inner && r < 0.8) h = Math.max(h, 0.04 + inner(u / scale, v / scale) * scale * 0.6);
    return h;
  };
}

// A round patera: a rosette of eight petals round a boss, for friezes and the centres of panels.
export function patera(u, v) {
  const r = Math.hypot(u, v), a = Math.atan2(v, u);
  if (r > 0.95) return 0;
  const petal = 0.62 + 0.3 * Math.abs(Math.cos(a * 4));
  let h = r < petal ? 0.06 * Math.sqrt(1 - (r / petal) ** 2) * (0.7 + 0.3 * Math.abs(Math.cos(a * 4))) : 0;
  h = Math.max(h, bead(Math.abs(r - 0.88), 0.06, 0.05));
  return Math.max(h, dome(u, v, 0, 0, 0.24, 0.24, 0.12));
}

// ---------------------------------------------------------------- the height field as geometry
// A plaque w x h metres, standing in the xy plane and facing +z, its middle at the origin. The
// motif's heights (in half-widths) are scaled by `depth` metres per unit. n cells across the
// longer side. Returns null if the motif left nothing standing.
export function reliefGeometry(fn, w, h, { n = 40, depth = null } = {}) {
  const k = depth ?? w / 2;
  const nu = w >= h ? n : Math.max(6, Math.round((n * w) / h)), nv = h >= w ? n : Math.max(6, Math.round((n * h) / w));
  const H = new Float32Array((nu + 1) * (nv + 1));
  const at = (i, j) => H[j * (nu + 1) + i];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) H[j * (nu + 1) + i] = Math.max(0, fn((i / nu) * 2 - 1, (j / nv) * 2 - 1)) * k;
  const P = [], N = [], U = [];
  const dx = w / nu, dy = h / nv;
  const vert = (i, j) => {
    const x = -w / 2 + i * dx, y = -h / 2 + j * dy, z = at(i, j);
    const hx = (at(Math.min(nu, i + 1), j) - at(Math.max(0, i - 1), j)) / (dx * (Math.min(nu, i + 1) - Math.max(0, i - 1)));
    const hy = (at(i, Math.min(nv, j + 1)) - at(i, Math.max(0, j - 1))) / (dy * (Math.min(nv, j + 1) - Math.max(0, j - 1)));
    const l = Math.hypot(hx, hy, 1);
    P.push(x, y, z); N.push(-hx / l, -hy / l, 1 / l); U.push(x, y);
  };
  const eps = 1e-5;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    if (a < eps && b < eps && c < eps && d < eps) continue;     // flat background: the wall shows
    for (const [p, q, r] of [[[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]]) { vert(...p); vert(...q); vert(...r); }
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}

// ---------------------------------------------------------------- garlands
// A swag of leaves and fruit hanging between two points `span` apart, sagging `sag` in the
// middle: a fat rope, thickest at the bottom, its surface lumpy with bunches. Lies in the xy
// plane (x along the span, y down is the sag), its back flattened against the wall (z >= 0).
// Ribbons hang from both ends.
export function garlandGeometry(span = 1.6, sag = 0.35, r = 0.07, { rings = 28, seg = 10 } = {}) {
  const P = [], N = [], U = [];
  const at = (t) => [-span / 2 + span * t, -sag * 4 * t * (1 - t)];
  const rad = (t) => r * (0.45 + 0.55 * Math.sin(Math.PI * t));
  const ring = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, [x, y] = at(t), [x2, y2] = at(Math.min(1, t + 0.01)), [x1, y1] = at(Math.max(0, t - 0.01));
    const tx = x2 - x1, ty = y2 - y1, tl = Math.hypot(tx, ty), nx = -ty / tl, ny = tx / tl;    // in-plane normal (up-ish)
    const row = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI;                    // half a tube: the back half is in the wall
      const bump = 1 + 0.28 * Math.sin(t * 46 + k * 2.1) * Math.sin(k * 1.7 + t * 13);
      const rr = rad(t) * bump, ca = Math.cos(a), sa = Math.sin(a);
      row.push([x + nx * ca * rr, y + ny * ca * rr, sa * rr * 0.9, nx * ca, ny * ca, sa]);
    }
    ring.push(row);
  }
  // (each triangle is wound to agree with its normals, so no face shows its back)
  const tri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * (a[3] + b[3] + c[3]) + cy * (a[4] + b[4] + c[4]) + cz * (a[5] + b[5] + c[5]) < 0) { const t = b; b = c; c = t; }
    for (const v of [a, b, c]) { P.push(v[0], v[1], v[2]); N.push(v[3], v[4], v[5]); U.push(v[0], v[1]); }
  };
  for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) {
    const q = [ring[i][k], ring[i + 1][k], ring[i + 1][k + 1], ring[i][k + 1]];
    tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
  }
  // ribbons: two thin flat tails falling from each end
  for (const e of [-1, 1]) {
    const [x0, y0] = at(e < 0 ? 0 : 1);
    const R = curve2d([[x0, y0], [x0 + e * 0.04, y0 - 0.12], [x0 - e * 0.02, y0 - 0.26], [x0 + e * 0.03, y0 - 0.38]], 8);
    for (let i = 0; i < R.length - 1; i++) {
      const [ax, ay] = R[i], [bx, by] = R[i + 1], w = 0.022;
      const q = [[ax - w, ay, 0.012, 0, 0, 1], [bx - w, by, 0.012, 0, 0, 1], [bx + w, by, 0.012, 0, 0, 1], [ax + w, ay, 0.012, 0, 0, 1]];
      tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}
