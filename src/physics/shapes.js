// Shapes of things that move by physics: what they are made of, how much water they push aside,
// and a few triangles that stand in for them where our own collision code (the player's capsule,
// the aiming rays) needs to touch them.
//
// A thing is described by its parts, each one a simple solid placed in the thing's own frame
// (metres, with the thing's origin at 0, 0, 0):
//   { box: [hx, hy, hz] }               a box, given by HALF its width, height and depth
//   { sphere: r }
//   { capsule: [halfLength, r] }        a pill standing along y (halfLength: the straight part)
//   { cylinder: [halfHeight, r] }       standing along y
//   { hull: [x, y, z, x, y, z, ...] }   the smallest convex shape round these points
// and for each, optionally:
//   at: [x, y, z]                       where its middle is
//   rot: [x, y, z, w]                   how it is turned (a quaternion)
//   mass: kg                            this part's own mass (the others share the rest by volume)
// One part alone is a simple thing; several make a "compound" (a chair: seat, legs, back).
//
// No physics engine in here: this file is plain geometry, used by the engine wrapper (rigid.js),
// by the fallback that freezes things in place, and by the Node tests.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);

// The parts of a definition: `parts: [...]` or a single `shape: {...}`.
export function partsOf(def) {
  const list = def.parts || (def.shape ? [def.shape] : null);
  if (!list || !list.length) throw new Error('a physics thing needs parts or a shape');
  return list;
}

export function kindOf(p) {
  for (const k of ['box', 'sphere', 'capsule', 'cylinder', 'hull']) if (p[k] !== undefined) return k;
  throw new Error('unknown part ' + JSON.stringify(p));
}

// Volume in cubic metres. A hull is measured from its own triangles (see hullTriangles).
export function partVolume(p) {
  switch (kindOf(p)) {
    case 'box': return 8 * p.box[0] * p.box[1] * p.box[2];
    case 'sphere': return (4 / 3) * Math.PI * p.sphere ** 3;
    case 'capsule': { const [h, r] = p.capsule; return Math.PI * r * r * 2 * h + (4 / 3) * Math.PI * r ** 3; }
    case 'cylinder': { const [h, r] = p.cylinder; return Math.PI * r * r * 2 * h; }
    default: return hullVolume(p.hull);
  }
}

// Box round the part in its OWN frame (before `at` and `rot`): [minX, minY, minZ, maxX, maxY, maxZ].
function ownBounds(p) {
  switch (kindOf(p)) {
    case 'box': { const [x, y, z] = p.box; return [-x, -y, -z, x, y, z]; }
    case 'sphere': { const r = p.sphere; return [-r, -r, -r, r, r, r]; }
    case 'capsule': { const [h, r] = p.capsule; return [-r, -h - r, -r, r, h + r, r]; }
    case 'cylinder': { const [h, r] = p.cylinder; return [-r, -h, -r, r, h, r]; }
    default: {
      const P = p.hull, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i + k]); b[k + 3] = Math.max(b[k + 3], P[i + k]); }
      return b;
    }
  }
}

// Is a point (in the part's own frame) inside the part?
function inside(p, x, y, z) {
  switch (kindOf(p)) {
    case 'box': return true;          // (the grid is made inside the box already)
    case 'sphere': return x * x + y * y + z * z <= p.sphere ** 2;
    case 'capsule': { const [h, r] = p.capsule, cy = Math.max(-h, Math.min(h, y)); return x * x + (y - cy) ** 2 + z * z <= r * r; }
    case 'cylinder': return x * x + z * z <= p.cylinder[1] ** 2;
    default: return insideHull(hullPlanes(p), x, y, z);
  }
}

function partMatrix(p, out = _m) {
  const at = p.at || [0, 0, 0], rot = p.rot || [0, 0, 0, 1];
  return out.compose(_v.set(at[0], at[1], at[2]), _q.set(rot[0], rot[1], rot[2], rot[3]), _s);
}

// Triangles of a part in its own frame (a coarse version: the collision stand-in, not the look).
function partGeometry(p) {
  switch (kindOf(p)) {
    case 'box': return new THREE.BoxGeometry(p.box[0] * 2, p.box[1] * 2, p.box[2] * 2);
    case 'sphere': return new THREE.IcosahedronGeometry(p.sphere, 1);
    case 'capsule': return new THREE.CapsuleGeometry(p.capsule[1], p.capsule[0] * 2, 2, 8);
    case 'cylinder': return new THREE.CylinderGeometry(p.cylinder[1], p.cylinder[1], p.cylinder[0] * 2, 10);
    default: { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(hullTriangles(p.hull), 3)); return g; }
  }
}

