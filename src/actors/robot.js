// The helper: a small brass-and-enamel maintenance automaton from the 1950s that floats on a
// little propeller. One round glass eye glows warm; its clockwork clicks as it flies. Our own
// design: an egg of spa-green enamel over a cream belly, a brass belt with rivets, a brass
// thruster cup underneath, two round vent ears, and a two-bladed rotor on a short mast.
//
// The rules of what it does are in src/game/robot.js (pure logic, tested in Node); this file
// draws it, flies it through the real world (asking the collision meshes what is solid and the
// water where its surface is), and turns its events into sounds and zone actions.
//
// Drawn with 3 draw calls: the body (one mesh, one material with a small painted atlas), the
// eye, and the rotor (it spins). It casts no shadow (that would add draw calls) and has no
// collision for the player: it is never in the way.
//
// Zones register what it can be sent to (see src/game/robot.js for the fields):
//   game.helper.target({ id, zone, kind: 'vent' | 'switch' | 'spot', label, pos, approach,
//                        passage, gap, press, onEnter(), onPress(), onExit() })
import * as THREE from 'three';
import { HelperBrain } from '../game/robot.js';
import { patchStandard } from '../engine/materials.js';
import { raycast } from '../physics/capsule.js';
import { TUNING } from '../tuning.js';
import { clamp, damp } from '../util.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const BODY_BOTTOM = 0.15;          // from the body's middle down to the tip of its thruster cup

export class Helper {
  constructor(game, { zone, pos, yaw = 0 }) {
    this.game = game;
    this.zone = zone;
    this.rest = { zone, pos: pos.slice(), yaw };
    this.targets = [];
    const awake = !!(game.play && game.play.state && game.play.state.flag('helper.awake'));
    this.brain = new HelperBrain({ pos: [pos[0], pos[1] + BODY_BOTTOM, pos[2]], asleep: !awake });
    this.brain.heading = yaw;
    this.figure = buildFigure();
    this.mesh = this.figure.group;
    game.scene.add(this.mesh);
    this.glow = awake ? 1 : 0; this.spin = 0; this.rotor = 0; this.lean = new THREE.Vector2(); this.pop = 1;
    this._world = {
      feet: [0, 0, 0], eye: [0, 0, 0], dir: [0, 0, -1],
      clear: (a, b) => this._clear(a, b), floor: (x, y, z) => this._floor(x, y, z), water: (x, z) => this._water(x, z),
    };
    this._hit = { distance: 0, point: new THREE.Vector3(), ny: 0 };
    // a woken helper in a saved game waits beside the player instead of at its old post
    this._placeNearPlayer = awake;
    this._sync(0);
  }

  // ---- zones ---------------------------------------------------------------------------------
  // Where it rests until it is first woken (the zone that has it says where).
  restAt(zone, pos, yaw = 0) {
    this.rest = { zone, pos: pos.slice(), yaw };
    if (!this.brain.asleep) return;
    this.zone = zone; this.brain.pos = [pos[0], pos[1] + BODY_BOTTOM, pos[2]]; this.brain.heading = yaw;
    this._sync(0);
  }

  target(def) {
    const t = Object.assign({ kind: 'spot', label: 'there' }, def);
    for (const k of ['pos', 'approach']) if (t[k]) t[k] = toArr(t[k]);
    if (t.passage) t.passage = t.passage.map(toArr);
    this.targets.push(t);
    return t;
  }

