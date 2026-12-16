// The salvage company's van, parked on the square beside the Great Hall's perron (docs/dive.md:
// "The company's van is parked in the square. You unload the scuba kit and set up the first air
// station."). A tired 1970s panel van in faded grey-green, its back doors flung open toward the
// north door: dive cylinders strapped in a rack, crates, a petrol compressor and a coiled hose
// already on the paving, a wetsuit over one door. Beside it, on the paving, a yellow spray-painted
// cross marks where the first air station goes (T.van.station1; bookmark `airStation1`).
//
// The van is the player's base for the first dive, so it is detailed at eye level: every crate
// and cylinder at real size. All of it is built with the kit's buckets (one draw call per
// material), the cylinders and crates as instances.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { lathe, merge } from '../kit/geom.js';
import { groundAt, sign } from './town.square.js';
import { ModelSet, isLoaded } from '../kit/models.js';

// The real van: a model made from one photograph of a real panel van (assets/SOURCES.md), loaded
// with the street's cars before the town is built (src/main.js). Where it is not loaded (the Node
// tests), the van is built from the kit as before, its back doors open and the load inside.
const REAL = 'car_van_t4', REAL_LEN = 4.71;

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const at = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), v3(1, 1, 1));

export function buildVan(b) {
  const V = T.van, X1 = V.x1, zN = V.z0, zS = V.z1, zc = (zN + zS) / 2, W = zS - zN;
  const g = groundAt((V.x0 + V.x1) / 2, zc);
  const X = (u) => X1 - u;                   // u: metres forward from the back doors (the van faces west)
  const SILL = 0.6, FLOOR = 0.7, ROOF = 2.24, CARGO = 3.85, NOSE = 4.8;

  const real = isLoaded(REAL);
  if (real) {
    // nose west, its back bumper where the kit van's back doors were; the gear stands behind it
    const set = new ModelSet({ name: 'van' });
    set.add(REAL, X(REAL_LEN / 2 + 0.03), g, zc, { rotY: -Math.PI / 2 });
    set.addTo(b);
    b.solid(X(REAL_LEN + 0.03), g, zN, X(0.03), g + 1.95, zS);
    // the company's name on both sides, on the flat panel behind the cab door
    sign(b, 'company', [X(1.75), g + 1.33, zN - 0.012], [0, 0, -1], 2.3, 0.43);
    sign(b, 'company', [X(1.75), g + 1.33, zS + 0.012], [0, 0, 1], 2.3, 0.43);
  }
  if (!real) {
  // ---- the body ----------------------------------------------------------------------------
  // the cargo box: floor, sides, roof, the bulkhead behind the cab; hollow so you see in at the back
  b.box(X(CARGO), g + SILL, zN + 0.04, X(0), g + FLOOR - 0.03, zS - 0.04, 'ironBlack', { bevel: 0 });
  b.box(X(CARGO - 0.05), g + FLOOR - 0.03, zN + 0.04, X(0.02), g + FLOOR, zS - 0.04, 'boards', { bevel: 0 });
  for (const [z0, z1] of [[zN, zN + 0.04], [zS - 0.04, zS]]) {
    b.box(X(CARGO), g + SILL, z0, X(0.07), g + ROOF - 0.04, z1, 'vanPaint', { bevel: 0 });
    // pressed ribs along the side, the way cheap vans were stiffened (the paint wears off them first)
    const out = z0 < zc ? -1 : 1, zr = out < 0 ? z0 - 0.012 : z1;
    for (const y of [0.85, 1.0, 1.15, 1.3]) b.box(X(CARGO - 0.1), g + y, zr, X(0.25), g + y + 0.035, zr + 0.012, 'vanPaint', { bevel: 0, collide: false });
    b.box(X(CARGO), g + 1.62, zr, X(0.07), g + 1.66, zr + 0.012, 'vanPaint', { bevel: 0, collide: false });
  }
  b.box(X(CARGO), g + ROOF - 0.04, zN - 0.01, X(0), g + ROOF, zS + 0.01, 'vanPaint', { bevel: 0.03 });
  for (let u = 0.6; u < CARGO; u += 0.8) b.box(X(u + 0.04), g + ROOF, zN + 0.05, X(u), g + ROOF + 0.025, zS - 0.05, 'vanPaint', { bevel: 0, collide: false });
  b.box(X(CARGO), g + FLOOR, zN + 0.04, X(CARGO - 0.04), g + ROOF - 0.04, zS - 0.04, 'vanPaint', { bevel: 0 });
  // the back frame: corner posts, the header over the doors, the step and bumper, the lamps
  for (const [z0, z1] of [[zN, zN + 0.07], [zS - 0.07, zS]]) b.box(X(0.07), g + SILL, z0, X(0), g + ROOF, z1, 'vanPaint', { bevel: 0.01 });
  b.box(X(0.07), g + 2.06, zN, X(0), g + ROOF, zS, 'vanPaint', { bevel: 0.01 });
  b.box(X(0.02), g + 0.36, zN + 0.05, X(-0.07), g + 0.5, zS - 0.05, 'zinc', { bevel: 0.015 });
  b.box(X(0.05), g + 0.48, zc - 0.45, X(-0.16), g + 0.52, zc + 0.45, 'ironBlack', { bevel: 0, collide: true });   // the step
  for (const z of [zN + 0.12, zS - 0.12]) b.box(X(0.0), g + 0.72, z - 0.05, X(-0.03), g + 0.92, z + 0.05, 'tailRed', { bevel: 0.01, collide: false });
  // the chassis between the wheels: rails, the spare wheel's cradle, the exhaust
  b.box(X(4.3), g + 0.3, zN + 0.3, X(0.15), g + SILL, zS - 0.3, 'voidDark', { bevel: 0, collide: false });
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8).rotateZ(Math.PI / 2).translate(X(-0.1), g + 0.3, zS - 0.35), 'ironBlack', { collide: false });

  // the cab: a side profile pulled across the van's width (bonnet, sloped windscreen, roof)
  const P = [[CARGO, SILL], [NOSE, SILL], [NOSE + 0.02, 0.95], [NOSE - 0.04, 1.18], [4.47, 1.3], [4.12, 2.16], [CARGO + 0.1, ROOF], [CARGO, ROOF]];
  const shape = new THREE.Shape(P.map(([u, y]) => new THREE.Vector2(-u, y)));
  const cab = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 4 });
  b.add(cab.translate(X1, g, zN), 'vanPaint', { uv: 'box', collide: false });
  b.solid(X(NOSE), g + SILL, zN, X(CARGO), g + ROOF, zS);
  // its windows: dark inside, glass over it (the cab's inside is never seen closer than a window)
  // (a quad of four corners, set just off the body along n and wound to face that way)
  const quad = (pts, n, mat) => {
    const p = pts.map(([x, y, z]) => v3(x, y, z).addScaledVector(n, 0.035 + (mat === 'glass' ? 0.004 : 0)));
    const f = new THREE.Vector3().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0])).dot(n) > 0;
    const tri = f ? [p[0], p[1], p[2], p[0], p[2], p[3]] : [p[0], p[2], p[1], p[0], p[3], p[2]];
    const geo = new THREE.BufferGeometry().setFromPoints(tri); geo.computeVertexNormals();
    b.add(geo, mat, { collide: false, shadow: false, proxy: false });
  };
  // the windscreen lies on the cab's slope, from (4.12, 2.16) down to (4.47, 1.3): it faces forward and up
  const wn = v3(-(2.16 - 1.3), 4.47 - 4.12, 0).normalize();
  const ws = [[X(4.45), g + 1.34, zS - 0.1], [X(4.45), g + 1.34, zN + 0.1], [X(4.15), g + 2.1, zN + 0.1], [X(4.15), g + 2.1, zS - 0.1]];
  for (const m of ['voidDark', 'glass']) quad(ws, wn, m);
  for (const [z, s] of [[zN, -1], [zS, 1]]) {
    const side = [[X(CARGO + 0.08), g + 1.36, z], [X(4.36), g + 1.36, z], [X(4.12), g + 2.04, z], [X(CARGO + 0.08), g + 2.04, z]];
    for (const m of ['voidDark', 'glass']) quad(side, v3(0, 0, s), m);
    // the door's seam and handle, the mirror on its arm
    b.box(X(CARGO + 0.06), g + SILL + 0.05, z - 0.004 * -s, X(CARGO + 0.075), g + 2.05, z + s * 0.035, 'voidDark', { bevel: 0, collide: false });
    b.box(X(CARGO + 0.2), g + 1.22, z + s * 0.03, X(CARGO + 0.32), g + 1.25, z + s * 0.055, 'zinc', { bevel: 0, collide: false });
    b.add(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6).rotateX(Math.PI / 2).translate(X(4.3), g + 1.45, z + s * 0.12), 'ironBlack', { collide: false });
    b.box(X(4.33), g + 1.4, z + s * 0.2, X(4.27), g + 1.6, z + s * 0.32, 'ironBlack', { bevel: 0.01, collide: false });
  }
  // the face: grille, round headlamps in chrome rings, the bumper
  b.box(X(NOSE + 0.01), g + 0.62, zc - 0.42, X(NOSE + 0.06), g + 1.02, zc + 0.42, 'voidDark', { bevel: 0, collide: false });
  for (let k = 0; k < 7; k++) b.box(X(NOSE + 0.04), g + 0.64 + k * 0.055, zc - 0.4, X(NOSE + 0.075), g + 0.66 + k * 0.055, zc + 0.4, 'zinc', { bevel: 0, collide: false });
  for (const z of [zN + 0.3, zS - 0.3]) {
    b.add(new THREE.TorusGeometry(0.095, 0.018, 6, 20).rotateY(Math.PI / 2).translate(X(NOSE + 0.04), g + 0.88, z), 'zinc', { collide: false });
    b.add(new THREE.CircleGeometry(0.09, 20).rotateY(-Math.PI / 2).translate(X(NOSE + 0.035), g + 0.88, z), 'glass', { collide: false, shadow: false });
  }
  b.box(X(NOSE + 0.02), g + 0.38, zN + 0.02, X(NOSE + 0.12), g + 0.52, zS - 0.02, 'zinc', { bevel: 0.02, collide: false });
  // the wheels: worn tyres, pressed-steel rims; the van has stood here since the morning
  const tyre = b.cached('vTyre', () => lathe([[0.2, -0.1], [0.31, -0.105], [0.335, -0.07], [0.335, 0.07], [0.31, 0.105], [0.2, 0.1]], 22).rotateX(Math.PI / 2));
  const rim = b.cached('vRim', () => lathe([[0.2, 0.1], [0.17, 0.11], [0.08, 0.12], [0.05, 0.14], [0, 0.14]], 16).rotateX(Math.PI / 2));
  for (const u of [0.75, 4.15]) for (const [z, s] of [[zN + 0.12, -1], [zS - 0.12, 1]]) {
    const yW = groundAt(X(u), z) + 0.335;
    const m = at(X(u), yW, z, s < 0 ? Math.PI : 0);
    b.inst(tyre, 'rubber', m); b.inst(rim, 'vanPaint', m, { shadow: false });
  }
  // the company's name, painted on both sides (cracked lettering, sign picture 'company')
  sign(b, 'company', [X(1.95), g + 1.95, zN - 0.014], [0, 0, -1], 3.2, 0.6);
  sign(b, 'company', [X(1.95), g + 1.95, zS + 0.014], [0, 0, 1], 3.2, 0.6);

  // ---- the back doors, flung open --------------------------------------------------------
  // Each 0.93 m leaf turns 105 degrees on hinges at the corner posts and stands out behind the van.
  const DW = W / 2 - 0.04, DH = ROOF - 0.12 - SILL, open = 105 * Math.PI / 180;
  for (const [zh, s] of [[zN + 0.02, 1], [zS - 0.02, -1]]) {
    // the leaf's direction from its hinge: closed it points across the van (s), open it swings out
    const d = v3(Math.sin(open), 0, s * Math.cos(open)), r = Math.atan2(-d.z, d.x);
    const c = v3(X(0), 0, zh).addScaledVector(d, DW / 2);
    b.obox(c.x, g + SILL + DH / 2 + 0.04, c.z, DW, DH, 0.04, r, 'vanPaint', { bevel: 0.01 });
    // window in its upper third (dark behind glass), the handle on the inner edge
    const n = v3(-d.z, 0, d.x).multiplyScalar(s < 0 ? -1 : 1);
    for (const side of [-1, 1]) {
      const wc = c.clone().addScaledVector(n, side * 0.024);
      b.obox(wc.x, g + SILL + DH - 0.32, wc.z, DW - 0.24, 0.42, 0.004, r, side > 0 ? 'glass' : 'voidDark', { collide: false, shadow: false, bevel: 0 });
    }
    const hc = v3(X(0), 0, zh).addScaledVector(d, DW - 0.1);
    b.obox(hc.x, g + 1.2, hc.z, 0.04, 0.16, 0.07, r, 'zinc', { collide: false, bevel: 0.005 });
  }
  // the wetsuit, hung over the top of the south door to dry
  {
    const d = v3(Math.sin(open), 0, -Math.cos(open)), r = Math.atan2(-d.z, d.x);
    const c = v3(X(0), 0, zS - 0.02).addScaledVector(d, 0.5);
    b.obox(c.x, g + ROOF - 0.55, c.z + 0.035, 0.42, 1.0, 0.03, r, 'rubber', { collide: false, bevel: 0.01 });
    b.obox(c.x, g + ROOF - 0.55, c.z - 0.035, 0.42, 0.7, 0.03, r, 'rubber', { collide: false, bevel: 0.01 });
    b.obox(c.x, g + ROOF - 0.08, c.z, 0.44, 0.06, 0.1, r, 'rubber', { collide: false, bevel: 0.02 });
  }

  }

  // ---- the load -----------------------------------------------------------------------------
  // dive cylinders: 12-litre steel, yellow paint, a black boot, a chrome valve; strapped upright in
  // a rack along the north side, and two already out on the paving
  const tank = b.cached('vTank', () => lathe([[0, 0], [0.09, 0.0], [0.092, 0.02], [0.092, 0.58], [0.08, 0.64], [0.05, 0.67], [0.025, 0.69], [0.025, 0.72], [0, 0.72]], 16));
  const boot = b.cached('vBoot', () => new THREE.CylinderGeometry(0.098, 0.1, 0.12, 16, 1, true).translate(0, 0.06, 0));
  const valve = b.cached('vValve', () => new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8).rotateZ(Math.PI / 2).translate(0, 0.74, 0));
  const putTank = (m) => { b.inst(tank, 'tankYellow', m); b.inst(boot, 'rubber', m, { shadow: false }); b.inst(valve, 'zinc', m, { shadow: false }); };
  if (real) {
    // the real van's doors are shut: the five cylinders stand in a row against its back bumper
    for (let k = 0; k < 5; k++) putTank(at(X(-0.16), g, zc - 0.42 + k * 0.21, k * 0.7));
    b.box(X(-0.05), g + 0.42, zc - 0.55, X(-0.27), g + 0.46, zc + 0.55, 'ironBlack', { bevel: 0, collide: false });       // the rack's bar
    b.solid(X(-0.04), g, zc - 0.55, X(-0.28), g + 0.8, zc + 0.55);
  } else {
    for (let k = 0; k < 5; k++) putTank(at(X(0.45 + k * 0.21), g + FLOOR, zN + 0.16, k * 0.7));
    b.box(X(1.4), g + FLOOR + 0.42, zN + 0.04, X(0.32), g + FLOOR + 0.46, zN + 0.27, 'ironBlack', { bevel: 0, collide: false });   // the rack's bar
    b.solid(X(1.4), g + FLOOR, zN + 0.04, X(0.32), g + FLOOR + 0.8, zN + 0.28);
  }
  putTank(at(X(-1.8), g + 0.1, zc + 0.1, Math.PI / 2 + 0.2, 0, Math.PI / 2 - 0.02));             // lying on the paving
  putTank(at(X(-0.95), g, zc + 0.45, 1.1));
  // crates: plank boxes with rope handles (instances of one crate); some inside, some unloaded
  const crate = b.cached('vCrate', () => new THREE.BoxGeometry(0.62, 0.42, 0.42).translate(0, 0.21, 0));
  const crates = [[X(2.2), g + FLOOR, zc + 0.35, 0.05], [X(2.85), g + FLOOR, zc + 0.35, -0.04], [X(2.5), g + FLOOR + 0.42, zc + 0.33, 0.1],
    [X(2.6), g + FLOOR, zN + 0.35, 1.57], [X(-0.9), g, zN + 0.25, 0.25], [X(-1.35), g, zN + 0.7, -0.2], [X(-1.1), g + 0.42, zN + 0.45, 0.05]]
    .filter(([x]) => !real || x > X1);          // (the four inside the kit van stay in the real one, out of sight)
  for (const [x, y, z, r] of crates) {
    b.inst(crate, 'boards', at(x, y, z, r));
    const q = new THREE.Vector3(0.31, 0, 0.21).applyAxisAngle(v3(0, 1, 0), r);
    b.solid(x - Math.abs(q.x) - 0.02, y, z - Math.abs(q.z) - 0.02, x + Math.abs(q.x) + 0.02, y + 0.42, z + Math.abs(q.z) + 0.02);
  }
  // the battens round each crate's edges (darker, oiled): one instance set over all of them
  const batten = b.cached('vBatten', () => {
    const p = [];
    for (const y of [0.03, 0.39]) for (const z of [-0.2, 0.2]) p.push(new THREE.BoxGeometry(0.64, 0.05, 0.03).translate(0, y, z));
    for (const x of [-0.3, 0.3]) for (const z of [-0.2, 0.2]) p.push(new THREE.BoxGeometry(0.03, 0.42, 0.03).translate(x, 0.21, z));
    return merge(p);
  });
  for (const [x, y, z, r] of crates) b.inst(batten, 'ironBlack', at(x, y, z, r), { shadow: false });
  // fins and a mask on the unloaded crates, a coil of yellow air hose on the paving
  const fin = b.cached('vFin', () => new THREE.BoxGeometry(0.62, 0.012, 0.21).translate(0.1, 0, 0));
  b.inst(fin, 'tankYellow', at(X(-1.1), g + 0.855, zN + 0.38, 0.4));
  b.inst(fin, 'tankYellow', at(X(-1.12), g + 0.868, zN + 0.55, 0.25, 0, 0.04));
  b.add(new THREE.TorusGeometry(0.075, 0.025, 6, 14).scale(1.4, 1, 1).rotateX(Math.PI / 2).translate(X(-0.88), g + 0.445, zN + 0.2), 'rubber', { collide: false });
  b.add(new THREE.BoxGeometry(0.2, 0.06, 0.08).translate(X(-0.88), g + 0.46, zN + 0.2), 'glass', { collide: false, shadow: false });
  for (let k = 0; k < 6; k++) {
    const ring = new THREE.TorusGeometry(0.34 - k * 0.018, 0.016, 5, 28).rotateX(Math.PI / 2).translate(V.station1.pos[0] - 1.0, g + 0.016 + k * 0.03, V.station1.pos[2] + 0.55);
    b.add(ring, 'tankYellow', { collide: false, shadow: k === 5 });
  }
  // the petrol compressor that fills the cylinders: a red motor on a frame, its own small wheels
  {
    const [sx, , sz] = V.station1.pos, cx = sx - 1.05, cz = sz - 0.4;
    b.box(cx - 0.4, g + 0.12, cz - 0.25, cx + 0.4, g + 0.16, cz + 0.25, 'ironBlack', { bevel: 0 });
    for (const [x, z] of [[-0.38, -0.23], [0.38, -0.23], [-0.38, 0.23], [0.38, 0.23]]) b.box(cx + x - 0.02, g + 0.12, cz + z - 0.02, cx + x + 0.02, g + 0.75, cz + z + 0.02, 'ironBlack', { bevel: 0, collide: false });
    b.box(cx - 0.4, g + 0.73, cz - 0.25, cx + 0.4, g + 0.77, cz + 0.25, 'ironBlack', { bevel: 0, collide: false });
    b.add(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 18).rotateZ(Math.PI / 2).translate(cx - 0.08, g + 0.36, cz), 'tailRed', { collide: false });
    b.box(cx + 0.12, g + 0.16, cz - 0.16, cx + 0.36, g + 0.5, cz + 0.16, 'ironBlack', { collide: false });
    b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12).translate(cx + 0.24, g + 0.62, cz), 'zinc', { collide: false });
    for (const z of [cz - 0.27, cz + 0.27]) b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).rotateX(Math.PI / 2).translate(cx - 0.42, g + 0.1, z), 'rubber', { collide: false });
    b.solid(cx - 0.45, g, cz - 0.3, cx + 0.42, g + 0.78, cz + 0.3);
  }
  // the spot for the first air station: a yellow spray-painted cross and a ring, on the setts by
  // the van's open doors (the station itself is set up there during play)
  {
    const [sx, , sz] = V.station1.pos, y = groundAt(sx, sz) + 0.004;
    for (const r of [0.6, -0.6]) b.add(new THREE.PlaneGeometry(0.9, 0.07).rotateX(-Math.PI / 2).rotateY(r).translate(sx, y, sz), 'tankYellow', { collide: false, shadow: false, proxy: false });
    b.add(new THREE.RingGeometry(0.52, 0.58, 40).rotateX(-Math.PI / 2).translate(sx, y, sz), 'tankYellow', { collide: false, shadow: false, proxy: false });
  }
  // oil under the engine, tyre dust, and the van's long shadow of grime on the setts
  b.decal([X(4.2), g, zc], [0, 1, 0], 1.4, 1.1, [0, 1], { rot: 0.3 });
  b.decal([X(-0.9), g, zc - 0.2], [0, 1, 0], 1.6, 1.2, [1, 0], { rot: 1.4 });
}
