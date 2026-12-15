// leaves.js: a few dead leaves that blew in through broken panes and now drift on the pool.
// They turn slowly, nudge along on a faint draft, ride up and down on passing ripples, and
// when the pool is drained they settle on the tiles where the water left them.
// All of them are one instanced mesh: one draw call however many leaves there are.
import * as THREE from 'three';
import { patchStandard } from '../materials.js';
import { rng } from '../../util.js';
import { floorAt, isEmpty } from './bodies.js';

// One leaf, 1 m long and 0.5 m wide (each instance is scaled down): a pointed oval, folded
// a little along its middle vein and curled up at the tip, the way dry leaves float.
function leafGeometry() {
  const P = [], ring = 10;
  const outline = [];
  for (let i = 0; i <= ring; i++) {
    const t = i / ring, x = -0.5 + t;
    const w = 0.25 * Math.sin(Math.PI * Math.pow(t, 0.8)) * (1 - 0.25 * t);
    outline.push([x, w]);
  }
  const yAt = (x, z) => 0.12 * Math.abs(z) + 0.2 * Math.max(0, x) ** 2;   // fold + curled tip
  const v = (x, z) => [x, yAt(x, z), z];
  for (let i = 0; i < ring; i++) {
    const [xa, wa] = outline[i], [xb, wb] = outline[i + 1];
    for (const s of [1, -1]) {
      const a = v(xa, 0), b = v(xb, 0), c = v(xb, s * wb), d = v(xa, s * wa);
      const tris = s > 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
      for (const p of tris) { P.push(...p); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

export class Leaves {
  constructor(body, count, seed = 3) {
    this.body = body;
    // Soaked leaves are dark and have a soft sheen (a film of water on them), not papery.
    const mat = patchStandard(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, side: THREE.DoubleSide }));
    mat.name = 'leavesFloating';
    this.mesh = new THREE.InstancedMesh(leafGeometry(), mat, count);
    this.mesh.name = 'water-leaves:' + body.id;
    // Layer 3 ("small things"): drawn in the main pass, where the sun, the fill light and the
    // bounce-light grid live (three.js only lights a thing with lights on the layers being
    // drawn), and seen by the pool's mirror. They float just above the surface, so the water,
    // drawn afterwards, stays behind them; the bounce-light photos leave layer 3 out.
    this.mesh.layers.set(3);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    const R = rng(seed), b = body;
    // Linear colors (what the shader works in): soaked, rotting browns, from dark to the odd
    // ochre one that fell recently, and one gone olive. Warmer and brighter than they look:
    // the pool lies in the bluish shade of the glass roof and the hall's haze lies over them,
    // and next to green water a dull red-brown reads as pink.
    // In sRGB these are #765929, #654d24, #4d3e1f, #866c30, #5d5729.
    const palette = [[0.18, 0.1, 0.022], [0.13, 0.075, 0.018], [0.075, 0.048, 0.014], [0.24, 0.15, 0.03], [0.11, 0.095, 0.022]];
    this.items = [];
    for (let i = 0; i < count; i++) {
      // A few clumps (leaves gather where the draft is slack), the rest scattered.
      const clump = R() < 0.5;
      const x = clump ? (R() < 0.5 ? b.x0 + 1.2 : b.x1 - 1.6) + (R() - 0.5) * 1.6 : b.x0 + 0.4 + R() * (b.x1 - b.x0 - 0.8);
      const z = clump ? b.z0 + 3 + R() * 5 : b.z0 + 0.4 + R() * (b.z1 - b.z0 - 0.8);
      const narrow = R() < 0.3;
      const len = narrow ? 0.24 + R() * 0.14 : 0.11 + R() * 0.09;   // plane-tree leaves and bits of palm frond
      this.items.push({ x, z, vx: 0, vz: 0, a: R() * Math.PI * 2, va: (R() - 0.5) * 0.08, len, wid: narrow ? len * 0.32 : len * (0.7 + R() * 0.4), ph: R() * 10, y: b.level });
      const c = palette[Math.floor(R() * palette.length)], k = 0.8 + R() * 0.4;
      this.mesh.setColorAt(i, new THREE.Color(c[0] * k, c[1] * k, c[2] * k));
    }
    this.mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
  }

  // waves(x, z, t) -> [height, slope x, slope z] of the ripples at a point (see water.js; the
  // array is reused on every call, so it is read at once and not kept).
  update(dt, time, waves) {
    const b = this.body, afloat = !isEmpty(b);
    for (let i = 0; i < this.items.length; i++) {
      const L = this.items[i];
      const fy = floorAt(b, L.x, L.z) + 0.004;
      const floating = afloat && b.level > fy + 0.01;
      let tx = 0, tz = 0;
      if (floating) {
        // A draft too faint to feel: a slowly turning flow field, plus the pool's current.
        const fx = 0.012 * Math.sin(time * 0.07 + L.z * 0.35 + L.ph) + 0.006 * Math.sin(time * 0.13 + L.x * 0.9) + b.current[0];
        const fz = 0.010 * Math.cos(time * 0.05 + L.x * 0.4 + L.ph * 0.7) + 0.005 * Math.sin(time * 0.11 + L.z * 0.8) + b.current[1];
        const w = waves(L.x, L.z, time);
        // ripples push floating things outward a little (and tilt them)
        L.vx += ((fx - w[1] * 0.25) - L.vx) * Math.min(1, dt * 0.6);
        L.vz += ((fz - w[2] * 0.25) - L.vz) * Math.min(1, dt * 0.6);
        L.x += L.vx * dt; L.z += L.vz * dt;
        // the pool walls: bounce softly back inward
        const m = 0.12;
        if (L.x < b.x0 + m) { L.x = b.x0 + m; L.vx = Math.abs(L.vx) * 0.3; }
        if (L.x > b.x1 - m) { L.x = b.x1 - m; L.vx = -Math.abs(L.vx) * 0.3; }
        if (L.z < b.z0 + m) { L.z = b.z0 + m; L.vz = Math.abs(L.vz) * 0.3; }
        if (L.z > b.z1 - m) { L.z = b.z1 - m; L.vz = -Math.abs(L.vz) * 0.3; }
        L.a += (L.va + w[1] * 0.05) * dt;
        L.y = b.level + 0.006 + w[0];
        tx = w[1]; tz = w[2];
        // where the floor rises out of the water (the shallow end) the leaf runs aground
        const ny = floorAt(b, L.x, L.z) + 0.004;
        if (ny > L.y) L.y = ny;
      } else L.y = fy;
      this._e.set(Math.atan(tz) * 0.8, L.a, -Math.atan(tx) * 0.8);
      this._q.setFromEuler(this._e);
      this._s.set(L.len, L.len, L.wid * 2);
      this._p.set(L.x, L.y, L.z);
      this._m.compose(this._p, this._q, this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
