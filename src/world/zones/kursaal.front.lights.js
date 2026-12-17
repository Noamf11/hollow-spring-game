// The front of house's lamps: the foyer's crystal chandeliers of 1912 (one of them fell long ago
// and lies smashed on the floor), and the brass wall lights of the 1958 refit. Every lamp is
// registered through b.lamp() with a group ('chandeliers', 'wallLights') and its own id, so the
// lighting system can switch them (src/engine/lamps.js) and a puzzle can name them.
import * as THREE from 'three';
import { lathe, merge, placed, curve2d } from '../kit/geom.js';
import { rng } from '../../util.js';

// ---------------------------------------------------------------- shared shapes
// A cut-glass drop: an eight-sided double cone, longer below (catches the light on every facet).
// (plainer: six facets and no shoulder; a 9 cm drop seen from the floor 4 m below)
const dropGeo = (b) => b.cached('kfDrop|' + b.detail, () => lathe(b.detail ? [[0, -0.07], [0.018, -0.02], [0.02, 0.0], [0.012, 0.018], [0, 0.026]] : [[0, -0.07], [0.02, 0.0], [0, 0.026]], b.detail ? 8 : 6));
// A bead of a crystal swag: a small octahedron.
const beadGeo = (b) => b.cached('kfBead', () => new THREE.OctahedronGeometry(0.014, 0));
// A chain link (alternate links are turned a quarter round).
const linkGeo = (b) => b.cached('kfLink|' + b.detail, () => new THREE.TorusGeometry(0.03, 0.007, b.detail ? 4 : 3, b.detail ? 10 : 6).toNonIndexed());

// Points along a sagging swag between p and q (a parabola), n beads.
function swag(p, q, sag, n) {
  const out = [];
  for (let i = 1; i < n; i++) { const t = i / n; out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t]); }
  return out;
}

// The parts of a chandelier, in its own frame: hanging point at the origin, everything below.
//   metal: brass frame (stem, rings, arms, cups); bulbs: the candle bulbs (they glow); hooks:
//   where crystal hangs: drops [x, y, z] and swags (lists of bead positions)
function chandelierParts(R = 0.85, detail = 1) {
  const metal = [], bulbs = [], drops = [], beads = [];
  // The brass frame has the plainer shape at every quality: a chandelier that lies still (fallen
  // in the foyer) is merged into the baked light, and the bake only fits the shape it was made
  // for (the lightmap fingerprint): finer brass at high and ultra cost the whole Kursaal its bake.
  // (Plainer also because the frame is drawn twice, for the sun's shadow too.)
  const f = (full, plain) => plain;
  void detail;
  // the stem: a turned brass column with a crown at the top and a pine-cone finial below
  metal.push(placed(lathe([[0.05, 0], [0.09, -0.06], [0.06, -0.14], [0.035, -0.2], [0.04, -0.5], [0.075, -0.62], [0.1, -0.78], [0.075, -0.92], [0.045, -1.0],
    [0.12, -1.08], [0.16, -1.16], [0.12, -1.24], [0.06, -1.3], [0.05, -1.45], [0.08, -1.55], [0.03, -1.7], [0, -1.74]].map(([r, y]) => [r, y]).reverse(), f(14, 8)), {}));
  // the main ring and the crown ring
  metal.push(placed(new THREE.TorusGeometry(R * 0.55, 0.018, f(6, 4), f(36, 24)).toNonIndexed(), { pos: [0, -1.16, 0], rot: [Math.PI / 2, 0, 0] }));
  metal.push(placed(new THREE.TorusGeometry(0.32, 0.012, f(6, 4), f(24, 16)).toNonIndexed(), { pos: [0, -0.2, 0], rot: [Math.PI / 2, 0, 0] }));
  // twelve S-shaped arms from the main ring out and up to candle cups; six short ones above
  const arm = (n, r0, r1, y0, y1, lift, k) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + k * 0.5) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const pts = curve2d([[r0, y0], [r0 + (r1 - r0) * 0.45, y0 - 0.1], [r1 * 0.95, y0 - 0.02], [r1, y1]], f(10, 6));
      const path = pts.map(([r, y]) => new THREE.Vector3(c * r, y, s * r));
      const prof = [[-0.011, -0.011], [0.011, -0.011], [0.011, 0.011], [-0.011, 0.011], [-0.011, -0.011]];
      // swept bar: built here with a local sweep so the frame needs no builder
      metal.push(tube(path, 0.011, f(6, 4)));
      const tip = [c * r1, y1, s * r1];
      metal.push(placed(lathe([[0.012, 0], [0.04, 0.02], [0.045, 0.04], [0.03, 0.05], [0.022, 0.05]], f(10, 6)), { pos: tip }));                // the cup
      metal.push(placed(new THREE.CylinderGeometry(0.014, 0.014, 0.1, f(8, 5)).toNonIndexed(), { pos: [tip[0], tip[1] + 0.1, tip[2]] }));     // candle sleeve
      bulbs.push(placed(lathe([[0, 0], [0.016, 0.012], [0.02, 0.03], [0.016, 0.05], [0.006, 0.068], [0, 0.072]], 8), { pos: [tip[0], tip[1] + 0.15, tip[2]] }));
      drops.push([c * r1, y1 - 0.06, s * r1]);
      void prof; void lift;
    }
  };
  arm(12, R * 0.55, R, -1.16, -0.98, 0, 0);
  arm(6, 0.12, R * 0.55, -0.62, -0.5, 0, 1);
  // crystal: swags of beads between the arm tips, a ring of drops under the main ring, and a
  // cascade from the crown down to the ring
  const tips = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; tips.push([Math.cos(a) * R, -1.02, Math.sin(a) * R]); }
  for (let i = 0; i < 12; i++) beads.push(...swag(tips[i], tips[(i + 1) % 12], 0.12, 9));
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; drops.push([Math.cos(a) * R * 0.55, -1.22, Math.sin(a) * R * 0.55]); }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, top = [Math.cos(a) * 0.32, -0.2, Math.sin(a) * 0.32], bot = [Math.cos(a) * R * 0.55, -1.16, Math.sin(a) * R * 0.55];
    beads.push(...swag(top, bot, -0.05, 14));
  }
  drops.push([0, -1.8, 0]);
  return { metal: merge(metal), bulbs: merge(bulbs), drops, beads, height: 1.8 };
}

