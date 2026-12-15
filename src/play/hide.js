// Hiding: the tall wooden lockers of the baths' cloakrooms. Walk up to one and press E: you step
// in, turn round, and the louvred door swings shut in front of you. You see the room through the
// slats, hear your own breathing, and nobody can see you. E again to step out.
// (The other place to hide is deep water: the Attendant cannot see you with your head under.)
//
// CONTRACT:
//   new Hiding(game)                       game.play must exist when lockers are added
//   hiding.addLockers(zone, [{ id, pos: [x, y, z], yaw }])
//                     pos = middle of the locker's floor; yaw = the way its door faces
//                     (0 = north, -z; PI/2 = west). Builds the lockers (2 draw calls for all of
//                     them), makes them solid and registers each as a thing to use with E.
//   hiding.hidden      true while you are inside one (from the moment the door has closed)
//   hiding.locker      the locker you are in (or stepping into / out of), or null
//   hiding.spot        where you stood before stepping in: { x, y, z } (the Attendant remembers it)
//   hiding.enter(id) / hiding.exit()     step in or out (tests; the player uses E)
//   hiding.forceOut()  someone opened the door: you are out at once (the Attendant's catch)
//   hiding.update(dt)  every frame (the door swings, the slats fade)
// While you are inside, the player's body is held still by a "pin" (player.pin, see player.js):
// the mouse turns your head a little, E steps out.
import * as THREE from 'three';
import { patchStandard } from '../engine/materials.js';
import { TUNING } from '../tuning.js';
import { clamp, smoothstep, lerp } from '../util.js';

// A locker's size (m): the cloakroom lockers of 1912, wooden, on short legs.
const W = 0.56, D = 0.5, HT = 1.98, LEG = 0.08, DOOR_T = 0.025;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _up = new THREE.Vector3(0, 1, 0), _zero = new THREE.Vector3(0, 0, 0);

export class Hiding {
  constructor(game) {
    this.game = game;
    this.lockers = new Map();
    this.locker = null; this.phase = 'out'; this.t = 0;
    this.lookYaw = 0; this.lookPitch = 0;
    this.spot = null;
    this.breathIn = 1;
    this._fromPos = new THREE.Vector3(); this._fromQuat = new THREE.Quaternion();
    this._meshes = [];
    this.el = null;
    // what holds the player's body while you are inside (see player.js: player.pin)
    this.pin = { update: (dt, mouse, use) => this._pinned(dt, mouse, use) };
    if (typeof document !== 'undefined') this._overlay();
  }

  get hidden() { return this.phase === 'in' || (this.phase === 'entering' && this.t > TUNING.hide.enter * 0.8); }

