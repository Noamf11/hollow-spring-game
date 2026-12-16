// baths.kit.js: small building pieces the baths block uses again and again (its outside in
// baths.js and friends, and the entrance hall). Nothing here knows where the baths stand: every
// number comes in as an argument, the places come from town.layout.js.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { PROFILES } from '../kit/ornament.js';

export const SPLIT = T.cellSplitY;      // below this the `low` cell, above it the `high` one

// A facade wall of the outdoor zone, cut at SPLIT into the two cells. Openings are given with
// their ABSOLUTE bottom y (not the kit's sill above the wall's foot): { c, w, y, h, arch, rise,
// fill, trim }. An opening must lie wholly below or wholly above SPLIT (a window across the cut
// would be built twice, half in each cell).
//   axis 'x': a wall along x at z = at; axis 'z': along z at x = at. t: thickness (centred on at).
//   face: which side is the outside (+1 / -1 along the wall's normal), for the mouldings.
export function facade(b, { axis, at, s0, s1, y0, y1, t, mat, openings = [], face = 1, trimMat = 'bathDress', frame = 'bathIron', trim = true, cells = true, cut = SPLIT }) {
  const lowOps = [], highOps = [];
  const SPLIT_ = cut;
  for (const o of openings) {
    const top = o.y + o.h + (o.arch ? (o.rise ?? o.w / 2) : 0);
    if (!cells || top <= SPLIT_ + 1e-6) lowOps.push(o);
    else if (o.y >= SPLIT_ - 1e-6) highOps.push(o);
    else throw new Error(`facade: an opening at ${o.c} runs across the cell cut at y ${SPLIT_}`);
  }
  const prev = b.region;
  const part = (ya, yb, ops, region) => {
    if (yb <= ya + 1e-6) return;
    if (cells) b.region = region;
    const list = ops.map((o) => {
      const sill = o.y - ya;
      const r = Object.assign({}, o, { sill: sill > 1e-4 ? sill : 0 });
      delete r.y;
      if (trim && r.trim === undefined) r.trim = { faces: [face], mat: trimMat, sill: sill > 1e-4 };
      return r;
    });
    const spec = { y0: ya, y1: yb, t, mat, openings: list, glassOpts: { frame, nx: 1, ny: 2, bar: 0.045 } };
    if (axis === 'x') b.wallX(Object.assign(spec, { z: at, x0: s0, x1: s1 }));
    else b.wallZ(Object.assign(spec, { x: at, z0: s0, z1: s1 }));
  };
  if (cells) { part(y0, Math.min(y1, SPLIT_), lowOps, 'low'); part(Math.max(y0, SPLIT_), y1, highOps, 'high'); }
  else part(y0, y1, lowOps, prev);
  b.region = prev;
}

// The dark of a room behind a window: a quad a little inside the glass, facing out. Rooms the
// player cannot enter (P4 builds them) read as deep and unlit from outside.
export function darkBehind(b, axis, at, c, w, y, h, out, depth = 0.45) {
  const P = (s, yy) => (axis === 'x' ? [s, yy, at - out * depth] : [at - out * depth, yy, s]);
  const a = P(c - w / 2 - 0.2, y - 0.1), d = P(c + w / 2 + 0.2, y + h + 0.1);
  const g = new THREE.PlaneGeometry(1, 1);
  const n = axis === 'x' ? new THREE.Vector3(0, 0, out) : new THREE.Vector3(out, 0, 0);
  g.lookAt(n);
  const sx = axis === 'x' ? Math.abs(d[0] - a[0]) : 1, sz = axis === 'x' ? 1 : Math.abs(d[2] - a[2]);
  g.scale(axis === 'x' ? sx : 1, Math.abs(d[1] - a[1]), axis === 'x' ? 1 : sz);
  g.translate((a[0] + d[0]) / 2, (a[1] + d[1]) / 2, (a[2] + d[2]) / 2);
  b.add(g, 'bathDark', { collide: false, proxy: false, shadow: false });
}

// A stone coping along a wall top: a slab `w` wide whose top is at `top`, from s0 to s1, with a
// drip lip that stands 3 cm proud on the outside. Solid: the rooftop route walks on copings.
export function coping(b, axis, at0, at1, s0, s1, top, { mat = 'bathDress', th = 0.12, lip = 0.03, out = 1 } = {}) {
  const a0 = Math.min(at0, at1) - (out < 0 ? lip : 0), a1 = Math.max(at0, at1) + (out > 0 ? lip : 0);
  if (axis === 'x') b.box(s0, top - th, a0, s1, top, a1, mat, { bevel: 0.015 });
  else b.box(a0, top - th, s0, a1, top, s1, mat, { bevel: 0.015 });
}

// A level moulding run along a face, built with the kit's cornice sweep (decoration only).
export function band(F, s0, s1, y, mat = 'bathDress', profile = PROFILES.string) { F.moulding(profile, s0, s1, y, mat); }

// Lead roll seams on a flat roof: thin rounded rolls every `every` metres, across x or z.
export function leadRolls(b, x0, z0, x1, z1, y, { every = 0.75, along = 'z', mat = 'bathLead', skip = null } = {}) {
  const prof = [[-0.025, 0], [-0.022, 0.022], [-0.012, 0.035], [0, 0.04], [0.012, 0.035], [0.022, 0.022], [0.025, 0]];
  if (along === 'z') {
    for (let x = x0 + every / 2; x < x1; x += every) {
      for (const [za, zb] of runs(z0, z1, skip ? skip.filter((r) => x > r[0] && x < r[2]).map((r) => [r[1], r[3]]) : [])) {
        b.sweep(prof, [new THREE.Vector3(x, y, za), new THREE.Vector3(x, y, zb)], mat, { shadow: false });
      }
    }
  } else {
    for (let z = z0 + every / 2; z < z1; z += every) {
      for (const [xa, xb] of runs(x0, x1, skip ? skip.filter((r) => z > r[1] && z < r[3]).map((r) => [r[0], r[2]]) : [])) {
        b.sweep(prof, [new THREE.Vector3(xa, y, z), new THREE.Vector3(xb, y, z)], mat, { shadow: false });
      }
    }
  }
}
// s0..s1 minus the gaps [[a, b], ...]
export function runs(s0, s1, gaps) {
  const out = []; let s = s0;
  for (const [a, c] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (a > s) out.push([s, Math.min(a, s1)]); s = Math.max(s, c); }
  if (s < s1) out.push([s, s1]);
  return out.filter(([a, c]) => c - a > 0.05);
}
