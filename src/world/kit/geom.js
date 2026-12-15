// Shape makers for the construction kit. Each returns a plain three.js BufferGeometry (not
// indexed, with position, normal and uv) that the builder can add, merge or instance.
//
// Most building ornament is one of three things:
//   sweep   a cross-section ("profile") pulled along a path: cornices, frames, archivolts, rails
//   lathe   a profile spun round an upright axis: column bases, capitals, finials, bosses
//   cards   small bent sheets: leaves on capitals, ivy, curled iron bars
// Profiles are lists of [a, b] points in metres. For a sweep, `a` goes sideways away from the
// path (out of the wall, or out of an arch), `b` goes along the plane's normal (up, or out of the
// wall face). For a lathe, `a` is the radius and `b` the height. Profiles are drawn bottom to top
// with the solid side on the left, so the computer knows which side is the outside.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

// Collects triangles. Every triangle gets the normals it is given, but its winding is checked
// against them, so a mistake in a profile's direction cannot turn a face inside out.
class Tris {
  constructor() { this.P = []; this.N = []; this.U = []; }
  tri(p0, p1, p2, n0, n1, n2, u0, u1, u2) {
    _a.subVectors(p1, p0); _b.subVectors(p2, p0); _c.crossVectors(_a, _b);
    _n.copy(n0).add(n1).add(n2);
    if (_c.dot(_n) < 0) { let t = p1; p1 = p2; p2 = t; t = n1; n1 = n2; n2 = t; t = u1; u1 = u2; u2 = t; }
    this.P.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    this.N.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
    this.U.push(u0[0], u0[1], u1[0], u1[1], u2[0], u2[1]);
  }
  quad(p0, p1, p2, p3, n0, n1, n2, n3, u0, u1, u2, u3) { this.tri(p0, p1, p2, n0, n1, n2, u0, u1, u2); this.tri(p0, p2, p3, n0, n2, n3, u0, u2, u3); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    return g;
  }
}

