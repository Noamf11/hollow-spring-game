// Building parts the Kursaal's front of house needs and the kit does not have yet: stair flights
// with closed strings (solid ones standing on the floor, and "flying" ones with a sloping soffit
// you can walk under), a classical balustrade of turned balusters, relief plaques set on a wall,
// and the oriented-box and solid helpers they share.
import * as THREE from 'three';
import { lathe, boxUV } from '../kit/geom.js';
import { boxArrays, surfaceArea } from '../kit/builder.js';
import { reliefGeometry } from './kursaal.front.relief.js';

const DIRS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

// An invisible solid made of any 8 corners (a sloping slab): corners as [x, y, z], the bottom
// four then the top four, each four going round. Used for ramps you walk on and soffits you
// bump your head on.
export function solidHex(b, c) {
  const T = [];
  const q = (i, j, k, l) => T.push(...c[i], ...c[j], ...c[k], ...c[i], ...c[k], ...c[l]);
  q(0, 1, 2, 3); q(4, 7, 6, 5); q(0, 4, 5, 1); q(1, 5, 6, 2); q(2, 6, 7, 3); q(3, 7, 4, 0);
  b.col.push(new Float32Array(T));
}

// A flight of steps climbing along `dir` from (x, y, z), the middle of its bottom edge.
//   steps, rise, run, w: count and sizes (m)
//   flying: true = the flight hangs in the air on a sloping soffit (you can walk under it);
//           false = a solid block standing on the floor at y
//   strings: closed strings on both sides (bands that hide the step ends and carry a balustrade)
//   runner: { w, mat } a carpet down the middle, held by brass rods at every riser
// Returns the outline you need for railings: { a: foot [x, y, z], b: top [x, y, z] } of each
// side's string top line, and a helper P(s, off, y) giving world points along the flight.
export function flight(b, { x, y, z, dir, steps, rise, run, w, mat = 'marble', flying = false, strings = true, stringMat = mat, runner = null, soffitMat = 'stuccoCeiling', mouldMat = 'stone', t = 0.28 }) {
  const [fx, fz] = DIRS[dir], rx = -fz, rz = fx;
  const P = (s, off, yy) => [x + fx * s + rx * off, yy, z + fz * s + rz * off];
  const L = steps * run, H = steps * rise;
  const box = (s0, s1, o0, o1, y0, y1, m, opts) => {
    const a = P(s0, o0, y0), c = P(s1, o1, y1);
    b.box(Math.min(a[0], c[0]), y0, Math.min(a[2], c[2]), Math.max(a[0], c[0]), y1, Math.max(a[2], c[2]), m, Object.assign({ collide: false }, opts));
  };
  const sw = strings ? 0.22 : 0;          // string width (taken from the flight's width)
  for (let i = 0; i < steps; i++) {
    const top = y + (i + 1) * rise, s0 = i * run, s1 = (i + 1) * run + 0.02;
    box(s0, s1, -w / 2 + sw, w / 2 - sw, flying ? top - t : y, top, mat, { bevel: 0.01 });
    // the rounded nose of each tread: the line of light that makes a stair read
    box(s0 - 0.03, s0 + 0.03, -w / 2 + sw, w / 2 - sw, top - 0.04, top + 0.004, mat, { bevel: 0.012, shadow: false });
    if (runner) {
      // carpet on the tread and down the riser, and the brass rod in the corner between them
      const rw = runner.w / 2;
      box(s0 + 0.03, s1 - 0.02, -rw, rw, top + 0.004, top + 0.016, runner.mat, { bevel: 0.004, shadow: false });
      box(s0 - 0.012, s0 + 0.03, -rw, rw, top - rise + 0.01, top + 0.016, runner.mat, { bevel: 0.004, shadow: false });
      const rc = P(s0 + 0.035, 0, top + 0.03), ra = P(s0 + 0.035, -rw - 0.04, top + 0.03), rb = P(s0 + 0.035, rw + 0.04, top + 0.03);
      b.shape(new THREE.CylinderGeometry(0.009, 0.009, Math.hypot(rb[0] - ra[0], rb[2] - ra[2]), 6), runner.rod || 'brass58',
        { pos: rc, rot: fx ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], uv: 'keep', proxy: false, shadow: false });
    }
  }
  // strings: a band each side, its top a hand's breadth above the noses, its foot on the floor
  // (solid flight) or the soffit line (flying flight)
  const slope = rise / run, over = 0.16;
  const topAt = (s) => y + Math.max(0, s) * slope + over + rise;
  if (strings) for (const side of [-1, 1]) {
    const o0 = side * (w / 2 - sw), o1 = side * (w / 2);
    const pts = flying
      ? [[0, y - t - 0.02], [L, y + H - t - 0.02], [L, topAt(L)], [0, topAt(0)]]
      : [[0, y], [L, y], [L, topAt(L)], [0, topAt(0)]];
    const shape = new THREE.Shape(pts.map(([s, yy]) => new THREE.Vector2(s, yy)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.abs(o1 - o0), bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 });
    // drawing (s, y, depth) -> world: s along the flight, y up, depth to the right (S x Y is the
    // right-hand side, so the basis stays right-handed and no face turns inside out)
    const S = new THREE.Vector3(fx, 0, fz), Y = new THREE.Vector3(0, 1, 0), R = new THREE.Vector3(rx, 0, rz);
    const start = new THREE.Vector3(x + rx * Math.min(o0, o1), 0, z + rz * Math.min(o0, o1));
    g.applyMatrix4(new THREE.Matrix4().makeBasis(S, Y, R).setPosition(start));
    b.add(g, stringMat, { collide: false, proxy: true });
  }
  if (flying) {
    // the sloping soffit under the flight, plastered, a little inside the strings. It runs
    // through the back corners of the steps' undersides, so none of them pokes through it.
    const c0 = P(0, -w / 2 + 0.01, y - t - 0.01), c1 = P(0, w / 2 - 0.01, y - t - 0.01), c2 = P(L, w / 2 - 0.01, y + H - t - 0.01), c3 = P(L, -w / 2 + 0.01, y + H - t - 0.01);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...c0, ...c2, ...c1, ...c0, ...c3, ...c2], 3));
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) > 0) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) { const tx = p.getX(i + 1), ty = p.getY(i + 1), tz = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, tx, ty, tz); } g.computeVertexNormals(); }
    b.add(g, soffitMat, { collide: false });
    // a moulded border sunk into it, so seen from below it is a panel and not a bare white sheet
    const n = Math.hypot(1, slope), Sd = new THREE.Vector3(fx / n, slope / n, fz / n), R = new THREE.Vector3(rx, 0, rz);
    const Yd = new THREE.Vector3().crossVectors(R, Sd);
    const len = Math.hypot(L, H) - 0.7, mid = L / 2;
    for (const off of [-(w / 2 - 0.4), w / 2 - 0.4]) {
      const m = new THREE.BoxGeometry(len, 0.035, 0.07);
      m.applyMatrix4(new THREE.Matrix4().makeBasis(Sd, Yd, R).setPosition(new THREE.Vector3(...P(mid, off, y + mid * slope - t - 0.025))));
      b.add(m, mouldMat, { collide: false, shadow: false });
    }
    for (const s0 of [0.35 / n, L - 0.35 / n]) {
      const a = P(s0 - 0.035, -(w / 2 - 0.4), 0), c = P(s0 + 0.035, w / 2 - 0.4, 0), yy = y + s0 * slope - t - 0.01;
      b.box(Math.min(a[0], c[0]), yy - 0.035 - 0.02, Math.min(a[2], c[2]), Math.max(a[0], c[0]), yy, Math.max(a[2], c[2]), mouldMat, { collide: false, shadow: false });
    }
  }
  // what you walk on: a ramp the width of the treads (no bump at every step), and below it either
  // the floor (solid flight) or a slab as thick as the flight (flying: you bump your head under it)
  const lo = flying ? (s) => y + s * slope - t : () => y;
  const c = (s, off, yy) => P(s, off, yy);
  solidHex(b, [c(0, -w / 2, lo(0)), c(L, -w / 2, lo(L)), c(L, w / 2, lo(L)), c(0, w / 2, lo(0)), c(0, -w / 2, y), c(L, -w / 2, y + H), c(L, w / 2, y + H), c(0, w / 2, y)]);
  return {
    P, L, H,
    // the string tops, foot to head, for a balustrade standing on them (left = -1, right = +1 going up)
    edge: (side) => [P(0, side * (w / 2 - sw / 2), topAt(0)), P(L, side * (w / 2 - sw / 2), topAt(L))],
  };
}

