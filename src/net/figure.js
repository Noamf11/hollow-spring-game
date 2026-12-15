// The figure another player is seen as: a walker in a long period coat and a round hat, with a
// small hurricane lamp in the left hand. Our own design, built from simple turned shapes.
//
// Cost: three draws at most. The body is ONE skinned mesh (coat, trousers, boots, hands, head,
// hat, scarf and the lamp's brass all in one, coloured per corner), so it is one draw for the
// picture and one for the sun's shadow. The lamp's glass is the third: it is registered with the
// lamp pool (src/engine/lamps.js) like a hall lamp, so it glows while the player's flashlight is
// on and borrows one of the FIXED real lights when it is among the nearest lit lamps. No light is
// ever added (see AGENTS.md: the number of lights never changes).
//
// Movement is drawn by turning the bones each frame: a walk cycle paced by the distance covered
// (so feet do not slide), a run, crouch, swim, a jump, a climb, carrying, and a wave of the right
// arm. The head looks up and down with the player's view.
import * as THREE from 'three';
import { patchStandard } from '../engine/materials.js';
import { TUNING } from '../tuning.js';
import { clamp, damp, smoothstep } from '../util.js';

// Joints in the model's own space (metres, feet at 0, facing -z like the camera; the figure's
// left hand is at -x). The player's eyes are 1.62 m up, and so are the figure's.
const J = {
  hips: [0, 0.95, 0], spine: [0, 1.1, 0], chest: [0, 1.28, 0], neck: [0, 1.48, 0], head: [0, 1.56, 0],
  upperArmL: [-0.19, 1.42, 0], foreArmL: [-0.21, 1.14, 0], handL: [-0.22, 0.89, 0], lamp: [-0.22, 0.84, -0.01],
  upperArmR: [0.19, 1.42, 0], foreArmR: [0.21, 1.14, 0], handR: [0.22, 0.89, 0],
  thighL: [-0.095, 0.93, 0], shinL: [-0.1, 0.51, 0], footL: [-0.1, 0.09, 0],
  thighR: [0.095, 0.93, 0], shinR: [0.1, 0.51, 0], footR: [0.1, 0.09, 0],
};
const PARENT = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', lamp: 'handL',
  upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR',
};
const NAMES = Object.keys(J);
const IDX = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const GLOBE = new THREE.Vector3(0, -0.13, 0);          // the lamp's glass, below the grip

// Period cloth, picked per player from their id so a player looks the same to everyone.
const COATS = [0x3b3a36, 0x4a5240, 0x6e5a42, 0x2f3a4a, 0x5a3e36, 0x5c5a52, 0x3e4a48, 0x6b6150];
const SKINS = [0xd9b08c, 0xc69072, 0xa8724f, 0x8a5a3c, 0xe3bf9e, 0x6e4630];

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ building the body
// Each part: a geometry in model space, a colour, and the bone(s) that move it.
function part(geo, color, bone) {
  const g = geo;   // (every primitive used here is indexed: merge() relies on it)
  const n = g.attributes.position.count, c = new THREE.Color(color);
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    if (typeof bone === 'function') {
      const w = bone(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
      w.slice(0, 4).forEach(([b, wt], k) => { si[i * 4 + k] = IDX[b]; sw[i * 4 + k] = wt; });
    } else { si[i * 4] = IDX[bone]; sw[i * 4] = 1; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
// a tapered tube from a to b (radius ra at a, rb at b)
function tube(a, b, ra, rb, seg = 10) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1, false);
  _q.setFromUnitVectors(_up, d.normalize());
  g.applyQuaternion(_q); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
const ball = (p, r, s = [1, 1, 1], seg = 12) => new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.6 | 0)).scale(...s).translate(...p);
const lathe = (pts, seg = 18) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

function merge(geos) {
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = new THREE.BufferGeometry();
  const attrs = { position: 3, normal: 3, uv: 2, color: 3, skinIndex: 4, skinWeight: 4 };
  const arr = {};
  for (const [k, s] of Object.entries(attrs)) arr[k] = k === 'skinIndex' ? new Uint16Array(nv * s) : new Float32Array(nv * s);
  const idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const g of geos) {
    for (const [k, s] of Object.entries(attrs)) arr[k].set(g.attributes[k].array.subarray(0, g.attributes[k].count * s), vo * s);
    const gi = g.index.array; for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count; io += gi.length;
    g.dispose();
  }
  for (const [k, s] of Object.entries(attrs)) out.setAttribute(k, k === 'skinIndex' ? new THREE.Uint16BufferAttribute(arr[k], s) : new THREE.BufferAttribute(arr[k], s));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// The coat: one turned shape from collar to hem, flattened front to back above the waist. Its