// A round bar along a path (for the chandelier's arms), as a plain triangle list.
function tube(path, r, seg = 6) {
  const P = [];
  const ring = path.map((p, i) => {
    const q = path[Math.min(path.length - 1, i + 1)], o = path[Math.max(0, i - 1)];
    const t = new THREE.Vector3().subVectors(q, o).normalize();
    const n = Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(t, n).normalize(), v = new THREE.Vector3().crossVectors(t, u);
    const out = [];
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2; out.push(p.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r)); }
    return out;
  });
  for (let i = 0; i < ring.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = ring[i][k], b2 = ring[i + 1][k], c = ring[i + 1][k + 1], d = ring[i][k + 1];
    P.push(a.x, a.y, a.z, b2.x, b2.y, b2.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  // (winding may face either way along a bent path: make every normal point away from the axis)
  const pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < pos.count; i += 3) {
    const j = Math.floor(i / (6 * seg)), c = path[Math.min(path.length - 1, j)];
    const ox = pos.getX(i) - c.x, oy = pos.getY(i) - c.y, oz = pos.getZ(i) - c.z;
    if (ox * nor.getX(i) + oy * nor.getY(i) + oz * nor.getZ(i) < 0) {
      const t = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)];
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)); pos.setXYZ(i + 2, ...t);
    }
  }
  g.computeVertexNormals();
  const uv = new Float32Array(pos.count * 2); for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) + pos.getZ(i); uv[i * 2 + 1] = pos.getY(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// A hanging chandelier: hook in the ceiling at (x, top, z), a chain down to the crown, the frame
// below. Registered as one lamp whose glow is all its candle bulbs.
export function chandelier(b, x, top, z, { chain = 1.6, id, group = 'chandeliers', R = 0.85 } = {}) {
  const parts = b.cached('kfChandelier|' + R + '|' + b.detail, () => chandelierParts(R, b.detail));
  const y0 = top - chain;
  const M = new THREE.Matrix4().makeTranslation(x, y0, z);
  // the ceiling rose stays put; the chain and everything under it swing together, from the hook
  // (captured: they leave the shared instanced meshes for meshes of their own; docs/motion.md)
  b.cyl(x, top - 0.06, z, 0.22, 0.06, 'giltLeaf', { seg: 20, collide: false, rTop: 0.16 });
  const swinging = b.capture(() => {
    b.inst(parts.metal, 'brass58', M, { shadow: true });
    for (let i = 0, n = Math.floor(chain / 0.052); i < n; i++) b.inst(linkGeo(b), 'brass58', new THREE.Matrix4().makeRotationY(i % 2 ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).premultiply(new THREE.Matrix4().makeTranslation(x, top - 0.08 - i * 0.052, z)), { shadow: false });
    for (const d of parts.drops) b.inst(dropGeo(b), 'crystal', new THREE.Matrix4().makeTranslation(x + d[0], y0 + d[1], z + d[2]), { shadow: false });
    for (const p of parts.beads) b.inst(beadGeo(b), 'crystal', new THREE.Matrix4().makeTranslation(x + p[0], y0 + p[1], z + p[2]), { shadow: false });
  });
  const glow = parts.bulbs.clone().applyMatrix4(M);
  // a heavy thing on a long chain: a thrown ball or the draft from the doors stirs it a little,
  // and its light goes with it
  b.lamp(x, y0 - 1.0, z, { group, id, glow, cord: false, power: 70, range: 20, color: 0xffcf96,
    swing: { id, kind: 'chandelier', anchor: [x, top - 0.08, z], length: chain + parts.height * 0.5, parts: swinging, hit: [[x, y0 - 1.0, z, R]] } });
  // (solid only for a ball thrown at it: nobody walks up here)
  return { bottom: y0 - parts.height };
}

// The chandelier that fell: its chain snapped near the ceiling, a stump of chain hangs there;
// the frame hit the floor and broke, lying tilted with its arms bent; the candle bulbs burst; and
// the crystal sprayed across the marble in every direction, thickest round the wreck, thinning
// out over five metres. The floor is cracked where it struck. Not a lamp any more.
export function fallenChandelier(b, x, top, z, floorY, { seed = 1979, R = 0.85 } = {}) {
  const rnd = rng(seed);
  const parts = b.cached('kfChandelier|' + R + '|' + b.detail, () => chandelierParts(R, b.detail));
  // the snapped chain: a short stump at the ceiling rose
  b.cyl(x, top - 0.06, z, 0.22, 0.06, 'giltLeaf', { seg: 20, collide: false, rTop: 0.16 });
  for (let i = 0; i < 5; i++) b.inst(linkGeo(b), 'brass58', new THREE.Matrix4().makeRotationY(i % 2 ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).premultiply(new THREE.Matrix4().makeTranslation(x, top - 0.08 - i * 0.052, z)), { shadow: false });
  // the frame, lying on its side: turned so its stem points along the floor, a little off true
  const fx = x + 0.4, fz = z - 0.3;
  const M = new THREE.Matrix4().makeTranslation(fx, floorY + R * 0.62, fz)
    .multiply(new THREE.Matrix4().makeRotationY(0.6))
    .multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2 - 0.35))
    .multiply(new THREE.Matrix4().makeTranslation(0, 0.95, 0));
  b.inst(parts.metal, 'brass58', M, { shadow: true });
  // a few drops still hang on it
  for (let i = 0; i < parts.drops.length; i += 3) { const d = new THREE.Vector3(...parts.drops[i]).applyMatrix4(M); if (d.y > floorY + 0.03) b.inst(dropGeo(b), 'crystal', new THREE.Matrix4().makeRotationZ(rnd() * 2).setPosition(d.x, d.y, d.z), { shadow: false }); }
  // so you walk round the wreck, not through it
  b.solid(fx - 1.0, floorY, fz - 0.9, fx + 1.0, floorY + 0.7, fz + 0.9);
  // a length of chain that came down with it, in a heap and a trail
  for (let i = 0; i < 26; i++) {
    const t = i / 26, cx = fx - 1.2 - t * 1.4 + Math.sin(t * 9) * 0.15, cz = fz + 0.6 + Math.cos(t * 7) * 0.2;
    b.inst(linkGeo(b), 'brass58', new THREE.Matrix4().makeRotationY(rnd() * 6).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 + (i % 2) * 1.2)).premultiply(new THREE.Matrix4().makeTranslation(cx, floorY + 0.012, cz)), { shadow: false });
  }
  // crystal everywhere: drops and beads, dense near the wreck, thinning with the distance
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 1.8) * 5.2 + 0.4;
    const px = fx + Math.cos(a) * d * 1.15, pz = fz + Math.sin(a) * d * 0.85;
    const m = new THREE.Matrix4().makeRotationY(rnd() * 6.28).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 + (rnd() - 0.5) * 0.5));
    if (rnd() < 0.45) b.inst(dropGeo(b), 'crystal', m.setPosition(px, floorY + 0.018, pz), { shadow: false });
    else b.inst(beadGeo(b), 'crystal', m.setPosition(px, floorY + 0.01, pz), { shadow: false });
  }
  // bent arms that broke off, and pieces of the main ring
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28, d = 1.0 + rnd() * 2.2, px = fx + Math.cos(a) * d, pz = fz + Math.sin(a) * d;
    const pts = curve2d([[0, 0], [0.18, 0.05], [0.3, -0.02], [0.42, 0.06]], 8).map(([u, v]) => new THREE.Vector3(px + Math.cos(a) * u, floorY + 0.015 + Math.max(0, v) * 0.3, pz + Math.sin(a) * u + v * 0.3));
    b.add(tube(pts, 0.011), 'brass58', { uv: 'keep', collide: false, proxy: false, shadow: false });
  }
  // the floor where it struck: shards of marble knocked loose
  for (let i = 0; i < 18; i++) {
    const a = rnd() * 6.28, d = rnd() * 1.4, s = 0.04 + rnd() * 0.12;
    b.obox(fx + Math.cos(a) * d, floorY + 0.008 + s * 0.08, fz + Math.sin(a) * d, s, 0.015 + rnd() * 0.02, s * (0.5 + rnd() * 0.7), rnd() * 6.28, 'foyerMarble', { collide: false, bevel: 0, shadow: false });
  }
  return { at: [fx, fz] };
}

