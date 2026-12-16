// kursaal.hall.geom.js: shapes for the curved parts of the auditorium.
//
// A horseshoe auditorium is drawn from one line: the front of a balcony, seen from above. It runs
// straight along one side wall from the stage, swings round the back of the hall in half an
// ellipse, and runs straight back along the other side. Everything else follows that line at a
// distance (an "offset"): the steps of the seating behind it, the rows of seats, the mouldings on
// its face. Offsets of an ellipse never cross themselves on the outside, so a band between two
// offsets is always a clean strip.
//
// Points are { x, z, nx, nz }: where the line is, and the direction away from the middle of the
// hall (toward the walls). Everything here returns plain triangle lists for the builder.
import * as THREE from 'three';

// The front line of a balcony: from (-hw, zEnd) along the west side to (-hw, zC), round the back
// (an ellipse with half-axes hw across and rz toward the back wall) to (hw, zC), and along the east
// side back to (hw, zEnd). The back of the hall is +z (zC + rz is the deepest point of the curve).
export function horseshoe({ hw, zEnd, zC, rz, n = 40, side = 4 }) {
  const pts = [];
  for (let i = 0; i < side; i++) { const t = i / side; pts.push({ x: -hw, z: zEnd + (zC - zEnd) * t, nx: -1, nz: 0 }); }
  for (let i = 0; i <= n; i++) {
    const th = Math.PI - (Math.PI * i) / n, c = Math.cos(th), s = Math.sin(th);
    const gx = c / hw, gz = s / rz, l = Math.hypot(gx, gz);
    pts.push({ x: hw * c, z: zC + rz * s, nx: gx / l, nz: gz / l });
  }
  for (let i = 1; i <= side; i++) { const t = i / side; pts.push({ x: hw, z: zC + (zEnd - zC) * t, nx: 1, nz: 0 }); }
  return pts;
}

// The same line moved d metres toward the walls, then kept inside the rectangle `rect`
// ([x0, z0, x1, z1]): a very large d gives the walls themselves.
export function offset(pts, d, rect = null) {
  return pts.map((p) => {
    let x = p.x + p.nx * d, z = p.z + p.nz * d;
    if (rect) { x = Math.min(rect[2], Math.max(rect[0], x)); z = Math.min(rect[3], Math.max(rect[1], z)); }
    return { x, z, nx: p.nx, nz: p.nz };
  });
}

// Length of a line, and points spaced `step` apart along it (for seats and ornaments), each with
// the line's direction there.
export function along(pts, step, { start = step / 2, keep = null } = {}) {
  const seg = [];
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z); seg.push(l); L += l; }
  const out = [];
  let i = 0, acc = 0;
  for (let s = start; s <= L - step / 2 + 1e-6; s += step) {
    while (i < seg.length - 1 && acc + seg[i] < s) { acc += seg[i]; i++; }
    const t = seg[i] > 0 ? (s - acc) / seg[i] : 0, a = pts[i], b = pts[i + 1];
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    const tx = (b.x - a.x) / (seg[i] || 1), tz = (b.z - a.z) / (seg[i] || 1);
    const p = { x, z, tx, tz, nx: a.nx + (b.nx - a.nx) * t, nz: a.nz + (b.nz - a.nz) * t, s };
    if (!keep || keep(p)) out.push(p);
  }
  return { pts: out, length: L };
}

// Collects triangles with their normals; the winding is fixed to match the normal.
export class Tris {
  constructor() { this.P = []; this.N = []; }
  tri(a, b, c, n) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return;   // a sliver (two points clamped onto one wall)
    if (!n) { const l = Math.hypot(cx, cy, cz); n = [cx / l, cy / l, cz / l]; }
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) { const t = b; b = c; c = t; }
    this.P.push(...a, ...b, ...c); this.N.push(...n, ...n, ...n);
  }
  quad(a, b, c, d, n) { this.tri(a, b, c, n); this.tri(a, c, d, n); }
  get empty() { return this.P.length === 0; }
  // hand them to the builder: drawn (merged by material), optionally solid
  add(b, mat, { solid = false, proxy = true, shadow = true } = {}) {
    if (this.empty) return;
    const P = new Float32Array(this.P);
    b.addArrays(P, new Float32Array(this.N), mat, null, [1, 1], proxy, shadow);
    if (solid) b.col.push(P);
  }
}

// A horizontal band between two lines (same number of points) at height y (or yA on line A and
// yB on line B: a sloping band), facing up (dir = 1) or down (dir = -1).
export function strip(T, A, B, yA, yB = yA, dir = 1) {
  for (let i = 0; i < A.length - 1; i++) {
    const a = [A[i].x, yA, A[i].z], b = [A[i + 1].x, yA, A[i + 1].z], c = [B[i + 1].x, yB, B[i + 1].z], d = [B[i].x, yB, B[i].z];
    let n = [0, dir, 0];
    if (yA !== yB) {
      // a sloping band: the normal of its plane, turned to face up (or down)
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1, s = (n[1] * dir < 0 ? -1 : 1) / l; n = n.map((k) => k * s);
    }
    T.quad(a, b, c, d, n);
  }
  return T;
}

// An upright band along a line, from y0 to y1, facing toward the walls (out = 1) or away from them.
export function band(T, A, y0, y1, out = 1) {
  for (let i = 0; i < A.length - 1; i++) {
    const p = A[i], q = A[i + 1];
    let nx = q.z - p.z, nz = -(q.x - p.x); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    // pick the side that agrees with the line's own outward direction
    const mx = (p.nx + q.nx) / 2, mz = (p.nz + q.nz) / 2;
    if ((nx * mx + nz * mz) * out < 0) { nx = -nx; nz = -nz; }
    T.quad([p.x, y0, p.z], [q.x, y0, q.z], [q.x, y1, q.z], [p.x, y1, p.z], [nx, 0, nz]);
  }
  return T;
}

// A line as Vector3s at height y (for the builder's sweep).
export const path3 = (A, y) => A.map((p) => new THREE.Vector3(p.x, y, p.z));

// A small deterministic dice for one zone part (so every visit looks the same).
export function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// An ellipse outline as [x, z] points (for holes and the laylight).
export function ellipse(cx, cz, rx, rz, n = 48) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); }
  return out;
}