// skirt is partly carried by the thighs, so it swings with the stride instead of the legs
// poking through it.
function coatWeights(x, y) {
  if (y >= 1.3) return [['chest', 1]];
  if (y >= 1.12) { const k = (y - 1.12) / 0.18; return [['chest', k], ['spine', 1 - k]]; }
  if (y >= 0.95) { const k = (y - 0.95) / 0.17; return [['spine', k], ['hips', 1 - k]]; }
  const s = clamp((0.95 - y) / 0.42, 0, 1) * 0.6;
  const l = s * clamp(0.5 - x / 0.16, 0, 1), r = s * clamp(0.5 + x / 0.16, 0, 1);
  return [['hips', 1 - l - r], ['thighL', l], ['thighR', r]];
}

function buildBody(seed) {
  const h = hash(seed);
  const coat = new THREE.Color(COATS[h % COATS.length]), coatDark = coat.clone().multiplyScalar(0.72);
  const skin = SKINS[(h >>> 4) % SKINS.length];
  const trousers = [0x2a2826, 0x34302b, 0x2b2f33, 0x3a332c][(h >>> 8) % 4], boots = 0x1e1813;
  const hat = [0x1f1d1b, 0x2e2a25, 0x3b3328, 0x23272b][(h >>> 10) % 4], band = 0x0f0e0d;
  const scarf = new THREE.Color().setHSL(((h >>> 12) % 360) / 360, 0.35, 0.36);
  const brass = 0x9a7a3c, iron = 0x26221e;
  const P = [];
  // coat
  const c = lathe([[0.001, 0.52], [0.25, 0.52], [0.232, 0.62], [0.2, 0.8], [0.18, 0.95], [0.168, 1.08], [0.178, 1.24], [0.192, 1.36], [0.19, 1.41], [0.14, 1.45], [0.085, 1.48], [0.07, 1.5]], 22);
  const pos = c.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), k = smoothstep(1.0, 1.3, y);
    pos.setZ(i, pos.getZ(i) * (0.86 - 0.24 * k));          // flatter at the chest than at the hem
  }
  c.computeVertexNormals();
  P.push(part(c, coat, coatWeights));
  P.push(part(new THREE.TorusGeometry(0.078, 0.026, 8, 18).rotateX(Math.PI / 2).scale(1, 1, 0.8).translate(0, 1.47, 0), coatDark, 'chest'));   // collar
  P.push(part(new THREE.TorusGeometry(0.066, 0.024, 8, 18).rotateX(Math.PI / 2).translate(0, 1.5, 0), scarf, 'neck'));                        // scarf
  P.push(part(new THREE.BoxGeometry(0.07, 0.2, 0.02).translate(0.03, 1.38, -0.115).rotateZ(0.08), scarf, 'chest'));                           // its end
  for (let i = 0; i < 4; i++) P.push(part(ball([-0.035, 1.3 - i * 0.12, -0.112 + i * 0.004], 0.011, [1, 1, 0.6], 6), brass, i < 2 ? 'chest' : 'spine'));
  P.push(part(new THREE.CylinderGeometry(0.171, 0.171, 0.035, 22, 1, true).scale(1, 1, 0.75).translate(0, 1.04, 0), coatDark, 'spine'));     // belt
  // arms (sleeves, cuffs, hands)
  for (const s of ['L', 'R']) {
    const sh = J['upperArm' + s], el = J['foreArm' + s], wr = J['hand' + s], sx = s === 'L' ? -1 : 1;
    P.push(part(ball(sh, 0.068, [1, 0.9, 0.9]), coat, 'upperArm' + s));
    P.push(part(tube(sh, el, 0.064, 0.054), coat, 'upperArm' + s));
    P.push(part(ball(el, 0.054), coat, 'foreArm' + s));
    P.push(part(tube(el, [wr[0], wr[1] + 0.02, wr[2]], 0.054, 0.049), coat, 'foreArm' + s));
    P.push(part(tube([wr[0], wr[1] + 0.05, wr[2]], [wr[0], wr[1] + 0.005, wr[2]], 0.055, 0.055), coatDark, 'foreArm' + s));
    P.push(part(ball([wr[0] + sx * 0.004, wr[1] - 0.045, wr[2] - 0.005], 0.045, [0.62, 1.15, 0.9], 10), skin, 'hand' + s));
  }
  // legs (trousers, boots)
  for (const s of ['L', 'R']) {
    const hp = J['thigh' + s], kn = J['shin' + s], an = J['foot' + s];
    P.push(part(tube(hp, kn, 0.08, 0.06), trousers, 'thigh' + s));
    P.push(part(ball(kn, 0.06), trousers, 'shin' + s));
    P.push(part(tube(kn, [an[0], an[1] + 0.06, an[2]], 0.058, 0.047), trousers, 'shin' + s));
    P.push(part(tube([an[0], an[1] + 0.08, an[2]], [an[0], an[1] - 0.05, an[2]], 0.05, 0.05), boots, 'foot' + s));
    P.push(part(ball([an[0], 0.05, an[2] - 0.05], 0.052, [1, 0.85, 2.3], 12), boots, 'foot' + s));
    P.push(part(new THREE.BoxGeometry(0.1, 0.018, 0.27).translate(an[0], 0.009, an[2] - 0.04), 0x14110e, 'foot' + s));
  }
  // neck, head, face, hat
  P.push(part(tube([0, 1.46, 0], [0, 1.57, 0], 0.044, 0.042), skin, 'neck'));
  P.push(part(ball([0, 1.645, 0.005], 0.1, [0.88, 1.14, 1.0], 16), skin, 'head'));
  P.push(part(new THREE.ConeGeometry(0.017, 0.045, 8).rotateX(-Math.PI / 2).translate(0, 1.632, -0.108), skin, 'head'));          // nose
  P.push(part(ball([0, 1.575, -0.07], 0.05, [1.05, 0.55, 0.7], 10), skin, 'head'));                                                // jaw
  for (const sx of [-1, 1]) P.push(part(ball([sx * 0.088, 1.64, 0.008], 0.022, [0.45, 1, 0.8], 8), skin, 'head'));               // ears
  P.push(part(ball([0, 1.69, 0.03], 0.098, [0.9, 0.62, 0.95], 14), 0x2a1f18, 'head'));                                             // hair under the hat
  P.push(part(lathe([[0.001, 1.728], [0.16, 1.728], [0.168, 1.738], [0.16, 1.744], [0.1, 1.742], [0.001, 1.742]], 24).scale(1, 1, 1.12).translate(0, 0, 0.01), hat, 'head')); // brim
  P.push(part(lathe([[0.099, 1.74], [0.101, 1.78], [0.096, 1.815], [0.075, 1.838], [0.04, 1.848], [0.001, 1.85]], 20).scale(1, 1, 1.1).translate(0, 0, 0.01), hat, 'head'));  // crown
  P.push(part(new THREE.CylinderGeometry(0.1015, 0.102, 0.024, 20, 1, true).scale(1, 1, 1.1).translate(0, 1.754, 0.01), band, 'head'));
  // the hand lamp (its glass is separate: see the class below)
  const g = J.lamp;
  P.push(part(new THREE.TorusGeometry(0.042, 0.0045, 5, 14, Math.PI).translate(g[0], g[1] - 0.042, g[2]), iron, 'lamp'));              // handle
  P.push(part(new THREE.ConeGeometry(0.044, 0.035, 12).translate(g[0], g[1] - 0.06, g[2]), iron, 'lamp'));                           // cap
  P.push(part(new THREE.CylinderGeometry(0.046, 0.046, 0.008, 12).translate(g[0], g[1] - 0.08, g[2]), brass, 'lamp'));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; P.push(part(tube([g[0] + Math.cos(a) * 0.044, g[1] - 0.08, g[2] + Math.sin(a) * 0.044], [g[0] + Math.cos(a) * 0.044, g[1] - 0.185, g[2] + Math.sin(a) * 0.044], 0.0035, 0.0035, 4), iron, 'lamp')); }
  P.push(part(new THREE.CylinderGeometry(0.046, 0.05, 0.04, 14).translate(g[0], g[1] - 0.205, g[2]), brass, 'lamp'));               // fuel tank
  return merge(P);
}