// All parts as one list of triangles in the thing's own frame: x, y, z for each corner.
export function proxyTriangles(parts) {
  const chunks = [];
  for (const p of parts) {
    const g = partGeometry(p).applyMatrix4(partMatrix(p));
    chunks.push((g.index ? g.toNonIndexed() : g).attributes.position.array);
    g.dispose();
  }
  let n = 0; for (const c of chunks) n += c.length;
  const out = new Float32Array(n); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// How far the farthest corner of any part is from the thing's origin.
export function boundingRadius(tris) {
  let r = 0;
  for (let i = 0; i < tris.length; i += 3) r = Math.max(r, Math.hypot(tris[i], tris[i + 1], tris[i + 2]));
  return r;
}

// Box round the whole thing in its own frame: { min: [x, y, z], max: [x, y, z] }.
export function localBounds(tris) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], tris[i + k]); max[k] = Math.max(max[k], tris[i + k]); }
  return { min, max };
}

// Points spread through the thing's volume, for floating: each carries a share of the volume.
// In water, every point that is under the surface lifts the thing by the weight of the water its
// share pushes aside (Archimedes), right where it is. Points on one side lift that side, so a
// plank lies flat and a tipped chair rights itself or rolls over, without any rule for it.
// Each point also owns a small box (its cell): a point counts as partly under water while the
// surface passes through its cell, so the lift grows smoothly instead of in jumps. How tall the
// cell is depends on how the thing lies (a plank's cell is thin lying flat, tall on its edge), so
// the cell's half-size is kept along each of the thing's own axes and turned at run time.
// There are always at least two points across every direction: with a single row down the middle
// a plank would not know which way is flat, and would float on its edge as happily as on its face.
// cell: the spacing of the points (m).
// Returns Float32Array [x, y, z, volume, halfX, halfY, halfZ, ...] (FLOAT_STRIDE numbers each).
export const FLOAT_STRIDE = 7;
export function floatPoints(parts, cell = 0.14, volumes = null) {
  const out = [];
  parts.forEach((p, pi) => {
    const b = ownBounds(p), m = partMatrix(p, new THREE.Matrix4());
    const n = [0, 1, 2].map((k) => Math.max(2, Math.min(4, Math.round((b[k + 3] - b[k]) / cell))));
    const pts = [];
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      const x = b[0] + ((i + 0.5) / n[0]) * (b[3] - b[0]), y = b[1] + ((j + 0.5) / n[1]) * (b[4] - b[1]), z = b[2] + ((k + 0.5) / n[2]) * (b[5] - b[2]);
      if (inside(p, x, y, z)) pts.push([x, y, z]);
    }
    if (!pts.length) pts.push([(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]);
    const vol = (volumes ? volumes[pi] : null) ?? partVolume(p), each = vol / pts.length;
    // the cell's half-size in the part's frame, then as a box along the thing's own axes
    const c = [(b[3] - b[0]) / n[0] / 2, (b[4] - b[1]) / n[1] / 2, (b[5] - b[2]) / n[2] / 2];
    const e = m.elements;   // (column by column: row r, column k is e[k * 4 + r])
    const half = [0, 1, 2].map((r) => Math.abs(e[r]) * c[0] + Math.abs(e[r + 4]) * c[1] + Math.abs(e[r + 8]) * c[2]);
    for (const [x, y, z] of pts) { _v.set(x, y, z).applyMatrix4(m); out.push(_v.x, _v.y, _v.z, each, half[0], half[1], half[2]); }
  });
  return new Float32Array(out);
}