  // ---- building ------------------------------------------------------------------------------
  addLockers(zone, defs) {
    const g = this.game, play = g.play, M = materials(g);
    const body = new THREE.InstancedMesh(carcassGeometry(), M.body, defs.length);
    const doors = new THREE.InstancedMesh(new THREE.BoxGeometry(W - 0.03, HT - LEG - 0.06, DOOR_T), M.door, defs.length);
    for (const m of [body, doors]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; zone.group.add(m); }
    body.name = 'lockers'; doors.name = 'lockerDoors';
    const solids = [];
    defs.forEach((d, i) => {
      const yaw = d.yaw || 0, pos = new THREE.Vector3().fromArray(d.pos);
      const face = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));          // out of the door
      const L = {
        id: d.id, zone: zone.name, index: i, yaw, pos, face, open: 0, openTo: 0, body, doors,
        front: pos.clone().addScaledVector(face, D / 2 + 0.42),                      // where you stand to use it
      };
      body.setMatrixAt(i, _m.compose(pos, turn(yaw), _s));
      this._door(L);
      this.lockers.set(d.id, L);
      // solid for the player and for balls: the whole locker, a box
      solids.push(new THREE.BoxGeometry(W, HT, D).rotateY(yaw).translate(pos.x, pos.y + HT / 2, pos.z));
      L.thing = play.thing({
        id: d.id, zone: zone.name, pos: pos.clone().addScaledVector(face, D / 2 + 0.03).setY(pos.y + 1.15), radius: 0.34,
        prompt: () => (this.phase === 'out' ? { key: 'E', text: 'Hide in the locker' } : null),
        use: () => this.enter(d.id),
      });
    });
    body.instanceMatrix.needsUpdate = true;
    const bvh = solids.length ? play.solids(zone.name, solids) : null;
    for (const L of this.lockers.values()) if (L.body === body) L.thing.own = [bvh];
    this._meshes.push(body, doors);
    return [...this.lockers.values()].filter((L) => L.body === body);
  }

  // Door matrix: hinged on its left edge (seen from the front), swinging out up to 105 degrees.
  _door(L) {
    const yaw = L.yaw, k = L.open;
    if (this.locker === L && this.phase === 'in') { L.doors.setMatrixAt(L.index, _m.makeScale(0, 0, 0)); L.doors.instanceMatrix.needsUpdate = true; return; }
    // hinge in locker space: x = -W/2, z = +D/2 (the front); the door hangs from it
    const ang = -k * 1.83;
    const local = new THREE.Matrix4().makeTranslation(-W / 2 + 0.015, 0, D / 2 - DOOR_T / 2)
      .multiply(new THREE.Matrix4().makeRotationY(ang))
      .multiply(new THREE.Matrix4().makeTranslation(W / 2 - 0.03 / 2 - 0.015, LEG + 0.03 + (HT - LEG - 0.06) / 2, 0));
    _m.compose(L.pos, turn(yaw), _s).multiply(local);
    L.doors.setMatrixAt(L.index, _m);
    L.doors.instanceMatrix.needsUpdate = true;
  }

  // ---- stepping in and out -------------------------------------------------------------------
  enter(id) {
    const L = this.lockers.get(id), g = this.game, p = g.player;
    if (!L || this.phase !== 'out' || !p) return false;
    if (g.play && g.play.carried) g.play.drop();          // the ball stays outside
    this.locker = L; this.phase = 'entering'; this.t = 0;
    const f = p.position; this.spot = { x: L.front.x, y: L.front.y, z: L.front.z };
    if (f) this.spot.y = f.y;
    this._fromPos.copy(g.camera.position); this._fromQuat.copy(g.camera.quaternion);
    this.lookYaw = 0; this.lookPitch = 0; this.breathIn = 1.2;
    p.pin = this.pin;
    L.openTo = 1;
    if (g.audio) g.audio.play('lockerOpen', { pos: L.pos, volume: 0.7 });
    g.events.emit('hide', { id, on: true });
    return true;
  }

  exit() {
    if (this.phase !== 'in') return false;
    const g = this.game;
    this.phase = 'leaving'; this.t = 0;
    this._fromPos.copy(g.camera.position); this._fromQuat.copy(g.camera.quaternion);
    this.locker.openTo = 1; this._door(this.locker);
    if (g.audio) g.audio.play('lockerOpen', { pos: this.locker.pos, volume: 0.6 });
    return true;
  }

  // The Attendant opened the door. You are standing in front of it at once; he takes it from here.
  forceOut() {
    const L = this.locker, g = this.game;
    if (!L) return false;
    this.phase = 'out'; L.openTo = 1; L.open = Math.max(L.open, 0.6); this._door(L);
    if (g.player && g.player.pin === this.pin) g.player.pin = null;
    this._place(L, false);              // the camera stays where it is: he takes it from here
    this.locker = null; this._closeLater(L);
    g.events.emit('hide', { id: L.id, on: false });
    return true;
  }

  _closeLater(L) { L.closeIn = 0.9; }

  // Puts the player's body in front of the locker, facing away from it. With camera = false the
  // view is left alone (only the body moves: motor.teleport does not touch the camera).
  _place(L, camera = true) {
    const p = this.game.player;
    if (!p) return;
    const y = this.spot ? this.spot.y : L.front.y;
    if (camera) p.teleport([L.front.x, y + 0.02, L.front.z], L.yaw, 0);
    else if (p.motor) p.motor.teleport(L.front.x, y + 0.02, L.front.z, L.yaw, 0);
  }

  // ---- every frame ---------------------------------------------------------------------------
  // The pin: called by the player instead of moving the body (see player.js).
  // mouse { dx, dy }: turns the head a little; use: E was pressed this frame.
  _pinned(dt, mouse, use) {
    const g = this.game, L = this.locker, H = TUNING.hide, cam = g.camera;
    if (!L) { if (g.player && g.player.pin === this.pin) g.player.pin = null; return; }
    const s = g.settings || {};
    if (this.phase === 'in') {
      const sens = TUNING.player.mouseSensitivity * (s.sensitivity ?? 1);
      this.lookYaw = clamp(this.lookYaw - mouse.dx * sens, -H.lookYaw, H.lookYaw);
      this.lookPitch = clamp(this.lookPitch - mouse.dy * sens * (s.invertY ? -1 : 1), -H.lookPitch, H.lookPitch);
      if (use) { this.exit(); return; }
    }
    this.t += dt;
    const inside = _p.copy(L.pos).addScaledVector(L.face, D / 2 - 0.2); inside.y += 1.56;
    if (this.phase === 'entering') {
      const k = clamp(this.t / H.enter, 0, 1), m = smoothstep(0, 1, k);
      cam.position.lerpVectors(this._fromPos, inside, m);
      cam.quaternion.slerpQuaternions(this._fromQuat, lookQuat(L.yaw, 0, 0), m);
      if (k > 0.6) L.openTo = 0;                   // pull the door shut behind you
      if (k >= 1) {
        this.phase = 'in'; this.t = 0; L.open = 0; L.openTo = 0; this._door(L);
        if (g.audio) g.audio.play('lockerClose', { pos: L.pos, volume: 0.6 });
        this._place(L, false);            // the body waits at the door; the camera is inside
      }
    } else if (this.phase === 'in') {
      // a little sway as you breathe, so the picture is alive
      const b = Math.sin(g.time * 1.7) * 0.004;
      cam.position.copy(inside); cam.position.y += b;
      cam.quaternion.copy(lookQuat(L.yaw + this.lookYaw, this.lookPitch, 0));
      if (g.ui) g.ui.prompt('E  Step out');
      // your breathing: quick and shallow while he is near
      this.breathIn -= dt;
      if (this.breathIn <= 0) {
        const a = g.attendant, near = a && a.distanceTo ? a.distanceTo(L.pos) < H.breathNear : false;
        const [lo, hi] = H.breathEvery;
        this.breathIn = (lo + Math.random() * (hi - lo)) * (near ? 0.6 : 1);
        if (g.audio) g.audio.play('hideBreath', { volume: near ? 0.5 : 1 });
      }
    } else if (this.phase === 'leaving') {
      const k = clamp(this.t / H.exit, 0, 1), m = smoothstep(0, 1, k);
      const out = L.front.clone(); out.y = (this.spot ? this.spot.y : L.pos.y) + TUNING.player.eyeHeight;
      cam.position.lerpVectors(this._fromPos, out, m);
      cam.quaternion.slerpQuaternions(this._fromQuat, lookQuat(L.yaw, 0, 0), m);
      if (k >= 1) {
        this.phase = 'out'; this.locker = null;
        if (g.player) { g.player.pin = null; this._place(L, true); }
        this._closeLater(L);
        if (g.ui) g.ui.prompt(null);
        g.events.emit('hide', { id: L.id, on: false });
      }
    }
    cam.updateMatrixWorld();
  }

  // The doors swing and the slats fade every frame, pinned or not.
  update(dt) {
    for (const L of this.lockers.values()) {
      if (L.closeIn > 0) { L.closeIn -= dt; if (L.closeIn <= 0) { L.openTo = 0; if (this.game.audio) this.game.audio.play('lockerClose', { pos: L.pos, volume: 0.5 }); } }
      if (L.open !== L.openTo) {
        L.open += Math.sign(L.openTo - L.open) * Math.min(Math.abs(L.openTo - L.open), dt / 0.3);
        this._door(L);
      }
    }
    // the slats: in while the door closes, out while it opens
    const want = this.phase === 'in' ? 1 : this.phase === 'entering' ? smoothstep(0.55, 1, this.t / TUNING.hide.enter) : this.phase === 'leaving' ? 1 - smoothstep(0, 0.5, this.t / TUNING.hide.exit) : 0;
    if (this.el && want !== this._shown) { this._shown = want; this.el.style.opacity = want.toFixed(3); this.el.style.visibility = want > 0 ? 'visible' : 'hidden'; }
  }

  // The view through the louvres: dark slats across the picture with bright gaps between, the
  // door's frame at the sides, and the dark of the locker around it all. Drawn by the page over
  // the 3D picture (no extra draw calls), under the words of the HUD.
  _overlay() {
    const root = document.getElementById('ui'); if (!root) return;
    const el = document.createElement('div');
    el.className = 'hs-slats'; el.setAttribute('aria-hidden', 'true');
    const slat = 'rgba(16,12,9,0.97)', edge = 'rgba(78,58,38,0.85)', shade = 'rgba(6,5,4,0.95)';
    Object.assign(el.style, {
      position: 'fixed', inset: '0', zIndex: '1', pointerEvents: 'none', opacity: '0', visibility: 'hidden',
      background: [
        'radial-gradient(ellipse 70% 62% at 50% 50%, rgba(0,0,0,0) 40%, rgba(4,3,2,0.9) 100%)',
        'linear-gradient(to right, rgba(10,8,6,0.98) 0, rgba(10,8,6,0.98) 7vw, rgba(0,0,0,0) 9vw, rgba(0,0,0,0) 91vw, rgba(10,8,6,0.98) 93vw)',
        // one louvre every 7.5% of the height: the slat, its lit lower lip, the gap, the next slat's shadow
        `repeating-linear-gradient(to bottom, ${slat} 0, ${slat} 4.6vh, ${edge} 4.9vh, rgba(0,0,0,0) 5.4vh, rgba(0,0,0,0) 7.0vh, ${shade} 7.5vh)`,
      ].join(','),
    });
    const hud = root.querySelector('.hs-hud');
    if (hud) root.insertBefore(el, hud); else root.appendChild(el);
    this.el = el;
  }
}