// ---------------------------------------------------------------- the 1958 wall lights
// A brass wall light of the refit: an oval back plate, a slim arm angled up and out, and an
// opal glass shade like a tall tulip, open at the top. Local frame: the wall is z = 0, the room +z.
function wallLightParts() {
  const plate = placed(lathe([[0.06, 0], [0.06, 0.006], [0.05, 0.014], [0.02, 0.02], [0, 0.021]], 14), { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.6] });
  const arm = tube(curve2d([[0, 0.0], [0.12, 0.02], [0.2, 0.08], [0.22, 0.14]], 8).map(([zz, yy]) => new THREE.Vector3(0, yy, zz + 0.02)), 0.009);
  const collar = placed(lathe([[0.016, 0], [0.03, 0.01], [0.034, 0.03], [0.02, 0.04]], 10), { pos: [0, 0.14, 0.24] });
  const shade = placed(lathe([[0.025, 0], [0.04, 0.03], [0.06, 0.12], [0.07, 0.2], [0.068, 0.22], [0.06, 0.215], [0.058, 0.2], [0.048, 0.12], [0.03, 0.035], [0.018, 0.02]], 16), { pos: [0, 0.18, 0.24] });
  return { metal: merge([plate, arm, collar]), shade, lightAt: new THREE.Vector3(0, 0.3, 0.24) };
}
// on the wall at (x, y, z) facing (nx, nz)
export function wallLight(b, x, y, z, nx, nz, { id, group = 'wallLights' } = {}) {
  const parts = b.cached('kfWallLight', wallLightParts);
  const M = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(x, y, z);
  b.inst(parts.metal, 'brass58', M, { shadow: false });
  const glow = parts.shade.clone().applyMatrix4(M), at = parts.lightAt.clone().applyMatrix4(M);
  b.lamp(at.x, at.y, at.z, { group, id, glow, cord: false, power: 14, range: 8, color: 0xffd2a0 });
}