  // ---- what Q does ---------------------------------------------------------------------------
  // What the player is looking at, for Q: one of the targets of this zone (within the send range,
  // nothing solid in between), the helper itself, or nothing.
  aimed() {
    const g = this.game, cam = g.camera;
    cam.getWorldPosition(_e); cam.getWorldDirection(_d);
    const T = TUNING.helper, zone = g.world.current ? g.world.current.name : null;
    let best = null, bestScore = Infinity;
    const consider = (p, radius, range, item) => {
      _a.set(p[0], p[1], p[2]).sub(_e);
      const along = _a.dot(_d);
      if (along < 0.2 || along > range) return;
      const off = Math.sqrt(Math.max(0, _a.lengthSq() - along * along)), allow = T.aimRadius + radius + along * 0.02;
      if (off > allow) return;
      const score = off / allow + along / range * 0.2;
      if (score < bestScore) { best = item; bestScore = score; }
    };
    for (const t of this.targets) if (!zone || t.zone === zone) consider(t.pos, t.radius || 0.15, T.sendRange, { kind: 'target', t });
    const hp = this.brain.pos;
    if (!this.brain.inside) consider(hp, 0.2, this.brain.asleep ? 6 : 10, { kind: 'helper' });
    if (!best) return null;
    const p = best.kind === 'target' ? best.t.pos : hp;
    if (!this._clear([_e.x, _e.y, _e.z], p, 0.12)) return null;
    return best;
  }

  // The line under the middle of the screen while looking at something Q can act on.
  promptFor(aim) {
    const b = this.brain;
    if (!aim) return null;
    if (aim.kind === 'helper') return b.asleep ? 'Q  Wake the helper' : b.mode === 'wait' ? 'Q  Call the helper along' : 'Q  Tell the helper to wait here';
    if (b.inside || (b.job && b.job.target === aim.t)) return null;
    return `Q  Send the helper to ${aim.t.label}`;
  }

  // Q was pressed. Returns what happened, in a word (for tests).
  command() {
    const b = this.brain, aim = this.aimed();
    this.game.camera.getWorldPosition(_e);
    if (aim && aim.kind === 'target') {
      const r = b.send(aim.t, [_e.x, _e.y, _e.z]);
      if (!r.ok) this._refused(r.why);
      return r.ok ? 'send' : 'refused';
    }
    if (aim && aim.kind === 'helper' && !b.asleep) return b.mode === 'wait' ? (b.call(), 'call') : (b.stay(), 'stay');
    if (b.asleep) { b.wake(); return 'wake'; }
    return b.call() ? 'call' : 'refused';
  }