// ---- convex hulls ------------------------------------------------------------------------------
// A small hull finder: good for the few dozen points of a bottle, not for big clouds. Every
// plane through three of the points that has all the others on one side is a side of the hull.
// When more than three points lie on such a side (the round bottom of a bottle), the side is
// drawn once, as a fan over the outline of all of them, instead of every triangle among them.
// Returns the hull's triangles (x, y, z per corner, facing outward).
export function hullTriangles(P) {
  const n = P.length / 3;
  let scale = 0; for (let i = 0; i < P.length; i++) scale = Math.max(scale, Math.abs(P[i]));
  const eps = 1e-6 * Math.max(1, scale);
  const out = [], done = [];     // done: the sides found so far, as [nx, ny, nz, d]
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2];
    const ux = P[j * 3] - ax, uy = P[j * 3 + 1] - ay, uz = P[j * 3 + 2] - az, vx = P[k * 3] - ax, vy = P[k * 3 + 1] - ay, vz = P[k * 3 + 2] - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz); if (len < eps * eps) continue;
    nx /= len; ny /= len; nz /= len;
    let pos = 0, neg = 0;
    for (let m = 0; m < n && !(pos && neg); m++) {
      const d = nx * (P[m * 3] - ax) + ny * (P[m * 3 + 1] - ay) + nz * (P[m * 3 + 2] - az);
      if (d > eps) pos++; else if (d < -eps) neg++;
    }
    if (pos && neg) continue;
    if (pos) { nx = -nx; ny = -ny; nz = -nz; }          // facing away from the other points
    const d0 = nx * ax + ny * ay + nz * az;
    if (done.some((f) => f[0] * nx + f[1] * ny + f[2] * nz > 1 - 1e-9 && Math.abs(f[3] - d0) < eps)) continue;
    done.push([nx, ny, nz, d0]);
    // every point on this side, flattened onto it, then their outline (a 2D hull), as a fan
    const tx = Math.abs(nx) < 0.9 ? 1 : 0, ty = tx ? 0 : 1;
    let e1x = ny * 0 - nz * ty, e1y = nz * tx - nx * 0, e1z = nx * ty - ny * tx;
    const l1 = Math.hypot(e1x, e1y, e1z); e1x /= l1; e1y /= l1; e1z /= l1;
    const e2x = ny * e1z - nz * e1y, e2y = nz * e1x - nx * e1z, e2z = nx * e1y - ny * e1x;
    const on = [];
    for (let m = 0; m < n; m++) {
      const x = P[m * 3], y = P[m * 3 + 1], z = P[m * 3 + 2];
      if (Math.abs(nx * x + ny * y + nz * z - d0) <= eps) on.push([x * e1x + y * e1y + z * e1z, x * e2x + y * e2y + z * e2z, m]);
    }
    const ring = outline2D(on);
    for (let q = 1; q + 1 < ring.length; q++) {
      for (const m of [ring[0], ring[q], ring[q + 1]]) out.push(P[m * 3], P[m * 3 + 1], P[m * 3 + 2]);
    }
  }
  return new Float32Array(out);
}
// The outline of points in a plane ([u, v, index]), counter-clockwise seen from the side the
// plane faces (u, v, normal form a right-handed set): Andrew's monotone chain. Returns indices.
function outline2D(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of pts) { while (lo.length > 1 && turn(lo[lo.length - 2], lo[lo.length - 1], p) <= 1e-12) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length > 1 && turn(hi[hi.length - 2], hi[hi.length - 1], p) <= 1e-12) hi.pop(); hi.push(p); }
  lo.pop(); hi.pop();
  return lo.concat(hi).map((p) => p[2]);
}
// Volume of a hull: the share of a fine grid of points in its box that lies inside every face.
// (Adding up the faces' own volumes would count a flat side twice when four or more points lie
// on it, because gift wrapping then gives overlapping triangles for that side.)
function hullVolume(P) {
  const planes = planesOf(hullTriangles(P)), b = ownBounds({ hull: P }), N = 24;
  let inn = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
    const x = b[0] + ((i + 0.5) / N) * (b[3] - b[0]), y = b[1] + ((j + 0.5) / N) * (b[4] - b[1]), z = b[2] + ((k + 0.5) / N) * (b[5] - b[2]);
    if (insideHull(planes, x, y, z)) inn++;
  }
  return (inn / (N * N * N)) * (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
}
const _planes = new WeakMap();
function hullPlanes(p) { let pl = _planes.get(p); if (!pl) { pl = planesOf(hullTriangles(p.hull)); _planes.set(p, pl); } return pl; }
function planesOf(t) {
  const pl = [];
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    pl.push(nx, ny, nz, nx * t[i] + ny * t[i + 1] + nz * t[i + 2]);
  }
  return pl;
}
function insideHull(pl, x, y, z) {
  for (let i = 0; i < pl.length; i += 4) if (pl[i] * x + pl[i + 1] * y + pl[i + 2] * z > pl[i + 3] + 1e-9) return false;
  return true;
}