// A 1958 lantern on a bracket, for the portico: a brass box lantern with frosted glass sides,
// held out from the wall on a scrolled arm.
function lanternParts() {
  const arm = tube(curve2d([[0, 0.0], [0.2, 0.06], [0.36, 0.02], [0.42, -0.08]], 10).map(([zz, yy]) => new THREE.Vector3(0, yy, zz)), 0.016);
  const plate = placed(new THREE.BoxGeometry(0.16, 0.3, 0.025).toNonIndexed(), { pos: [0, -0.05, 0.012] });
  const frame = [];
  const hz = 0.42, yb = -0.5, yt = -0.12, s = 0.11;
  for (const [ox, oz] of [[-s, -s], [s, -s], [s, s], [-s, s]]) frame.push(placed(new THREE.BoxGeometry(0.018, yt - yb, 0.018).toNonIndexed(), { pos: [ox, (yb + yt) / 2, hz + oz] }));
  frame.push(placed(lathe([[0.17, 0], [0.12, 0.05], [0.04, 0.1], [0.025, 0.13], [0, 0.14]], 4), { pos: [0, yt, hz], rot: [0, Math.PI / 4, 0] }));
  frame.push(placed(lathe([[0, -0.06], [0.04, -0.04], [0.15, 0]], 4), { pos: [0, yb, hz], rot: [0, Math.PI / 4, 0] }));
  const glass = placed(new THREE.BoxGeometry(s * 2 - 0.01, yt - yb - 0.01, s * 2 - 0.01).toNonIndexed(), { pos: [0, (yb + yt) / 2, hz] });
  return { metal: merge([arm, plate, ...frame]), glass, lightAt: new THREE.Vector3(0, -0.3, hz) };
}
export function lantern(b, x, y, z, nx, nz, { id, group = 'wallLights' } = {}) {
  const parts = b.cached('kfLantern', lanternParts);
  const M = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(x, y, z);
  b.inst(parts.metal, 'brass58', M, { shadow: true });
  const glow = parts.glass.clone().applyMatrix4(M), at = parts.lightAt.clone().applyMatrix4(M);
  b.lamp(at.x, at.y, at.z, { group, id, glow, cord: false, power: 22, range: 10, color: 0xffd09a });
}