  _refused(why) {
    const ui = this.game.ui; if (!ui) return;
    const text = why === 'small' ? 'The helper cannot fit through there.' : why === 'far' ? 'That is too far away for the helper.' : 'The helper is busy.';
    ui.toast(text, 2.5);
  }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt) {
    const g = this.game, b = this.brain, p = g.player;
    if (!p) return;
    const w = this._world, cam = g.camera;
    w.feet[0] = p.position.x; w.feet[1] = p.position.y; w.feet[2] = p.position.z;
    cam.getWorldPosition(_e); cam.getWorldDirection(_d);
    w.eye[0] = _e.x; w.eye[1] = _e.y; w.eye[2] = _e.z; w.dir[0] = _d.x; w.dir[1] = _d.y; w.dir[2] = _d.z;
    // a new zone, or a loaded game: it comes along with the player
    const zone = g.world.current ? g.world.current.name : this.zone;
    if (!b.asleep && (zone !== this.zone || this._placeNearPlayer)) {
      this.zone = zone; this._placeNearPlayer = false;
      if (!b.inside) { b.mode = 'follow'; b.job = null; b.pos = [w.feet[0] + 1.2, w.feet[1] + TUNING.helper.hover + 0.4, w.feet[2] + 1.2]; if (!this._clear(w.eye, b.pos)) b.pos = [w.eye[0], w.eye[1] + 0.5, w.eye[2]]; b.trail.length = 0; }
    }
    if (!g.paused) for (const e of b.update(dt, w)) this._event(e);
    this._sync(dt);
  }

  _event(e) {
    const g = this.game, b = this.brain, t = e.id ? this.targets.find((x) => x.id === e.id || x.id === e.target) : null;
    const pos = _a.set(b.pos[0], b.pos[1], b.pos[2]);
    if (g.audio && e.cue) g.audio.play(e.cue, { pos, volume: e.type === 'tick' ? 0.25 : 0.7 });
    if (e.type === 'wake') { if (g.play) g.play.state.setFlag('helper.awake', true); this.zone = g.world.current ? g.world.current.name : this.zone; }
    else if (e.type === 'blink') this.pop = 0.15;
    else if (e.type === 'enter' && t && t.onEnter) t.onEnter(this);
    else if (e.type === 'exit' && t && t.onExit) t.onExit(this);
    else if (e.type === 'press') {
      const owner = this.targets.find((x) => x.id === e.target) || this.targets.find((x) => x.press === e.id);
      if (owner && owner.onPress) owner.onPress(this, e.id);
    }
    g.events.emit('helper', e);
  }

  // ---- the world, as the rules ask about it ----------------------------------------------------
  _clear(a, b, shortBy = 0.02) {
    _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]).sub(_a);
    const d = _b.length() - shortBy; if (d <= 0) return true;
    _b.normalize();
    return !raycast(this.game.world.colliders, _a, _b, d, this._hit);
  }
  _floor(x, y, z) { const h = raycast(this.game.world.colliders, _a.set(x, y, z), DOWN, 30, this._hit); return h ? h.point.y : null; }
  _water(x, z) { const w = this.game.water; const q = w && w.query ? w.query(x, 0, z) : null; return q ? q.surfaceY : null; }

  // ---- the figure ----------------------------------------------------------------------------
  _sync(dt) {
    const b = this.brain, f = this.figure, g = this.game, t = g.time || 0;
    const awake = !b.asleep;
    this.glow = damp(this.glow, awake ? 1 : 0, awake ? 3 : 1.5, dt || 1);
    // the eye: warm, breathing a little; a flicker as it wakes; brighter while it works
    const working = b.job && b.job.stage === 'work';
    const flicker = this.glow < 0.97 && awake ? 0.6 + 0.4 * Math.sin(t * 47) * Math.sin(t * 13) : 1;
    f.eye.material.emissiveIntensity = (0.06 + this.glow * (2.4 + 0.25 * Math.sin(t * 1.7)) * flicker) * (working ? 1.5 + 0.5 * Math.sin(t * 9) : 1);
    // the rotor: still while asleep, folded fore and aft in a vent, otherwise a blur
    const want = !awake ? 0 : b.folded ? 0 : 24 + Math.min(10, Math.hypot(...b.vel) * 3);
    this.spin = damp(this.spin, want, 2.5, dt || 1);
    if (b.folded && this.spin < 2) this.rotor = damp(this.rotor, Math.round(this.rotor / Math.PI) * Math.PI, 6, dt || 1);
    else this.rotor += this.spin * dt;
    f.rotor.rotation.y = this.rotor;
    // the body: bobs on the air, leans into where it flies, dozes tipped onto its cup when asleep
    const bob = awake && !b.inside ? Math.sin(t * 2.1) * 0.022 * this.glow : 0;
    const v = b.vel, fwdX = -Math.sin(b.heading), fwdZ = -Math.cos(b.heading);
    const ahead = v[0] * fwdX + v[2] * fwdZ, side = v[0] * fwdZ - v[2] * fwdX;
    this.lean.x = damp(this.lean.x, clamp(-ahead * 0.07, -0.3, 0.3), 5, dt || 1);
    this.lean.y = damp(this.lean.y, clamp(side * 0.05, -0.2, 0.2), 5, dt || 1);
    const doze = (1 - this.glow) * 0.22;
    f.group.position.set(b.pos[0], b.pos[1] + bob, b.pos[2]);
    f.group.rotation.set(this.lean.x - doze, b.heading, this.lean.y + doze * 0.4, 'YXZ');
    this.pop = Math.min(1, this.pop + (dt || 0) * 4);
    f.group.scale.setScalar(this.pop);
  }
}

const toArr = (p) => (Array.isArray(p) ? p.slice() : [p.x, p.y, p.z]);

