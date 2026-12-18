// Furniture and decoration that several rooms share. Each function takes the ZoneBuilder `b`
// first and adds its pieces to it.
import * as THREE from 'three';
import { rng } from '../../util.js';

// A potted palm. `dry` = how dead it looks (0 green .. 1 brown).
export function palm(b, x, z, y, { seed = 1, h = 2.0, dry = 0.4, fronds = 10, pot = 'brass' } = {}) {
  const R = rng(seed * 977 + 3);
  b.cyl(x, y, z, 0.42, 0.62, pot, { seg: 16, rTop: 0.52 });
  b.cyl(x, y + 0.56, z, 0.47, 0.05, 'soil', { seg: 16, collide: false });
  b.cyl(x, y + 0.6, z, 0.1, h, 'wood', { seg: 8, rTop: 0.06, collide: false });
  const P = [], N = [];
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + R() * 0.5, L = 1.5 + R() * 0.9, rise = 0.5 + R() * 0.7, droop = 1.1 + R() * 0.9;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, segs = 7;
    const ring = (t) => {
      const d = L * t, hh = y + 0.6 + h + rise * t - droop * t * t, w = 0.26 * Math.pow(Math.sin(Math.PI * Math.min(0.97, t + 0.03)), 0.6);
      return [[x + dx * d + px * w, hh - 0.06, z + dz * d + pz * w], [x + dx * d, hh, z + dz * d], [x + dx * d - px * w, hh - 0.06, z + dz * d - pz * w]];
    };
    for (let s = 0; s < segs; s++) {
      const A = ring(s / segs), B = ring((s + 1) / segs);
      for (const side of [0, 1]) {
        const q = [A[side], A[side + 1], B[side + 1], B[side]];
        for (const [i0, i1, i2] of [[0, 1, 2], [0, 2, 3]]) {
          const p0 = q[i0], p1 = q[i1], p2 = q[i2];
          const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          P.push(...p0, ...p1, ...p2); N.push(nx / l, ny / l, nz / l, nx / l, ny / l, nz / l, nx / l, ny / l, nz / l);
        }
      }
    }
    b.addArrays(new Float32Array(P), new Float32Array(N), R() < dry ? 'leafDry' : 'leaf', null, [1, 1], false);
    P.length = 0; N.length = 0;
  }
}

// A wooden pool lounger on a brass frame, facing angle rot.
export function lounger(b, x, z, y, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  for (const lx of [-0.75, 0.75]) for (const lz of [-0.26, 0.26]) { const p = at(lx, lz); b.obox(p[0], y + 0.16, p[1], 0.05, 0.32, 0.05, rot, 'brass', { collide: false }); }
  b.obox(x, y + 0.34, z, 1.9, 0.05, 0.62, rot, 'wood');
  const p = at(-0.62, 0);
  b.shape(new THREE.BoxGeometry(0.75, 0.05, 0.62), 'wood', { pos: [p[0], y + 0.56, p[1]], rot: [0, rot, -0.6] });
  b.solid(x - 0.3, y, z - 0.3, x + 0.3, y + 0.36, z + 0.3);
}

// A marble bench.
export function bench(b, x, z, y, rot = 0, len = 2.2) {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const lx of [-len / 2 + 0.25, len / 2 - 0.25]) b.obox(x + lx * c, y + 0.21, z - lx * s, 0.22, 0.42, 0.46, rot, 'marble');
  b.obox(x, y + 0.47, z, len, 0.1, 0.56, rot, 'marble', { bevel: 0.02 });
}