// The camera's rotation for looking along yaw (0 = north) and pitch.
// The locker is built with its door at +z; a camera (and `face`) at this yaw looks along -z.
// Turned half round, the door faces the same way you look when you stand inside: into the room.
function turn(yaw) { return _q.setFromAxisAngle(_up, yaw + Math.PI); }
function lookQuat(yaw, pitch, roll) { _e.set(pitch, yaw, roll, 'YXZ'); return new THREE.Quaternion().setFromEuler(_e); }

// The locker without its door: back, sides, top with a little cornice, bottom, and four legs,
// in locker space (floor at y 0, door side toward +z).
function carcassGeometry() {
  const parts = [], t = 0.02;
  const box = (w, h, d, x, y, z) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  box(W, HT - LEG, t, 0, LEG + (HT - LEG) / 2, -D / 2 + t / 2);            // back
  for (const s of [-1, 1]) box(t, HT - LEG, D, s * (W / 2 - t / 2), LEG + (HT - LEG) / 2, 0);   // sides
  box(W, t, D, 0, HT - t / 2, 0);                                          // top
  box(W + 0.04, 0.035, D + 0.03, 0, HT + 0.0175, 0.01);                    // cornice
  box(W, t, D, 0, LEG + t / 2, 0);                                         // floor
  box(W - 0.04, 0.035, t, 0, HT - 0.05, D / 2 - t / 2);                    // the rail over the door
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.04, LEG, 0.04, sx * (W / 2 - 0.03), LEG / 2, sz * (D / 2 - 0.03));
  const g = mergeAll(parts);
  // inside the locker it is dark: the faces that look inward are shaded by vertex colour
  const n = g.attributes.normal, p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), nx = n.getX(i), nz = n.getZ(i);
    const inward = (Math.abs(x) < W / 2 - 0.021 && Math.abs(z) < D / 2 - 0.021) || (nx * x < -1e-4) || (nz * z < -1e-4 && Math.abs(z) > D / 2 - 0.03);
    const c = inward ? 0.22 : 1; col[i * 3] = c; col[i * 3 + 1] = c; col[i * 3 + 2] = c;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function mergeAll(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const size = geos[0].attributes[name].itemSize, arr = new Float32Array(n * size); let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

// Painted in code: dark green paint worn to the wood at the edges, louvres on the door.
function materials(game) {
  if (game.mats && game.mats._lockers) return game.mats._lockers;
  const paint = paintTexture(false), door = paintTexture(true);
  const M = {
    body: patchStandard(new THREE.MeshStandardMaterial({ map: paint, vertexColors: true, roughness: 0.78 })),
    door: patchStandard(new THREE.MeshStandardMaterial({ map: door, roughness: 0.72 })),
  };
  M.body.name = 'locker'; M.door.name = 'lockerDoor';
  if (game.mats) game.mats._lockers = M;
  return M;
}

function paintTexture(louvres) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3c4a3e'; g.fillRect(0, 0, 128, 256);
  // worn paint: lighter blotches, bare wood showing through at the edges, a tide line low down
  let s = louvres ? 77 : 31; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${90 + R() * 40},${100 + R() * 30},${80 + R() * 20},${R() * 0.12})`; g.fillRect(R() * 128, R() * 256, 2 + R() * 10, 2 + R() * 14); }
  for (let i = 0; i < 70; i++) { const x = R() < 0.5 ? R() * 8 : 120 + R() * 8; g.fillStyle = `rgba(122,92,58,${0.3 + R() * 0.4})`; g.fillRect(x, R() * 256, 2 + R() * 4, 3 + R() * 18); }
  g.fillStyle = 'rgba(70,58,40,0.35)'; g.fillRect(0, 214, 128, 42);                // the flood line of 1979
  g.fillStyle = 'rgba(40,32,22,0.5)'; g.fillRect(0, 212, 128, 3);
  if (louvres) {
    // the door's frame and two fields of slanted slats
    g.strokeStyle = 'rgba(20,24,20,0.8)'; g.lineWidth = 3; g.strokeRect(10, 10, 108, 236);
    for (const [y0, y1] of [[22, 104], [150, 232]]) {
      for (let y = y0; y < y1; y += 7) {
        g.fillStyle = 'rgba(10,12,10,0.92)'; g.fillRect(18, y, 92, 3);                // the dark gap
        g.fillStyle = 'rgba(150,160,140,0.25)'; g.fillRect(18, y + 3, 92, 1);         // light on the slat's edge
      }
    }
    // a brass number plate and the little knob
    g.fillStyle = '#a8833f'; g.fillRect(52, 118, 24, 14); g.fillStyle = '#3a2c14'; g.fillRect(58, 121, 12, 8);
    g.fillStyle = '#8a6a32'; g.beginPath(); g.arc(104, 128, 4, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export { lookQuat, W as LOCKER_WIDTH, D as LOCKER_DEPTH, HT as LOCKER_HEIGHT };