// ------------------------------------------------------------------------------------- figure
// The body is one mesh: every part is placed, given a patch of the painted atlas (enamel green,
// cream, brass, dark iron), and joined. Front is -z, as for the camera.
function buildFigure() {
  const parts = [];
  const add = (geo, swatch, m = null) => { if (m) geo.applyMatrix4(m); parts.push(paint(geo, swatch)); };
  const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  // the shell: cream belly below the belt, green enamel dome above it
  add(lathe([[0.0, -0.118], [0.07, -0.112], [0.112, -0.09], [0.133, -0.055], [0.14, -0.02], [0.14, 0.0]]), CREAM);
  add(lathe([[0.14, 0.0], [0.138, 0.03], [0.128, 0.065], [0.105, 0.095], [0.07, 0.116], [0.03, 0.126], [0.0, 0.128]]), GREEN);
  // the brass belt with rivets
  add(new THREE.TorusGeometry(0.142, 0.011, 8, 40), BRASS, at(0, -0.005, 0, Math.PI / 2));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; add(new THREE.SphereGeometry(0.0055, 6, 4), BRASS, at(Math.sin(a) * 0.152, -0.005, Math.cos(a) * 0.152)); }
  // the thruster cup underneath and its iron throat
  add(lathe([[0.05, -0.112], [0.058, -0.125], [0.045, -0.15], [0.03, -0.152]], 20), BRASS);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 16), IRON, at(0, -0.149, 0));
  // the mast and the rotor's collar on top
  add(new THREE.CylinderGeometry(0.03, 0.036, 0.016, 20), BRASS, at(0, 0.128, 0));
  add(new THREE.CylinderGeometry(0.011, 0.013, 0.058, 10), BRASS, at(0, 0.162, 0));
  // the eye's brass bezel and a little hood over it, on the front
  const eyeY = 0.035, eyeZ = -0.128;
  add(new THREE.TorusGeometry(0.047, 0.009, 8, 28), BRASS, at(0, eyeY, eyeZ - 0.006));
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 24, 1, true, -Math.PI / 2 - 1.1, 2.2), BRASS, at(0, eyeY + 0.002, eyeZ - 0.012, Math.PI / 2));
  // two round vent ears with three slots each, and a tiny stencilled number plate on the back
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 20), BRASS, at(s * 0.136, 0.01, 0, 0, 0, Math.PI / 2));
    for (let k = -1; k <= 1; k++) add(new THREE.BoxGeometry(0.004, 0.006, 0.05), IRON, at(s * 0.144, 0.01 + k * 0.016, 0));
  }
  add(new THREE.BoxGeometry(0.06, 0.032, 0.004), BRASS, at(0, 0.03, 0.137, -0.15));
  const body = new THREE.Mesh(merge(parts), bodyMaterial());

  // the eye: a glass dome that glows warm
  const eyeMat = patchStandard(new THREE.MeshStandardMaterial({ color: 0x3a2a14, emissive: 0xffb257, emissiveIntensity: 2.4, roughness: 0.08, metalness: 0 }));
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), eyeMat);
  eye.position.set(0, eyeY, eyeZ - 0.004); eye.scale.z = 0.55;

  // the rotor: a hub and two slim, slightly twisted blades (one mesh, so it spins in one call)
  const rp = [];
  rp.push(paint(new THREE.CylinderGeometry(0.018, 0.018, 0.016, 14), BRASS));
  rp.push(paint(new THREE.SphereGeometry(0.012, 10, 6).translate(0, 0.01, 0), BRASS));
  for (const s of [-1, 1]) rp.push(paint(new THREE.BoxGeometry(0.115, 0.004, 0.032).applyMatrix4(at(s * 0.068, 0, 0, s * 0.18, 0, 0)), BRASS));
  const rotor = new THREE.Mesh(merge(rp), body.material);
  rotor.position.y = 0.198;

  const group = new THREE.Group(); group.name = 'helper';
  group.add(body, eye, rotor);
  for (const m of [body, eye, rotor]) { m.castShadow = false; m.receiveShadow = true; m.frustumCulled = true; }
  return { group, body, eye, rotor };
}

// The atlas: four patches side by side (each a quarter of the width). Every part's texture
// coordinates are squeezed into its patch, wrapped round the part so wear spots fall all over it.
const GREEN = 0, CREAM = 1, BRASS = 2, IRON = 3;
function paint(geo, swatch) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = (Math.atan2(x, z) / (Math.PI * 2) + 0.5), v = clamp((y + 0.16) / 0.38, 0, 1);
    uv[i * 2] = (swatch + 0.04 + u * 0.92) / 4; uv[i * 2 + 1] = 0.04 + v * 0.92;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function merge(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
  let o = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.computeBoundingSphere();
  return out;
}