// ------------------------------------------------------------------ the figure
export class Figure {
  // game: for materials and the lamp pool; seed: a stable id (same look for everyone)
  constructor(game, seed) {
    this.game = game;
    this.group = new THREE.Group(); this.group.name = 'coopFigure';
    const geo = buildBody(String(seed));
    const bones = NAMES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
    NAMES.forEach((n, i) => {
      const p = PARENT[n], b = bones[i], j = J[n];
      if (p) { const q = J[p]; b.position.set(j[0] - q[0], j[1] - q[1], j[2] - q[2]); bones[IDX[p]].add(b); }
      else b.position.set(...j);
    });
    this.bones = Object.fromEntries(NAMES.map((n, i) => [n, bones[i]]));
    this.rest = Object.fromEntries(NAMES.map((n, i) => [n, bones[i].position.clone()]));
    const mat = Figure.material(game);
    const mesh = (this.mesh = new THREE.SkinnedMesh(geo, mat));
    mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones));
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.5);    // generous: covers every pose
    this.group.add(mesh);

    // the lamp's glass: a lamp of the pool, owned by this figure
    const glass = (this.glass = new THREE.Mesh(Figure.globeGeo || (Figure.globeGeo = new THREE.SphereGeometry(0.04, 12, 8).scale(1, 1.3, 1)), game.mats.lampOff || mat));
    glass.castShadow = false;
    this.group.add(glass);
    this.lamp = { mesh: glass, pos: new THREE.Vector3(), color: new THREE.Color(0xffc98a), power: 4, range: 7, on: false, group: 'coop', zone: 'coop' };
    if (game.lamps && game.lamps.addZone) game.lamps.addZone({ name: 'coop.' + seed, lamps: [this.lamp] });
    this.lampOn = false;

    this.k = { amp: 0, run: 0, crouch: 0, swim: 0, carry: 0, air: 0, climb: 0, wave: 0 };
    this.phase = 0; this.t = 0; this.waveT = -1; this.swing = 0; this.swingV = 0;
    this.shown = new THREE.Vector3(); this.epoch = -1; this.yaw = 0;
  }

  // One material for every figure (colours come from the corners), made once.
  static material(game) {
    const M = game.mats;
    if (!M._coopFigure) M._coopFigure = patchStandard(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, name: 'coopFigure' }));
    return M._coopFigure;
  }

  // Build the figure's shader while loading quietly, not when the first player walks in.
  static warm(game) {
    if (Figure._warm || !game.renderer || !game.camera) return;
    Figure._warm = true;
    const f = new Figure(game, 'warm'), tmp = new THREE.Scene();
    tmp.add(f.group);
    // compiled while drawing into a picture of the kind the scene is really drawn into (see
    // lamps.js _precompile: a shader for the screen itself would differ)
    const r = game.renderer, prev = r.getRenderTarget(), post = game.post;
    const rt = post && post._rt ? post._rt(4, 4, { depth: true }) : null;
    try { if (rt) r.setRenderTarget(rt); r.compile(tmp, game.camera, game.scene); } catch (e) { /* only a speed-up */ }
    r.setRenderTarget(prev);
    if (rt) rt.dispose();
    f.dispose();
  }

  wave() { this.waveT = 0; }

  // s: { x, y, z, yaw, pitch, vx, vz, epoch } from the track; info: { state, lamp }
  update(dt, s, info) {
    const k = this.k, B = this.bones, R = this.rest, T = TUNING.player;
    this.t += dt;
    // place: glide, and jump straight to a new place after a teleport
    if (s.epoch !== this.epoch) { this.epoch = s.epoch; this.shown.set(s.x, s.y, s.z); this.yaw = s.yaw; }
    else {
      this.shown.x = damp(this.shown.x, s.x, 20, dt); this.shown.y = damp(this.shown.y, s.y, 20, dt); this.shown.z = damp(this.shown.z, s.z, 20, dt);
      let d = s.yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-14 * dt));
    }
    this.group.position.copy(this.shown); this.group.rotation.y = this.yaw;

    // what the body does, eased so poses blend
    const st = info.state, speed = Math.hypot(s.vx, s.vz);
    const ease = (key, on, rate = 8) => { k[key] = damp(k[key], on ? 1 : 0, rate, dt); };
    ease('swim', st === 'swim', 5); ease('crouch', st === 'crouch', 9); ease('air', st === 'air', 10); ease('climb', st === 'climb', 10);
    ease('carry', st === 'carry', 8);
    ease('run', st === 'run' || speed > T.walkSpeed * 1.25, 5);
    k.amp = damp(k.amp, clamp(speed / T.walkSpeed, 0, 1.2) * (1 - k.air * 0.8), 7, dt);
    // stride: one full cycle (two steps) per 1.5 m walking, 2.1 m running
    const fwd = -Math.sin(this.yaw) * s.vx - Math.cos(this.yaw) * s.vz;
    const stride = 1.5 + 0.6 * k.run;
    this.phase += (speed / stride) * Math.PI * 2 * dt * (fwd < -0.3 * speed ? -1 : 1);

    // reset to rest
    for (const n of NAMES) { B[n].rotation.set(0, 0, 0); B[n].position.copy(R[n]); }
    const sn = Math.sin(this.phase), cs = Math.cos(this.phase), a = k.amp * (1 - k.swim) * (1 - k.climb);
    // legs
    const leg = a * (0.42 + 0.22 * k.run);
    B.thighL.rotation.x = sn * leg; B.thighR.rotation.x = -sn * leg;
    B.shinL.rotation.x = -a * (0.12 + (0.85 + 0.5 * k.run) * Math.max(0, cs));
    B.shinR.rotation.x = -a * (0.12 + (0.85 + 0.5 * k.run) * Math.max(0, -cs));
    B.footL.rotation.x = -B.shinL.rotation.x * 0.25 - B.thighL.rotation.x * 0.3;
    B.footR.rotation.x = -B.shinR.rotation.x * 0.25 - B.thighR.rotation.x * 0.3;
    // body: a bob at each step, a little sway and twist, a lean into a run
    B.hips.position.y += (Math.abs(cs) - 0.6) * 0.035 * a;
    B.hips.rotation.z = sn * 0.035 * a; B.spine.rotation.y = sn * 0.07 * a; B.chest.rotation.y = -sn * 0.05 * a;
    B.spine.rotation.x = -(0.16 * k.run * k.amp + 0.04 * k.carry) + Math.sin(this.t * 1.6) * 0.012;   // (and breathing)
    // arms swing against the legs; the lamp arm swings less
    const arm = a * (0.32 + 0.4 * k.run);
    B.upperArmL.rotation.x = -sn * arm * 0.55 + 0.12; B.upperArmR.rotation.x = sn * arm;
    B.upperArmL.rotation.z = -0.08; B.upperArmR.rotation.z = 0.06;
    B.foreArmL.rotation.x = 0.35 + 0.6 * k.run; B.foreArmR.rotation.x = 0.15 + 1.1 * k.run + 0.1 * a;
    // carrying something: both forearms out in front
    B.upperArmR.rotation.x += k.carry * 0.55; B.foreArmR.rotation.x += k.carry * 0.9;
    B.upperArmL.rotation.x += k.carry * 0.4; B.foreArmL.rotation.x += k.carry * 0.6;
    // crouch: knees deep, hips down, back bent
    B.hips.position.y -= 0.4 * k.crouch;
    B.thighL.rotation.x += 1.25 * k.crouch; B.thighR.rotation.x += 1.25 * k.crouch;
    B.shinL.rotation.x -= 2.0 * k.crouch; B.shinR.rotation.x -= 2.0 * k.crouch;
    B.footL.rotation.x += 0.75 * k.crouch; B.footR.rotation.x += 0.75 * k.crouch;
    B.spine.rotation.x -= 0.35 * k.crouch;
    // in the air: knees up a little, arms out
    B.thighL.rotation.x += 0.4 * k.air; B.thighR.rotation.x += 0.2 * k.air;
    B.shinL.rotation.x -= 0.7 * k.air; B.shinR.rotation.x -= 0.5 * k.air;
    B.upperArmL.rotation.z -= 0.35 * k.air; B.upperArmR.rotation.z += 0.35 * k.air;
    // climbing: arms up over a ledge
    B.upperArmL.rotation.x += 2.5 * k.climb; B.upperArmR.rotation.x += 2.5 * k.climb;
    B.foreArmL.rotation.x += 0.3 * k.climb; B.foreArmR.rotation.x += 0.3 * k.climb;
    B.thighL.rotation.x += 0.6 * k.climb; B.shinL.rotation.x -= 0.9 * k.climb;
    // swimming: the body lies forward in the water, head up, arms and legs in a slow breaststroke
    if (k.swim > 0.001) {
      const lie = 1.2 * k.swim, stroke = this.t * (speed > 0.3 ? 3.2 : 1.4);
      B.hips.rotation.x -= lie;
      B.hips.position.y += 0.7 * (1 - Math.cos(lie)) - 0.12 * k.swim;
      B.hips.position.z += 0.62 * Math.sin(lie);
      B.neck.rotation.x += 0.9 * k.swim;
      const sw = Math.sin(stroke);
      B.upperArmL.rotation.x += k.swim * (1.9 + 0.5 * sw); B.upperArmR.rotation.x += k.swim * (1.9 + 0.5 * sw);
      B.upperArmL.rotation.z -= k.swim * (0.3 + 0.4 * Math.max(0, -sw)); B.upperArmR.rotation.z += k.swim * (0.3 + 0.4 * Math.max(0, -sw));
      B.thighL.rotation.x += k.swim * 0.25 * Math.sin(stroke + 1); B.thighR.rotation.x += k.swim * 0.25 * Math.sin(stroke + 1);
      B.thighL.rotation.z -= k.swim * 0.15 * Math.max(0, sw); B.thighR.rotation.z += k.swim * 0.15 * Math.max(0, sw);
      B.shinL.rotation.x -= k.swim * 0.5 * Math.max(0, Math.sin(stroke + 2)); B.shinR.rotation.x -= k.swim * 0.5 * Math.max(0, Math.sin(stroke + 2));
    }
    // a wave of the right arm: up and out, the forearm swinging
    if (this.waveT >= 0) {
      this.waveT += dt;
      const W = TUNING.coop.waveSeconds, w = smoothstep(0, 0.3, this.waveT) * (1 - smoothstep(W - 0.4, W, this.waveT));
      B.upperArmR.rotation.x = B.upperArmR.rotation.x * (1 - w) + 0.25 * w;
      B.upperArmR.rotation.z = B.upperArmR.rotation.z * (1 - w) + 2.55 * w;
      B.foreArmR.rotation.x = B.foreArmR.rotation.x * (1 - w) + 0.15 * w;
      B.foreArmR.rotation.z = (0.25 + 0.42 * Math.sin(this.waveT * Math.PI * 2 * 1.7)) * w;
      if (this.waveT > W) this.waveT = -1;
    }
    // the head follows the view up and down (and stays level when the back bends)
    B.head.rotation.x = clamp(s.pitch, -0.7, 0.6) * 0.8 - B.spine.rotation.x * 0.7;
    // the lamp hangs from its handle: it keeps upright against the arm, swinging a little behind
    const hang = -(B.hips.rotation.x + B.spine.rotation.x + B.chest.rotation.x + B.upperArmL.rotation.x + B.foreArmL.rotation.x + B.handL.rotation.x);
    this.swingV += (-(this.swing) * 30 - this.swingV * 3) * dt + (B.upperArmL.rotation.x - (this._armLast ?? B.upperArmL.rotation.x)) * 6;
    this._armLast = B.upperArmL.rotation.x;
    this.swing += this.swingV * dt;
    B.lamp.rotation.x = hang + clamp(this.swing, -0.5, 0.5);
    B.lamp.rotation.z = -(B.upperArmL.rotation.z + B.hips.rotation.z);

    // the lamp's glass follows the lamp bone; the lamp pool does the light
    this.group.updateMatrixWorld(true);
    this.glass.position.copy(this.group.worldToLocal(_v.copy(GLOBE).applyMatrix4(this.bones.lamp.matrixWorld)));
    this.lamp.pos.copy(this.glass.position).applyMatrix4(this.group.matrixWorld);
    if (info.lamp !== this.lampOn) {
      this.lampOn = info.lamp;
      const l = this.lamp, now = this.game.time || 0;
      l.on = info.lamp; l.target = info.lamp ? 1 : 0; l.at = now; l.age = 0;
    }
  }

  get visible() { return this.group.visible; }
  set visible(v) { this.group.visible = !!v; }

  // the head's top, for the name tag
  headTop(out) { return out.set(0, 1.85 - 0.4 * this.k.crouch - 0.55 * this.k.swim, 0).applyMatrix4(this.group.matrixWorld); }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    if (this.game.lamps && this.game.lamps.known) this.game.lamps.known.delete(this.lamp);
    if (this.lamp.onMat) this.lamp.onMat.dispose();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
  }
}