// A hanging ring chandelier with small globes. One registered lamp at its center.
// swing: { id, ... } (or true): it hangs free on its rod and swings a little when knocked (heavy:
// see src/physics/hanging.js), its light going with it.
export function chandelier(b, x, y, z, { ring = 1.5, n = 8, drop = 3.2, group = 'main', swing = null } = {}) {
  const globes = [];
  const parts = b.capture(() => {
    b.cyl(x, y - drop, z, 0.02, drop, 'brass', { seg: 5, collide: false });
    b.shape(new THREE.TorusGeometry(ring, 0.045, 8, 40), 'brass', { pos: [x, y - drop, z], rot: [Math.PI / 2, 0, 0], uv: 'keep', uvMul: [ring * 6, 0.3], proxy: false });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; b.shape(new THREE.CylinderGeometry(0.012, 0.012, ring, 5), 'brass', { pos: [x + Math.cos(a) * ring / 2, y - drop, z + Math.sin(a) * ring / 2], rot: [0, -a, Math.PI / 2], uv: 'keep', proxy: false }); }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const m = new THREE.Mesh(b.cached('chandelierGlobe', () => new THREE.SphereGeometry(0.15, 14, 10)), b.mats.lampOff);   // (one shape: drawn together)
      m.position.set(x + Math.cos(a) * ring, y - drop - 0.2, z + Math.sin(a) * ring);
      m.userData.detail = true; b.extras.push(m); globes.push(m);
      b.cyl(m.position.x, y - drop - 0.07, m.position.z, 0.035, 0.07, 'brass', { seg: 8, collide: false });
    }
  });
  const lamp = { pos: new THREE.Vector3(x, y - drop - 0.25, z), mesh: globes[0], meshes: globes, color: new THREE.Color(0xffd29a), power: 90, range: 26, group, on: false, level: 0 };
  b.lamps.push(lamp);
  // a ball meets it at its ring of globes
  if (swing) b.hang(Object.assign({ anchor: [x, y, z], length: drop + 0.15, kind: 'chandelier', parts, mesh: globes, lamps: [lamp], hit: globes.map((m) => [m.position.x, m.position.y + 0.1, m.position.z, 0.24]) }, swing === true ? {} : swing));
}

// Brass pool ladder (two rails and rungs) on a pool edge. side = +1 / -1 for which way it faces along x.
export function poolLadder(b, x, z, deckY, side, depth = 1.6) {
  for (const dz of [-0.25, 0.25]) {
    b.cyl(x - side * 0.25, deckY - depth, z + dz, 0.025, depth + 0.95, 'brass', { seg: 8, collide: false });
    b.shape(new THREE.TorusGeometry(0.2, 0.025, 8, 12, Math.PI), 'brass', { pos: [x - side * 0.05, deckY + 0.95, z + dz], rot: [0, 0, 0], uv: 'keep', proxy: false });
    b.cyl(x + side * 0.15, deckY, z + dz, 0.025, 0.95, 'brass', { seg: 8, collide: false });
  }
  for (let i = 0; i < 5; i++) b.box(x - side * 0.25 - 0.03, deckY - 0.2 - i * 0.3, z - 0.25, x - side * 0.25 + 0.03, deckY - 0.17 - i * 0.3, z + 0.25, 'brass', { collide: false, bevel: 0 });
  // and it can be climbed: out of the pool, or down into it (crouch at its head)
  if (b.ladder) b.ladder({ x: x - side * 0.25, z, y0: deckY - depth, y1: deckY, nx: -side, nz: 0 });
}

// Tiered brass fountain: a stem with bowls that get smaller toward the top.
export function fountain(b, x, y, z) {
  b.cyl(x, y, z, 0.5, 0.35, 'marble', { seg: 16, rTop: 0.4 });
  b.cyl(x, y + 0.35, z, 0.14, 1.0, 'brass', { seg: 12, collide: false });
  b.cyl(x, y + 1.25, z, 0.2, 0.22, 'copper', { seg: 20, rTop: 1.0, collide: false });
  b.cyl(x, y + 1.47, z, 0.1, 0.8, 'brass', { seg: 12, collide: false });
  b.cyl(x, y + 2.2, z, 0.14, 0.18, 'copper', { seg: 20, rTop: 0.6, collide: false });
  b.cyl(x, y + 2.38, z, 0.06, 0.5, 'brass', { seg: 10, collide: false });
  b.sphere(x, y + 2.98, z, 0.16, 'brass');
  b.solid(x - 0.5, y, z - 0.5, x + 0.5, y + 1.5, z + 0.5);
}