// Painted by code: enamel with small chips showing dark metal, a little grime low down; brass
// with darker tarnish; cream enamel; dark iron. A second picture holds roughness (green channel)
// and metalness (blue channel), as three.js reads them.
let _bodyMat = null;
function bodyMaterial() {
  if (_bodyMat) return _bodyMat;
  // 128 pixels a patch round a body 0.9 m round: about 7 mm a pixel, fine enough for small chips
  const P = 128, W = P * 4, H = 128;
  const col = document.createElement('canvas'); col.width = W; col.height = H;
  const mr = document.createElement('canvas'); mr.width = W; mr.height = H;
  const c = col.getContext('2d'), m = mr.getContext('2d');
  let seed = 19; const R = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  // (the picture is shown upside down on the body: its bottom row is the bottom of the body)
  const rowOf = (y) => (1 - (0.04 + ((y + 0.16) / 0.38) * 0.92)) * H;
  const swatches = [
    { base: '#5b8a6c', rough: 0.3, metal: 0, chips: 14, chip: '#2d2822', grime: 0.18 },   // spa-green enamel
    { base: '#e2d4b2', rough: 0.38, metal: 0, chips: 9, chip: '#3d342b', grime: 0.32 },   // cream enamel
    { base: '#bf9346', rough: 0.3, metal: 1, chips: 34, chip: '#6f5022', grime: 0.12 },   // brass, tarnished in spots
    { base: '#2c2723', rough: 0.62, metal: 0.55, chips: 0, chip: '#000', grime: 0 },      // dark iron
  ];
  swatches.forEach((s, i) => {
    const x0 = i * P;
    c.fillStyle = s.base; c.fillRect(x0, 0, P, H);
    // a soft mottle, so the enamel is not one flat colour
    for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(${R() < 0.5 ? '255,250,235' : '30,26,20'},${0.03 + R() * 0.04})`; c.beginPath(); c.arc(x0 + R() * P, R() * H, 3 + R() * 9, 0, Math.PI * 2); c.fill(); }
    // grime gathers low on the body
    const gr = c.createLinearGradient(0, H, 0, 0); gr.addColorStop(0, `rgba(40,32,22,${s.grime})`); gr.addColorStop(0.5, 'rgba(40,32,22,0)');
    c.fillStyle = gr; c.fillRect(x0, 0, P, H);
    m.fillStyle = `rgb(0,${Math.round(s.rough * 255)},${Math.round(s.metal * 255)})`; m.fillRect(x0, 0, P, H);
    for (let k = 0; k < s.chips; k++) {
      const x = x0 + 4 + R() * (P - 8), y = 3 + R() * (H - 6), r = 0.5 + R() * 1.1, e = 1 + R() * 1.2, rot = R() * 3;
      c.fillStyle = s.chip; c.globalAlpha = i === BRASS ? 0.3 : 0.8;
      c.beginPath(); c.ellipse(x, y, r * e, r, rot, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
      // a chip in enamel is bare iron underneath: rougher, a little metallic
      if (i !== BRASS) { m.fillStyle = 'rgb(0,170,120)'; m.beginPath(); m.ellipse(x, y, r * e, r, rot, 0, Math.PI * 2); m.fill(); }
    }
  });
  // a cream pinstripe round the green dome, just above the belt, as on a 1950s appliance
  c.fillStyle = '#e8dcbd'; c.fillRect(GREEN * P, rowOf(0.03) - 0.6, P, 1.3);
  c.fillStyle = 'rgba(232,220,189,0.55)'; c.fillRect(GREEN * P, rowOf(0.04) - 0.4, P, 0.8);
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const rm = new THREE.CanvasTexture(mr);
  _bodyMat = patchStandard(new THREE.MeshStandardMaterial({ map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1 }));
  _bodyMat.name = 'helperBody';
  return _bodyMat;
}