// ---------------------------------------------------------------- balustrade
// Turned balusters (a vase on a square foot, gilded) between a moulded plinth and a handrail,
// with square posts at the ends of each run. points: [x, y, z] (y = what it stands on; a sloping
// run stands on a stair's string). The balusters stay upright on a slope, as real ones do.
// Solid: an invisible wall the height of the rail, so nobody falls through.
const BAL_H = 0.95, PLINTH = 0.12, RAIL = 0.09;
export function balusterGeometry(h = BAL_H - PLINTH - RAIL, detail = 1) {
  const k = h / 0.74;
  // plainer: the same vase and neck, with the small steps of the foot and the top left out and
  // six sides instead of ten (there are hundreds of them; this is most of the foyer's triangles)
  const prof = detail ? [[0.045, 0], [0.045, 0.04], [0.032, 0.06], [0.03, 0.08], [0.05, 0.17], [0.062, 0.27], [0.055, 0.36], [0.034, 0.46], [0.024, 0.54], [0.03, 0.6], [0.04, 0.64], [0.04, 0.7], [0.046, 0.72], [0.046, 0.74]]
    : [[0.045, 0], [0.03, 0.08], [0.062, 0.27], [0.024, 0.54], [0.046, 0.72], [0.046, 0.74]];   // (60 triangles: the vase, the neck, the cap)
  return lathe(prof.map(([r, y]) => [r, y * k]), detail ? 10 : 6);
}
export function balustrade(b, points, { h = BAL_H, mat = 'giltLeaf', plinthMat = 'marble', pitch = 0.21, posts = true, solid = true } = {}) {
  const geo = b.cached('baluster|' + h + '|' + b.detail, () => balusterGeometry(h - PLINTH - RAIL, b.detail));
  const post = b.cached('balPost|' + h, () => boxUV(new THREE.BoxGeometry(0.2, h + 0.06, 0.2).translate(0, (h + 0.06) / 2, 0).toNonIndexed()));
  const cap = b.cached('balCap', () => boxUV(new THREE.BoxGeometry(0.26, 0.05, 0.26).translate(0, 0.025, 0).toNonIndexed()));
  const hand = [[-0.07, -0.05], [0.07, -0.05], [0.07, -0.02], [0.06, 0.0], [0.05, 0.03], [0.03, 0.045], [0, 0.05], [-0.03, 0.045], [-0.05, 0.03], [-0.06, 0.0], [-0.07, -0.02], [-0.07, -0.05]];
  const plin = [[-0.08, 0], [0.08, 0], [0.08, 0.03], [0.065, 0.05], [0.06, PLINTH], [-0.06, PLINTH], [-0.065, 0.05], [-0.08, 0.03], [-0.08, 0]];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay, az] = points[i], [bx, by, bz] = points[i + 1];
    const len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    // plinth and handrail: profiles pulled along the run (sloping with it)
    const A = new THREE.Vector3(ax, ay, az), B = new THREE.Vector3(bx, by, bz);
    b.sweep(plin, [A, B], plinthMat, { up: new THREE.Vector3(0, 1, 0), caps: true });
    b.sweep(hand, [A.clone().setY(ay + h - 0.05), B.clone().setY(by + h - 0.05)], mat, { up: new THREE.Vector3(0, 1, 0), caps: true });
    // balusters, evenly between the posts
    const inner = len - (posts ? 0.3 : 0.1), n = Math.max(1, Math.round(inner / pitch));
    for (let k = 0; k < n; k++) {
      const t = (posts ? 0.15 : 0.05) / len + ((k + 0.5) / n) * inner / len;
      const px = ax + (bx - ax) * t, py = ay + (by - ay) * t + PLINTH, pz = az + (bz - az) * t;
      b.inst(geo, mat, new THREE.Matrix4().makeTranslation(px, py, pz), { shadow: false });
    }
    if (posts) for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz]]) {
      b.inst(post, plinthMat, new THREE.Matrix4().makeRotationY(Math.atan2(uz, ux)).setPosition(px, py, pz), { shadow: true });
      b.inst(cap, mat, new THREE.Matrix4().makeRotationY(Math.atan2(uz, ux)).setPosition(px, py + h + 0.06, pz), { shadow: false });
    }
    if (solid) {
      const k = boxArrays(-len / 2, 0, -0.07, len / 2, h + 0.08, 0.07, 0).pos, c = ux, s = -uz, cx = (ax + bx) / 2, cz = (az + bz) / 2;
      for (let q = 0; q < k.length; q += 3) { const X = k[q], Z = k[q + 2]; k[q] = X * c + Z * s + cx; k[q + 2] = -X * s + Z * c + cz; k[q + 1] += ay + (X / len + 0.5) * (by - ay); }
      b.col.push(k);
    }
  }
}