// A double door leaf pair filling an opening in a wall along X (axis 'x') or Z ('z'). Static (closed).
export function closedDoor(b, axis, at, c, w, h, y, { mat = 'wood', arch = true } = {}) {
  const P = (s, yy, d) => (axis === 'x' ? [s, yy, at + d] : [at + d, yy, s]);
  const bx = (s0, y0, s1, y1, d0, d1, m, opts) => { const a = P(s0, y0, d0), e = P(s1, y1, d1); b.box(a[0], a[1], a[2], e[0], e[1], e[2], m, opts); };
  bx(c - w / 2, y, c - 0.01, y + h, -0.05, 0.05, mat); bx(c + 0.01, y, c + w / 2, y + h, -0.05, 0.05, mat);
  for (const side of [-1, 1]) for (const [yy, hh] of [[0.25, h * 0.38], [h * 0.38 + 0.4, h * 0.38]]) bx(c + side * 0.12, y + yy, c + side * (w / 2 - 0.12), y + yy + hh, -0.065, 0.065, mat, { collide: false });
  for (const side of [-1, 1]) { bx(c + side * 0.06, y + 1.0, c + side * 0.1, y + 1.3, -0.11, 0.11, 'brass', { collide: false }); }
  if (arch) { const g = new THREE.CircleGeometry(w / 2, 20, 0, Math.PI); const p = P(c, y + h, 0); b.shape(g, mat, { pos: p, rot: [0, axis === 'x' ? 0 : -Math.PI / 2, 0] }); b.shape(g, mat, { pos: p, rot: [0, axis === 'x' ? Math.PI : Math.PI / 2, 0] }); const a = P(c - w / 2, y + h, -0.05), e = P(c + w / 2, y + h + w / 2, 0.05); b.solid(a[0], a[1], a[2], e[0], e[1], e[2]); }
}

// A pair of door leaves standing open: hinged at the jambs on one face of the wall (`depth` from
// the wall's centre line, toward `swing` = +1 / -1 along the wall's normal) and turned `angle`
// radians out of the opening, so the way through is clear. Panelled like closedDoor; an arched
// door keeps its fixed tympanum. The leaves are solid (you can walk into them, not through them).
export function openDoor(b, axis, at, c, w, h, y, { mat = 'wood', swing = 1, depth = 0, angle = 1.48, t = 0.07, arch = true, knob = 'brass' } = {}) {
  const P = (s, d) => (axis === 'x' ? [s, at + d] : [at + d, s]);
  const lw = w / 2 - 0.02;
  for (const side of [-1, 1]) {
    // hinge at the jamb; closed, the leaf would point toward the middle of the opening
    const hs = c + side * (w / 2 - 0.01), hd = depth + swing * (t / 2 + 0.005);
    const ds = -side * Math.cos(angle), dd = swing * Math.sin(angle);
    const [dx, dz] = axis === 'x' ? [ds, dd] : [dd, ds];
    const rot = Math.atan2(-dz, dx);
    const at2 = (k, off = 0) => { const [x, z] = P(hs + ds * k, hd + dd * k); const nx = axis === 'x' ? -dz : -dz, nz = dx; return [x + nx * off * side, z + nz * off * side]; };
    const [cx, cz] = at2(lw / 2);
    b.obox(cx, y + h / 2, cz, lw, h, t, rot, mat, { bevel: 0.008 });
    // raised panels on both faces, and a brass handle near the meeting edge
    for (const [yy, hh] of [[0.25, h * 0.38], [h * 0.38 + 0.4, h * 0.38]]) {
      const [px, pz] = at2(lw / 2);
      b.obox(px, y + yy + hh / 2, pz, lw - 0.24, hh, t + 0.03, rot, mat, { collide: false, bevel: 0.01 });
    }
    const [kx, kz] = at2(lw - 0.1);
    b.obox(kx, y + 1.15, kz, 0.05, 0.3, t + 0.12, rot, knob, { collide: false, bevel: 0.01 });
  }
  if (arch) {
    const g = new THREE.CircleGeometry(w / 2, 20, 0, Math.PI), [px, pz] = P(c, 0);
    b.shape(g, mat, { pos: [px, y + h, pz], rot: [0, axis === 'x' ? 0 : -Math.PI / 2, 0] });
    b.shape(g, mat, { pos: [px, y + h, pz], rot: [0, axis === 'x' ? Math.PI : Math.PI / 2, 0] });
    const a = P(c - w / 2, -0.05), e = P(c + w / 2, 0.05);
    b.solid(Math.min(a[0], e[0]), y + h, Math.min(a[1], e[1]), Math.max(a[0], e[0]), y + h + w / 2, Math.max(a[1], e[1]));
  }
}