// Normals of a 2D profile: one per segment end. Where two segments meet at a shallow angle
// (a curved part of the profile) the normals are shared so the curve looks smooth; at a sharp
// step they stay separate so the edge catches the light as a crisp line.
// Which side is outside is worked out from the profile itself: closed back along the surface it
// stands on (or, for a lathe, through the axis), it must run anticlockwise; if it runs the other
// way, the normals are turned round.
export function profileNormals(prof, smoothDeg = 32, axisClose = false) {
  const poly = axisClose ? [[0, prof[0][1]], ...prof, [0, prof[prof.length - 1][1]]] : prof;
  let area = 0;
  for (let j = 0; j < poly.length; j++) { const p = poly[j], q = poly[(j + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; }
  const sg = area < 0 ? -1 : 1;
  const segs = [];
  for (let j = 0; j < prof.length - 1; j++) {
    const da = prof[j + 1][0] - prof[j][0], db = prof[j + 1][1] - prof[j][1], l = Math.hypot(da, db) || 1;
    segs.push([(sg * db) / l, (-sg * da) / l]);
  }
  const cos = Math.cos((smoothDeg * Math.PI) / 180), out = [];
  for (let j = 0; j < segs.length; j++) {
    const s = segs[j], prev = segs[j - 1], next = segs[j + 1];
    const end = (o) => { if (!o || s[0] * o[0] + s[1] * o[1] < cos) return s; const x = s[0] + o[0], y = s[1] + o[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    out.push([end(prev), end(next)]);
  }
  return out;
}
const profileLengths = (prof) => { const L = [0]; for (let j = 1; j < prof.length; j++) L.push(L[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1])); return L; };

// Pulls `profile` along `path` (Vector3 list) lying in a plane with normal `up`.
// The sideways direction at each point is the in-plane perpendicular, mitred at corners so a
// cornice turning round a room keeps its width. flip = true sends the profile to the other side.
export function sweep(profile, path, { up = new THREE.Vector3(0, 1, 0), closed = false, caps = !closed, flip = false, smooth = 32 } = {}) {
  const n = path.length, T = new Tris(), sideAt = [];
  const segPerp = [];
  const nSeg = closed ? n : n - 1;
  for (let i = 0; i < nSeg; i++) {
    const t = new THREE.Vector3().subVectors(path[(i + 1) % n], path[i]).normalize();
    const s = new THREE.Vector3().crossVectors(up, t).normalize(); if (flip) s.negate();
    segPerp.push(s);
  }
  for (let i = 0; i < n; i++) {
    const prev = segPerp[closed ? (i - 1 + nSeg) % nSeg : i - 1], next = segPerp[closed ? i % nSeg : i];
    if (!prev) { sideAt.push(next.clone()); continue; }
    if (!next) { sideAt.push(prev.clone()); continue; }
    const m = new THREE.Vector3().addVectors(prev, next); const l = m.length();
    if (l < 1e-6) { sideAt.push(prev.clone()); continue; }
    m.divideScalar(l); sideAt.push(m.multiplyScalar(1 / Math.max(0.2, m.dot(prev))));
  }
  const along = [0]; for (let i = 1; i < n; i++) along.push(along[i - 1] + path[i].distanceTo(path[i - 1]));
  const PN = profileNormals(profile, smooth), PL = profileLengths(profile);
  const vert = (i, j) => new THREE.Vector3().copy(path[i % n]).addScaledVector(sideAt[i % n], profile[j][0]).addScaledVector(up, profile[j][1]);
  const nrm = (i, j, k) => { const s = PN[j][k]; const sd = sideAt[i % n].clone().normalize(); return sd.multiplyScalar(s[0]).addScaledVector(up, s[1]).normalize(); };
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const i1 = i + 1, u0 = along[i] ?? 0, u1 = closed && i1 === n ? along[n - 1] + path[n - 1].distanceTo(path[0]) : along[i1];
    for (let j = 0; j < profile.length - 1; j++) {
      T.quad(vert(i, j), vert(i1, j), vert(i1, j + 1), vert(i, j + 1),
        nrm(i, j, 0), nrm(i1, j, 0), nrm(i1, j, 1), nrm(i, j, 1),
        [u0, PL[j]], [u1, PL[j]], [u1, PL[j + 1]], [u0, PL[j + 1]]);
    }
  }
  if (caps && !closed) {
    const f = profile[0], l = profile[profile.length - 1], dup = Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6;
    const contour = (dup ? profile.slice(0, -1) : profile).map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [end, dir] of [[0, -1], [n - 1, 1]]) {
      const t = new THREE.Vector3().subVectors(path[end === 0 ? 1 : n - 1], path[end === 0 ? 0 : n - 2]).normalize().multiplyScalar(dir);
      for (const [a, b, c] of tris) T.tri(vert(end, a), vert(end, b), vert(end, c), t, t, t, profile[a], profile[b], profile[c]);
    }
  }
  return T.geometry();
}

// Spins `profile` ([radius, height] points, bottom to top) round the y axis.
// rMod(theta, j) can scale the radius per angle: petals of a rosette, lobes of a boss.
export function lathe(profile, segs = 24, { phi0 = 0, phiLen = Math.PI * 2, smooth = 32, rMod = null } = {}) {
  const T = new Tris(), PN = profileNormals(profile, smooth, true), PL = profileLengths(profile);
  const P = (k, j) => { const th = phi0 + (k / segs) * phiLen, r = profile[j][0] * (rMod ? rMod(th, j) : 1); return new THREE.Vector3(Math.sin(th) * r, profile[j][1], Math.cos(th) * r); };
  const N = (k, j, e) => { const th = phi0 + (k / segs) * phiLen, s = PN[j][e]; return new THREE.Vector3(Math.sin(th) * s[0], s[1], Math.cos(th) * s[0]).normalize(); };
  const rAvg = profile.reduce((s, p) => s + p[0], 0) / profile.length;
  for (let k = 0; k < segs; k++) for (let j = 0; j < profile.length - 1; j++) {
    const u0 = (k / segs) * phiLen * rAvg, u1 = ((k + 1) / segs) * phiLen * rAvg;
    T.quad(P(k, j), P(k + 1, j), P(k + 1, j + 1), P(k, j + 1), N(k, j, 0), N(k + 1, j, 0), N(k + 1, j, 1), N(k, j, 1), [u0, PL[j]], [u1, PL[j]], [u1, PL[j + 1]], [u0, PL[j + 1]]);
  }
  if (rMod) { const g = T.geometry(); g.deleteAttribute('normal'); return smoothNormals(g); }
  return T.geometry();
}

// A fluted column shaft: a slightly tapering cylinder with `flutes` concave grooves, the narrow
// flat strips between them left standing. rows > 1 gives the shaft a gentle swelling (entasis).
export function flutedShaft(r0, r1, h, { flutes = 20, depth = 0.016, fillet = 0.22, perFlute = 5, rows = 3, swell = 0.012 } = {}) {
  const ring = [];
  for (let f = 0; f < flutes; f++) {
    ring.push([f, 0], [f, fillet / 2]);
    for (let s = 1; s < perFlute; s++) ring.push([f, fillet / 2 + ((1 - fillet) * s) / perFlute]);
    ring.push([f, 1 - fillet / 2]);
  }
  const pos = [], uv = [], idx = [], cols = ring.length + 1;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, y = t * h, R = r0 + (r1 - r0) * t + swell * Math.sin(Math.PI * Math.min(1, t * 1.4));
    for (let c = 0; c < cols; c++) {
      const [f, k] = ring[c % ring.length];
      const theta = c === ring.length ? Math.PI * 2 : ((f + k) / flutes) * Math.PI * 2;   // the last column closes the ring
      const g = k <= fillet / 2 || k >= 1 - fillet / 2 ? 0 : Math.sqrt(Math.max(0, 1 - Math.pow((k - 0.5) / (0.5 - fillet / 2), 2)));
      const rr = R - depth * g;
      pos.push(Math.sin(theta) * rr, y, Math.cos(theta) * rr);
      uv.push((theta / (Math.PI * 2)) * Math.PI * 2 * r0, y);
    }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1; idx.push(a, b, e, a, e, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  // the seam column shares positions with column 0; give it the same normals so no line shows
  const nr = g.attributes.normal;
  for (let r = 0; r <= rows; r++) {
    const a = r * cols, b = a + cols - 1;
    _n.set(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
    nr.setXYZ(a, _n.x, _n.y, _n.z); nr.setXYZ(b, _n.x, _n.y, _n.z);
  }
  return g.toNonIndexed();
}

// A leaf: a pointed blade with a raised middle rib, its tip curling outward. Built standing on
// the xy plane, growing up +y, facing +z; `curl` bends the upper part toward +z, `lean` tips
// the whole leaf outward. Both faces are made (a thin card seen from either side).
export function leaf(len, width, { curl = 0.5, lean = 0.25, rib = 0.18, rows = 5, thick = 0.004, lobes = 0 } = {}) {
  const T = new Tris(), cols = [-1, 0, 1];
  const at = (t, s) => {
    let w = width * Math.pow(Math.sin(Math.PI * Math.min(0.985, t * 0.92 + 0.06)), 0.75);
    if (lobes) w *= 1 + 0.18 * Math.sin(t * Math.PI * lobes * 2);
    const x = s * w * 0.5;
    const bend = lean * t + curl * t * t * t;            // outward
    const y = len * t * (1 - 0.35 * curl * t * t);
    const z = len * bend + rib * width * 0.5 * (1 - Math.abs(s)) - Math.abs(s) * width * 0.08;   // V-shaped: the rib stands up
    return new THREE.Vector3(x, y, z);
  };
  const nAt = (t, s) => {
    const e = 1e-3, du = at(Math.min(1, t + e), s).sub(at(Math.max(0, t - e), s));
    const ds = at(t, Math.min(1, s + e)).sub(at(t, Math.max(-1, s - e)));
    return new THREE.Vector3().crossVectors(ds, du).normalize();
  };
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows, t1 = (r + 1) / rows;
    for (let c = 0; c < cols.length - 1; c++) {
      const s0 = cols[c], s1 = cols[c + 1];
      const p = [at(t0, s0), at(t0, s1), at(t1, s1), at(t1, s0)], nm = [nAt(t0, s0), nAt(t0, s1), nAt(t1, s1), nAt(t1, s0)];
      const uvs = [[s0 * 0.5 + 0.5, t0], [s1 * 0.5 + 0.5, t0], [s1 * 0.5 + 0.5, t1], [s0 * 0.5 + 0.5, t1]];
      T.quad(p[0], p[1], p[2], p[3], nm[0], nm[1], nm[2], nm[3], uvs[0], uvs[1], uvs[2], uvs[3]);
      const q = p.map((v, i) => v.clone().addScaledVector(nm[i], -thick)), qn = nm.map((v) => v.clone().negate());
      T.quad(q[0], q[1], q[2], q[3], qn[0], qn[1], qn[2], qn[3], uvs[0], uvs[1], uvs[2], uvs[3]);
    }
  }
  return T.geometry();
}

// A flat bar bent along a 2D curve (points [x, y]) in the xy plane: the curved bars of an art
// nouveau railing, or a cast-iron scroll. Section: `w` wide in the plane, `t` thick across it.
export function bentBar(points2d, w = 0.014, t = 0.008) {
  const path = points2d.map((p) => new THREE.Vector3(p[0], p[1], 0));
  const prof = [[-w / 2, -t / 2], [w / 2, -t / 2], [w / 2, t / 2], [-w / 2, t / 2], [-w / 2, -t / 2]];
  return sweep(prof, path, { up: new THREE.Vector3(0, 0, 1), caps: true, smooth: 10 });
}

// Smooth points along a Catmull-Rom curve through control points (2D), for bars and stems.
export function curve2d(ctrl, n = 12) {
  const c = new THREE.SplineCurve(ctrl.map((p) => new THREE.Vector2(p[0], p[1])));
  return c.getPoints(n).map((v) => [v.x, v.y]);
}

// Box projection UVs for a small piece (so an instanced prop is textured like the walls are).
export function boxUV(g, scale = 1) {
  const p = g.attributes.position.array, n = p.length / 3, uv = new Float32Array(n * 2), s = 1 / scale;
  for (let t = 0; t < n; t += 3) {
    const i = t * 3;
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    const ax = Math.abs(uy * vz - uz * vy), ay = Math.abs(uz * vx - ux * vz), az = Math.abs(ux * vy - uy * vx);
    for (let k = 0; k < 3; k++) {
      const q = (t + k) * 3, o = (t + k) * 2;
      if (ay >= ax && ay >= az) { uv[o] = p[q] * s; uv[o + 1] = p[q + 2] * s; } else if (ax >= az) { uv[o] = p[q + 2] * s; uv[o + 1] = p[q + 1] * s; } else { uv[o] = p[q] * s; uv[o + 1] = p[q + 1] * s; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// Recompute normals so shared corners are smoothed (for organic shapes like bosses and petals).
export function smoothNormals(g) {
  const p = g.attributes.position.array, n = p.length / 3, key = (i) => `${Math.round(p[i * 3] * 1e4)},${Math.round(p[i * 3 + 1] * 1e4)},${Math.round(p[i * 3 + 2] * 1e4)}`;
  const acc = new Map(), fn = new Float32Array(n * 3);
  for (let t = 0; t < n; t += 3) {
    _a.fromArray(p, t * 3); _b.fromArray(p, t * 3 + 3); _c.fromArray(p, t * 3 + 6);
    _b.sub(_a); _c.sub(_a); _n.crossVectors(_b, _c);
    for (let k = 0; k < 3; k++) { const kk = key(t + k); const v = acc.get(kk) || [0, 0, 0]; v[0] += _n.x; v[1] += _n.y; v[2] += _n.z; acc.set(kk, v); }
  }
  for (let i = 0; i < n; i++) { const v = acc.get(key(i)), l = Math.hypot(v[0], v[1], v[2]) || 1; fn[i * 3] = v[0] / l; fn[i * 3 + 1] = v[1] / l; fn[i * 3 + 2] = v[2] / l; }
  g.setAttribute('normal', new THREE.BufferAttribute(fn, 3));
  return g;
}

// Glue geometries (each non-indexed or indexed) into one. Attributes: position, normal, uv.
export function merge(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of parts) { if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) boxUV(g); }
  const cat = (name, size) => { let n = 0; for (const g of parts) n += g.attributes[name].count * size; const out = new Float32Array(n); let o = 0; for (const g of parts) { out.set(g.attributes[name].array.subarray(0, g.attributes[name].count * size), o); o += g.attributes[name].count * size; } return new THREE.BufferAttribute(out, size); };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', cat('position', 3)); g.setAttribute('normal', cat('normal', 3)); g.setAttribute('uv', cat('uv', 2));
  return g;
}

// Place a geometry: scale, rotate (Euler, radians), move. Returns a new geometry.
export function placed(g, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])), new THREE.Vector3(...scale));
  return g.clone().applyMatrix4(m);
}

// Points along an arch's curve (in a wall's 2D drawing: s along the wall, y up). A round arch
// has rise = half the width; a lower rise gives a flatter "basket-handle" arch (half an ellipse).
export function archPoints(c, spring, halfW, rise, n = 20, from = Math.PI, to = 0) {
  const out = [];
  for (let i = 0; i <= n; i++) { const a = from + ((to - from) * i) / n; out.push([c + Math.cos(a) * halfW, spring + Math.sin(a) * rise]); }
  return out;
}