// ---------------------------------------------------------------- relief plaques on a wall
// A motif (a height function, see kursaal.front.relief.js) w x h metres, its middle at `pos`,
// facing along the wall's normal `n` ([nx, 0, nz]). The geometry is made once per key and drawn
// as instances. mat: gilt for the raised parts, or the wall's own plaster.
export function plaque(b, key, fn, w, h, pos, n, { mat = 'giltLeaf', depth = null, res = 36, shadow = false, rot = 0 } = {}) {
  let geo = b.cached('relief|' + key + '|' + w + '|' + h, () => reliefGeometry(fn, w, h, { n: res, depth }));
  // Half the grid at low and medium (a quarter of the triangles): a 30 cm medallion seen from the
  // floor keeps its motif, and the foyer's sixty of them were 40 000 triangles of a view. Only for
  // the plaques that stay instances: a big one is merged into the baked walls (builder.js, mergeArea),
  // and changing it would make the baked light belong to other geometry.
  const big = geo && b.lightmap && b.lightmap.mergeArea > 0 && surfaceArea(geo.attributes.position.array) >= b.lightmap.mergeArea;
  if (geo && !b.detail && !big) geo = b.cached('relief|' + key + '|' + w + '|' + h + '|lo', () => reliefGeometry(fn, w, h, { n: Math.max(12, Math.round(res / 2)), depth }));
  if (!geo) return;
  const N = new THREE.Vector3(n[0], n[1] || 0, n[2]).normalize(), up = Math.abs(N.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const X = new THREE.Vector3().crossVectors(up, N).normalize(), Y = new THREE.Vector3().crossVectors(N, X);
  const M = new THREE.Matrix4().makeBasis(X, Y, N).setPosition(pos[0], pos[1], pos[2]);
  if (rot) M.multiply(new THREE.Matrix4().makeRotationZ(rot));
  b.inst(geo, mat, M, { shadow });
}