// A dead palm frond lying where it fell: a stem with narrow leaflets on both sides, swept
// forward like a feather, the tip curling off the floor. Decoration only (not solid).
export function fallenFrond(b, x, z, y, rot, { len = 1.7, seed = 1, w = 0.3 } = {}) {
  const R = rng(seed * 131 + 7);
  const dx = Math.cos(rot), dz = Math.sin(rot), px = -dz, pz = dx;
  const bend = (R() - 0.5) * 0.5;
  // the stem's centre line, rising toward the tip
  const at = (t) => { const d = len * t, side = bend * t * t; return [x + dx * d + px * side, y + 0.012 + 0.2 * t * t * t, z + dz * d + pz * side]; };
  const P = [], N = [];
  const tri = (p0, p1, p2) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    P.push(...p0, ...p1, ...p2); N.push(nx / l, ny / l, nz / l, nx / l, ny / l, nz / l, nx / l, ny / l, nz / l);
  };
  // stem: a thin strip
  for (let s = 0; s < 6; s++) {
    const a = at(s / 6), c = at((s + 1) / 6), ws = 0.012 * (1 - s / 7);
    const a0 = [a[0] + px * ws, a[1], a[2] + pz * ws], a1 = [a[0] - px * ws, a[1], a[2] - pz * ws], c0 = [c[0] + px * ws, c[1], c[2] + pz * ws], c1 = [c[0] - px * ws, c[1], c[2] - pz * ws];
    tri(a0, a1, c1); tri(a0, c1, c0);
  }
  // leaflets: long narrow blades leaving the stem at a slant, some broken short, a few missing
  const n = 11;
  for (let i = 1; i <= n; i++) {
    const t = 0.12 + (0.84 * i) / n, base = at(t), ll = w * Math.sin(Math.PI * Math.min(0.95, t + 0.08)) * (0.6 + R() * 0.5);
    for (const sd of [-1, 1]) {
      if (R() < 0.12) continue;
      const ang = 0.75 + R() * 0.3, cs = Math.cos(ang), sn = Math.sin(ang) * sd;
      const ex = dx * cs + px * sn, ez = dz * cs + pz * sn, lw = 0.018;
      const tip = [base[0] + ex * ll, base[1] + 0.01 + R() * 0.05, base[2] + ez * ll];
      const b0 = [base[0] - dx * lw, base[1], base[2] - dz * lw], b1 = [base[0] + dx * lw, base[1], base[2] + dz * lw];
      tri(b0, b1, tip);
    }
  }
  b.addArrays(new Float32Array(P), new Float32Array(N), 'leafDry', null, [1, 1], false, false);
}

// Chunks of fallen plaster (and a few of stone) lying round (x, z) on a floor at height y, below
// a hole in a wall. rnd = the zone's seeded dice, so the pile lies the same way on every visit.
// Flat, not solid: you walk over them.
export function rubble(b, rnd, x, z, y, { n = 6, spread = 0.7 } = {}) {
  for (let i = 0; i < n; i++) {
    const sz = 0.05 + rnd() * 0.14;
    b.obox(x + (rnd() - 0.5) * spread * 2, y + 0.012 + sz * 0.1, z + (rnd() - 0.5) * spread * 2, sz, 0.02 + rnd() * 0.03, sz * (0.6 + rnd() * 0.6), rnd() * 6.28, rnd() < 0.7 ? 'plaster' : 'stone', { collide: false, bevel: 0, shadow: false });
  }
}

// Ivy: a leafy card (one of the four of the ivy sheet, see textures/ornate.js, picked by rnd)
// w x h at pos, facing along nrm: hanging in from a broken pane, or flat on a damp wall.
export function ivy(b, rnd, pos, nrm, w, h, rot = 0) {
  b.decal(pos, nrm, w, h, [Math.floor(rnd() * 2), Math.floor(rnd() * 2)], { mat: 'ivy', grid: [0.5, 0.5], lift: 0.03, rot });
}
