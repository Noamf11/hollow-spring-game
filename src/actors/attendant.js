// The Attendant: the figure you see, and everything around his rules (src/game/attendant.js).
//
// A tall, thin night watchman in a long dark attendant's coat and a peaked cap, carrying an oil
// lantern that swings as he walks. He still does his rounds of the baths, decades after the flood.
// If he catches you he takes you gently by the arm, the picture fades, and you come round on the
// last bench you passed, with a quiet line of text. No harm, no sudden noise: suspense, not shock.
//
// CONTRACT:
//   new Attendant(game)              after the lamps, the player and game.hide exist
//   attendant.addRoute(zone, def)    a zone gives him a round. def: {
//       points: [{ id, pos: [x, y, z], wait, links: [ids] }], loop: [ids], spawn: id,
//       benches: [{ id, pos: [x, y, z] (the middle of the seat, on the floor), yaw (the way a
//                   sitter faces) }],
//       when: () => true while he may walk here (the Great Hall: after the first token) }
//     (see src/game/attendant.js makeNav for the route; lockers come from game.hide.addLockers)
//   attendant.update(dt)             every frame the game is not paused
//   attendant.active                 he is in the building right now
//   attendant.brain                  his rules and state (brain.state, brain.pos, brain.log)
//   attendant.distanceTo(pos)        metres from him to a point (Infinity when he is not here)
//   attendant.place(id)              put him on a route point (tests, the console)
//   attendant.escorting              a catch is playing (the player is held, the screen fades)
//   attendant.lastBench              { zone, id } where you will wake
//   events: game.events.emit('attendant', { type, ... }) for each of his events (state, caught,
//           gaveUp, heard, openLocker, wake)
// Draw calls: 4 (his body, the lantern's frame, its glass, its glow). The lantern's light is one
// of the lamp pool's fixed lights (src/engine/lamps.js), so the number of lights never changes.
import * as THREE from 'three';
import { AttendantBrain, levelOf, eventNoise } from '../game/attendant.js';
import { patchStandard } from '../engine/materials.js';
import { raycast } from '../physics/capsule.js';
import { TUNING } from '../tuning.js';
import { clamp, smoothstep, lerp } from '../util.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _ray = new THREE.Ray(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0), _hit = { distance: 0, point: new THREE.Vector3(), ny: 0 };

// The quiet lines you wake to, in turn. Our own words; nothing frightening, nothing hurt.
const WAKE_LINES = [
  'You come round on a bench. Far off, a lantern creaks on its rounds.',
  'A bench, a draught, the smell of old water. Someone has folded your hands in your lap.',
  '"The baths are closed," a tired voice said. "Mind the wet floors." Then footsteps, going away.',
  'On the bench again. The lantern is gone, but its warmth is still on your sleeve.',
];

export class Attendant {
  constructor(game) {
    this.game = game;
    this.T = TUNING.attendant;
    this.routes = new Map();         // zone name -> { def, brain }
    this.brain = null; this.zone = null;
    this.active = false;
    this.escort = null;
    this.lastBench = null;
    this.catches = 0;
    this._walkPhase = 0; this._stepAt = 0; this._creakIn = 3; this._lastPos = null;
    this._swing = { a: 0, v: 0, b: 0, w: 0 };       // the lantern's pendulum (fore-aft, sideways)
    this._prevDepth = -Infinity;
    this._fromQuat = new THREE.Quaternion(); this._fromPos = new THREE.Vector3();
    this._figure();
    this._overlay();
    // one-off sounds the player makes: a jump, a landing (the splash is found in update)
    const ev = game.events;
    if (ev) {
      ev.on('jump', () => this._noise(eventNoise('jump', 1)));
      ev.on('land', (impact) => this._noise(eventNoise('land', impact)));
    }
  }

  get escorting() { return !!this.escort; }
  get level() { return levelOf(this.game.settings && this.game.settings.spooky); }

  // ---- zones ---------------------------------------------------------------------------------
  addRoute(zone, def) {
    const name = typeof zone === 'string' ? zone : zone.name;
    this.routes.set(name, { def, brain: null });
    if (!this.lastBench && def.benches && def.benches.length) this.lastBench = { zone: name, id: def.benches[0].id };
  }

  distanceTo(p) { return this.active && this.brain ? Math.hypot(p.x - this.brain.pos.x, p.y - this.brain.pos.y, p.z - this.brain.pos.z) : Infinity; }

  place(id) {
    const zn = this.zone || (this.game.world.current && this.game.world.current.name), r = this.routes.get(zn);
    if (!r) throw new Error('no route here');
    if (!r.brain) this._wake(r, zn);
    r.brain.place(id); this._snap = true;
    return r.brain.pos;
  }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt) {
    const g = this.game, T = this.T, L = this.level;
    if (!this._compiled) this._precompile();
    const zn = g.world && g.world.current ? g.world.current.name : null, r = zn ? this.routes.get(zn) : null;
    if (this.escort) this._escortStep(dt);                  // a catch always plays to its end
    const want = !!(L && r && (!r.def.when || r.def.when()));
    if (!want) { if (this.active) this._leave(); this._benches(); return; }
    if (!r.brain) this._wake(r, zn);
    if (this.brain !== r.brain) { this.brain = r.brain; this.zone = zn; this._snap = true; }
    if (!this.active) this._arrive();
    const b = this.brain;
    b.setLevel(L);
    // what he can sense of you: only while you are really playing (not the title, not a debug camera)
    const p = g.player, playing = (g.started || g.test) && p && p.controlling && !this.escort;
    const senses = this._senses(playing ? this._you() : null);
    for (const e of b.update(dt, senses)) this._event(e);
    this._benches();
    this._pose(dt);
    // the drone: how uneasy his state is, how near he is, how spooky the level is
    const near = clamp(1 - this.distanceTo(g.camera.position) / T.droneReach, 0, 1);
    if (g.audio && g.audio.loop) g.audio.loop('attendantDrone', b.tension * L.drone * (0.35 + 0.65 * near));
  }

  // He comes into the building: at his spawn point, a creak far off, nothing more.
  _arrive() {
    this.active = true; this.top.visible = true; this._snap = true;
    this.game.events.emit('attendant', { type: 'arrive' });
    if (this.game.audio) this.game.audio.play('lanternCreak', { pos: this.root.position, volume: 0.8 });
  }
  _leave() {
    this.active = false; this.top.visible = false;
    this.lamp.level = this.lamp.target = 0;
    if (this.game.audio && this.game.audio.loop) this.game.audio.loop('attendantDrone', 0);
    this.game.events.emit('attendant', { type: 'leave' });
  }
  _wake(r, zn) {
    const d = r.def;
    r.brain = new AttendantBrain({ route: d, level: this.level, start: d.spawn || d.loop[0], seed: 1979 });
    this.brain = r.brain; this.zone = zn;
  }

  // ---- what he senses ------------------------------------------------------------------------
  _you() {
    const g = this.game, p = g.player, m = p.motor, T = this.T;
    const v = p.velocity, pos = p.position;
    // a splash: the feet went into water this frame, hard or soft
    const depth = Number.isFinite(m.depth) ? m.depth : -Infinity;
    if (this._prevDepth <= 0 && depth > 0 && this._lastYou) this._noise(eventNoise('splash', clamp(Math.abs(v.y) / 9, 0.15, 1)));
    this._prevDepth = depth;
    const hide = g.hide;
    const you = {
      x: pos.x, y: pos.y, z: pos.z, speed: Math.hypot(v.x, v.z), sprinting: !!m.sprinting, crouched: !!m.crouched, state: m.state,
      light: this._light(pos), flashlight: !!(p.flashlight && p.flashlight.on),
      hidden: !!(hide && hide.hidden), hideSpot: hide && hide.hidden ? hide.spot : null,
      submerged: Number.isFinite(m.depth) && m.depth - m.eye >= T.submerged,
    };
    this._lastYou = you;
    return you;
  }

  _noise(reach) {
    const p = this.game.player;
    if (!this.brain || !p || !this.active || this.escort) return;
    this.brain.noise(reach, p.position.x, p.position.y, p.position.z);
  }

  // How lit you are by the room, 0..1: the evening sun indoors, and lamps that are on near you.
  _light(pos) {
    const g = this.game, env = g.env;
    let l = env && env.sun ? clamp(env.sun.intensity / 9, 0, 1) : 0.5;
    for (const lamp of g.world.lamps || []) {
      const lv = lamp.level || 0; if (lv <= 0) continue;
      const d = lamp.pos.distanceTo(pos);
      l += lv * (lamp.power / 34) * Math.max(0, 1 - d / (lamp.range || 16)) * 0.6;
    }
    return clamp(l, 0, 1);
  }

  _senses(you) {
    if (!this._s) {
      const cols = () => this.game.world.colliders;
      this._s = {
        player: null,
        clear: (a, b) => this._clear(cols(), a, b),
        walls: (a, b) => this._walls(cols(), a, b),
        canWalk: (a, b) => this._canWalk(cols(), a, b),
      };
    }
    this._s.player = you;
    return this._s;
  }

  _clear(cols, a, b) {
    _v.set(b.x - a.x, b.y - a.y, b.z - a.z); const d = _v.length() - 0.15;
    if (d <= 0) return true;
    _ray.origin.set(a.x, a.y, a.z); _ray.direction.copy(_v).normalize();
    for (const bvh of cols) { const h = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, d); if (h && h.distance < d) return false; }
    return true;
  }

  // Walls between two points: every surface the line passes through, two to a wall.
  _walls(cols, a, b) {
    _v.set(b.x - a.x, b.y - a.y, b.z - a.z); const d = _v.length();
    if (d < 0.2) return 0;
    _ray.origin.set(a.x, a.y, a.z); _ray.direction.copy(_v).normalize();
    let hits = 0;
    for (const bvh of cols) { const hs = bvh.raycast(_ray, THREE.DoubleSide, 0, d); hits += hs ? hs.length : 0; }
    return Math.min(4, Math.ceil(hits / 2));
  }

  // Can he walk straight from a to b? Nothing in the way at knee and chest height, and floor all
  // along at about the height he walks at (no pool, no gallery edge, no stairs he would fall off).
  _canWalk(cols, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 0.05) return true;
    for (const hgt of [0.5, 1.3]) {
      _v.set(dx, b.y - a.y, dz); const d = _v.length();
      _ray.origin.set(a.x, a.y + hgt, a.z); _ray.direction.copy(_v).normalize();
      for (const bvh of cols) { const h = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, d); if (h && h.distance < d) return false; }
    }
    const top = Math.max(a.y, b.y) + 1.0;
    for (const k of [0.25, 0.5, 0.75, 1]) {
      const x = a.x + dx * k, z = a.z + dz * k, y = lerp(a.y, b.y, k);
      _w.set(x, top, z);
      const f = raycast(cols, _w, DOWN, 3.5, _hit);
      if (!f || Math.abs(f.point.y - y) > 0.5) return false;
    }
    return true;
  }

  // ---- his events ----------------------------------------------------------------------------
  _event(e) {
    const g = this.game, b = this.brain;
    g.events.emit('attendant', e);
    if (e.type === 'state') {
      // the warning: he stops, and the lantern's handle creaks as he lifts it
      if (e.to === 'listen' || e.to === 'search') this._creak(0.9);
    } else if (e.type === 'openLocker') {
      if (g.hide) g.hide.forceOut();
      if (g.audio) g.audio.play('lockerOpen', { pos: new THREE.Vector3(e.spot.x, e.spot.y + 1, e.spot.z), volume: 0.8 });
    } else if (e.type === 'caught') this._startEscort();
    void b;
  }

  _creak(volume = 0.5) { if (this.game.audio) this.game.audio.play('lanternCreak', { pos: this.lantern.position, volume }); }

  // The bench you last passed is where you will wake.
  _benches() {
    const g = this.game, zn = g.world && g.world.current ? g.world.current.name : null, r = zn && this.routes.get(zn);
    if (!r || !r.def.benches || !g.player || this.escort) return;
    const p = g.player.position;
    for (const bn of r.def.benches) {
      if (Math.hypot(p.x - bn.pos[0], p.z - bn.pos[2]) < this.T.benchReach && Math.abs(p.y - bn.pos[1]) < 1.5) this.lastBench = { zone: zn, id: bn.id };
    }
  }

  // ---- the catch -----------------------------------------------------------------------------
  // He holds your arm; you turn to his face; the picture goes dark; you come round on the bench.
  _startEscort() {
    const g = this.game, p = g.player;
    if (!p || this.escort) return;
    if (g.play && g.play.carried) g.play.drop();
    if (g.hide && g.hide.locker) g.hide.forceOut();
    this.escort = { phase: 'hold', t: 0 };
    this._fromPos.copy(g.camera.position); this._fromQuat.copy(g.camera.quaternion);
    this.pin = this.pin || { update: () => {} };       // holds the body; the camera is moved by _escortStep
    p.pin = this.pin;
    this.catches++;
  }

  _escortStep(dt) {
    const g = this.game, E = this.T.escort, es = this.escort, cam = g.camera, p = g.player;
    es.t += dt;
    if (es.phase === 'hold' || es.phase === 'fade') {
      // turn to him: his face, a little below (he is tall and stoops over you)
      const k = smoothstep(0, E.hold, es.t);
      this.head.getWorldPosition(_v); _v.y -= 0.05;
      _m.lookAt(this._fromPos, _v, cam.up); _q.setFromRotationMatrix(_m);
      cam.quaternion.slerpQuaternions(this._fromQuat, _q, k);
      // and you are drawn a step toward him
      _w.copy(_v).sub(this._fromPos).setY(0); const d = _w.length();
      if (d > 0.9) cam.position.copy(this._fromPos).addScaledVector(_w.normalize(), (d - 0.9) * 0.35 * k);
      cam.updateMatrixWorld();
      if (es.phase === 'hold' && es.t >= E.hold) { es.phase = 'fade'; es.t = 0; }
      else if (es.phase === 'fade') { this._fade(smoothstep(0, E.fade, es.t)); if (es.t >= E.fade) { es.phase = 'dark'; es.t = 0; this._fade(1); this._toBench(); } }
    } else if (es.phase === 'dark') {
      this._seat(0);
      if (es.t >= E.dark) {
        es.phase = 'wake'; es.t = 0;
        const line = WAKE_LINES[(this.catches - 1) % WAKE_LINES.length];
        if (g.ui) g.ui.subtitle(line, 7);
        g.events.emit('attendant', { type: 'wake', bench: this.lastBench && this.lastBench.id, line });
      }
    } else if (es.phase === 'wake') {
      this._fade(1 - smoothstep(0, E.wake, es.t));
      this._seat(0);
      if (es.t >= E.wake) { es.phase = 'stand'; es.t = 0; this._fade(0); }
    } else if (es.phase === 'stand') {
      const k = smoothstep(0, E.stand, es.t);
      this._seat(k);
      if (es.t >= E.stand) {
        // on your feet in front of the bench; your hands are your own again
        const bn = this._bench();
        if (p) {
          if (p.pin === this.pin) p.pin = null;
          p.teleport(this._standAt(bn), bn.yaw || 0, -0.08);
        }
        this.escort = null;
      }
    }
  }

  _bench() {
    const r = this.lastBench && this.routes.get(this.lastBench.zone);
    const list = r ? r.def.benches : [];
    return list.find((b) => b.id === this.lastBench.id) || list[0] || { pos: [0, 0, 0], yaw: 0 };
  }
  _standAt(bn) { const f = bn.yaw || 0; return [bn.pos[0] - Math.sin(f) * 0.62, bn.pos[1] + 0.02, bn.pos[2] - Math.cos(f) * 0.62]; }

  // While the screen is dark: your body to the bench, him back to his round, far away.
  _toBench() {
    const g = this.game, bn = this._bench(), p = g.player, b = this.brain;
    if (p && p.motor) { const s = this._standAt(bn); p.motor.teleport(s[0], s[1], s[2], bn.yaw || 0, 0); }
    if (p && p.flashlight && p.flashlight.on) p.flashlight.toggle(false);     // he switched it off for you
    if (b) {
      const far = b.nav.loop.filter((n) => Math.hypot(n.x - bn.pos[0], n.z - bn.pos[2]) >= this.T.farFromBench);
      const pick = far.length ? far[Math.floor(b.rnd() * far.length)] : b.nav.loop.reduce((a, c) => (Math.hypot(c.x - bn.pos[0], c.z - bn.pos[2]) > Math.hypot(a.x - bn.pos[0], a.z - bn.pos[2]) ? c : a));
      b.release(pick.id); this._snap = true;
    }
  }

  // The camera on the bench: seated (k = 0) rising to standing (k = 1).
  _seat(k) {
    const g = this.game, bn = this._bench(), cam = g.camera, f = bn.yaw || 0;
    const fx = -Math.sin(f), fz = -Math.cos(f);
    const seated = [bn.pos[0] + fx * 0.08, bn.pos[1] + 1.2, bn.pos[2] + fz * 0.08], st = this._standAt(bn);
    cam.position.set(lerp(seated[0], st[0], k), lerp(seated[1], st[1] + TUNING.player.eyeHeight, k), lerp(seated[2], st[2], k));
    // you look down at first (coming round), then up into the hall
    const pitch = lerp(-0.42, -0.08, smoothstep(0, 1, Math.min(1, this.escort.phase === 'stand' ? 1 : this.escort.t / Math.max(0.1, this.T.escort.wake))));
    cam.quaternion.setFromEuler(new THREE.Euler(pitch, f + Math.sin((g.time || 0) * 0.4) * 0.03, 0, 'YXZ'));
    cam.updateMatrixWorld();
  }

  _fade(v) {
    if (!this.fadeEl) return;
    this.fadeEl.style.opacity = v.toFixed(3);
    this.fadeEl.style.visibility = v > 0 ? 'visible' : 'hidden';
  }

  // ---- the figure ----------------------------------------------------------------------------
  // Where he stands, how he walks, where the lantern hangs. Walking is animated by code: the
  // legs swing with the distance he covers, the free arm swings against them, the coat sways.
  _pose(dt) {
    const g = this.game, b = this.brain, T = this.T, root = this.root;
    // stand on whatever floor is under him (steps, the dais), eased so a step is not a jump
    _w.set(b.pos.x, b.pos.y + 1.2, b.pos.z);
    const f = raycast(g.world.colliders, _w, DOWN, 4, _hit);
    const fy = f ? f.point.y : b.pos.y;
    if (this._snap) { root.position.set(b.pos.x, fy, b.pos.z); root.rotation.y = b.yaw; this._lastPos = null; this._snap = false; }
    const moved = this._lastPos ? Math.hypot(b.pos.x - this._lastPos.x, b.pos.z - this._lastPos.z) : 0;
    this._lastPos = { x: b.pos.x, z: b.pos.z };
    root.position.x = b.pos.x; root.position.z = b.pos.z;
    root.position.y += (fy - root.position.y) * Math.min(1, dt * 12);
    root.rotation.y = b.yaw;
    // the walk cycle: half a turn of the phase per step
    const stride = T.stepStride;
    this._walkPhase += (moved / stride) * Math.PI;
    const moving = moved > 1e-4 && dt > 0 ? clamp(moved / dt / 1.2, 0, 1.4) : 0;
    this._gait = (this._gait || 0) + (moving - (this._gait || 0)) * Math.min(1, dt * 6);
    const s = Math.sin(this._walkPhase), c = Math.cos(this._walkPhase), gait = this._gait;
    const B = this.bones;
    B.thighR.rotation.x = 0.38 * s * gait; B.thighL.rotation.x = -0.38 * s * gait;
    B.shinR.rotation.x = -Math.max(0, -c) * 0.55 * gait - 0.05; B.shinL.rotation.x = -Math.max(0, c) * 0.55 * gait - 0.05;
    B.hips.position.y = this._hipY + Math.abs(c) * 0.025 * gait - 0.012 * gait;
    B.spine.rotation.x = 0.06 + 0.04 * gait;            // he stoops a little, more when he walks
    B.spine.rotation.y = 0.05 * s * gait;
    // the free left arm swings against the legs; the right holds the lantern out, or up when he looks
    B.armL.rotation.x = -0.3 * s * gait; B.armL.rotation.z = -0.06; B.foreL.rotation.x = 0.25 + 0.1 * gait;
    if (b.state === 'escort') { B.armL.rotation.x = 0.75; B.foreL.rotation.x = 0.55; B.armL.rotation.z = 0.12; }   // his hand on your arm
    const up = b.lanternUp;
    B.armR.rotation.x = lerp(0.12 + 0.06 * s * gait, 0.95, up); B.armR.rotation.z = lerp(0.1, 0.05, up);
    B.foreR.rotation.x = lerp(0.12, 0.95, up);
    B.head.rotation.y = clamp(b.lookYaw, -0.9, 0.9);
    B.head.rotation.x = up > 0.5 ? -0.05 : 0.08;
    root.updateMatrixWorld(true);
    // footsteps and the creaking handle
    if (gait > 0.2) {
      const step = Math.floor(this._walkPhase / Math.PI);
      if (step !== this._stepAt) { this._stepAt = step; if (g.audio) g.audio.play('attendantStep', { pos: root.position, volume: 0.9 }); }
      this._creakIn -= dt;
      if (this._creakIn <= 0) { const [lo, hi] = T.creakEvery; this._creakIn = lo + Math.random() * (hi - lo); this._creak(0.45); }
    }
    // the lantern hangs from his right hand and swings like a pendulum, pushed by his steps
    this.handR.getWorldPosition(_v);
    const sw = this._swing, kick = (Math.cos(this._walkPhase * 2) * 2.2 + (moving - (this._moving0 || 0)) * 10) * gait;
    this._moving0 = moving;
    sw.v += (-28 * sw.a - 2.2 * sw.v + kick * 0.6) * dt; sw.a += sw.v * dt;
    sw.w += (-28 * sw.b - 2.2 * sw.w + s * 1.4 * gait) * dt; sw.b += sw.w * dt;
    const L = this.lantern;
    L.position.copy(_v);
    L.rotation.set(clamp(sw.a, -0.5, 0.5), b.yaw, clamp(sw.b, -0.4, 0.4), 'YXZ');
    L.updateMatrixWorld(true);
    // the flame: never quite steady
    this.glass.getWorldPosition(this.lamp.pos);
    const fl = 0.86 + 0.1 * Math.sin(g.time * 9.1) * Math.sin(g.time * 3.7 + 1) + 0.04 * Math.sin(g.time * 23);
    this.lamp.level = this.lamp.target = fl; this.lamp.at = 0;
    this.halo.position.copy(this.lamp.pos);
    this.halo.material.opacity = 0.55 + 0.25 * fl;
  }

  _figure() {
    const g = this.game, T = this.T;
    const root = (this.root = new THREE.Group()); root.name = 'attendant';
    const { mesh, bones, hand } = buildBody(T);
    this.body = mesh; this.bones = bones; this.handR = hand; this.head = bones.head; this._hipY = bones.hips.position.y;
    root.add(mesh);
    // the lantern lives in the scene (not under the arm): it hangs straight down whatever the arm does
    const { group, glass, frame } = buildLantern(g);
    this.lantern = group; this.glass = glass; this.frame = frame;
    // its glow: a soft halo that makes it read from across a dark hall (drawn with the dust, layer 2)
    const halo = (this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(3.2, 1.9, 0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
    halo.scale.setScalar(0.75); halo.layers.set(2); halo.renderOrder = 7;
    for (const o of [mesh, frame, glass]) o.layers.set(3);     // drawn, but left out of the light probes
    // all three in world space under one switch: the lantern and its glow are placed each frame
    const top = (this.top = new THREE.Group()); top.name = 'attendantAll'; top.visible = false;
    root.visible = true; top.add(root, group, halo);
    if (g.scene) g.scene.add(top);
    // the lantern's flame as one of the lamps: the pool of real lights may give it one of theirs
    this.lamp = { pos: new THREE.Vector3(), mesh: glass, color: new THREE.Color(0xffa45a), power: T.lanternPower, range: T.lanternRange, group: 'lantern', on: true, level: 0, priority: T.lanternPriority };
    if (g.lamps && g.lamps.addZone) g.lamps.addZone({ name: 'attendant', lamps: [this.lamp] });
    this.lamp.level = this.lamp.target = 0;
  }

  // His materials are first drawn when he walks in, after the first token. Building their
  // shaders then would freeze the game for a moment at exactly that moment, so they are built
  // while loading (the first update runs before the loading screen goes; see lamps.js, same idea).
  _precompile() {
    this._compiled = true;
    const g = this.game, r = g.renderer;
    if (!r || !g.camera || !g.scene) return;
    const was = this.top.visible, prev = r.getRenderTarget(), rt = g.post && g.post._rt ? g.post._rt(4, 4, { depth: true }) : null;
    this.top.visible = true; this.glass.material = g.mats.lampOn;
    try { if (rt) r.setRenderTarget(rt); r.compile(this.top, g.camera, g.scene); } catch (e) { /* only a speed-up */ }
    this.top.visible = was; this.glass.material = this.lamp.baseMat || this.glass.material;
    r.setRenderTarget(prev);
    if (rt) rt.dispose();
  }

  _overlay() {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('ui'); if (!root) return;
    const el = (this.fadeEl = document.createElement('div'));
    el.className = 'hs-fade'; el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '1', pointerEvents: 'none', opacity: '0', visibility: 'hidden',
      background: 'radial-gradient(ellipse at 50% 55%, #0d0b09 0%, #050505 75%, #020202 100%)' });
    const hud = root.querySelector('.hs-hud');
    if (hud) root.insertBefore(el, hud); else root.appendChild(el);
  }
}

// ------------------------------------------------------------------------------- his body
// One skinned mesh, one material, coloured per vertex: so the whole man is one draw call. Built
// from simple shapes, each fixed to one bone; the coat's skirt is shared between the hips and
// the legs, so it sways as he walks. Figure space: feet at y = 0, facing -z (north).
function buildBody(T) {
  const C = {
    coat: [0.022, 0.026, 0.034], coatHi: [0.03, 0.034, 0.045], cap: [0.016, 0.02, 0.03], brass: [0.5, 0.36, 0.13],
    skin: [0.36, 0.28, 0.23], glove: [0.52, 0.5, 0.45], trousers: [0.02, 0.02, 0.025], boot: [0.012, 0.01, 0.01], grey: [0.3, 0.3, 0.29],
  };
  const H = T.height / 1.94;          // everything below is for a 1.94 m man; scaled to the tuning
  // bones (positions relative to their parents)
  const bone = (name, x, y, z, parent) => { const b = new THREE.Bone(); b.name = name; b.position.set(x * H, y * H, z * H); if (parent) parent.add(b); return b; };
  const root = bone('root', 0, 0, 0);
  const hips = bone('hips', 0, 1.02, 0, root);
  const spine = bone('spine', 0, 0.06, 0, hips);
  const head = bone('head', 0, 0.68, 0, spine);                 // the neck's pivot, at 1.76
  const armR = bone('armR', 0.2, 0.47, 0, spine), foreR = bone('foreR', 0, -0.31, 0, armR);
  const armL = bone('armL', -0.2, 0.47, 0, spine), foreL = bone('foreL', 0, -0.31, 0, armL);
  const thighR = bone('thighR', 0.095, -0.04, 0, hips), shinR = bone('shinR', 0, -0.47, 0, thighR);
  const thighL = bone('thighL', -0.095, -0.04, 0, hips), shinL = bone('shinL', 0, -0.47, 0, thighL);
  const handR = bone('handR', 0, -0.29, -0.01, foreR);
  const list = [root, hips, spine, head, armR, foreR, armL, foreL, thighR, shinR, thighL, shinL, handR];
  const idx = (b) => list.indexOf(b);
  root.updateMatrixWorld(true);
  const world = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);

  const parts = [];   // { geo, color, weights(x, y, z) -> [[boneIndex, w], ...] }
  const add = (geo, color, b, weights = null) => parts.push({ geo, color, weights: weights || (() => [[idx(b), 1]]) });
  const at = (geo, x, y, z) => geo.translate(x * H, y * H, z * H);
  // the long coat: a lathe of radius against height, flattened front to back, buttoned to the throat
  const prof = [[0.0, 0.4], [0.27, 0.4], [0.25, 0.62], [0.215, 0.85], [0.18, 1.04], [0.195, 1.12], [0.205, 1.3], [0.215, 1.43], [0.2, 1.5], [0.13, 1.56], [0.075, 1.6], [0.0, 1.6]];
  const coat = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * H, y * H)), 18);
  coat.scale(1, 1, 0.68);
  const ti = idx(thighR), tl = idx(thighL), hi = idx(hips), si = idx(spine);
  add(coat, C.coat, null, (x, y) => {
    const yy = y / H;
    if (yy > 1.1) return [[si, 1]];
    if (yy > 0.98) return [[hi, 1]];
    // the skirt: more and more on the legs toward the hem, each side on its own leg
    const w = clamp((0.98 - yy) / 0.55, 0, 1) * 0.6, side = clamp(x / (0.25 * H), -1, 1);
    return [[hi, 1 - w], [ti, w * (0.5 + 0.5 * side)], [tl, w * (0.5 - 0.5 * side)]];
  });
  // a belt, two rows of brass buttons, the high collar, shoulder boards
  add(at(new THREE.CylinderGeometry(0.186 * H, 0.186 * H, 0.05 * H, 18).scale(1, 1, 0.7), 0, 1.05, 0), C.boot, hips);
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) add(at(new THREE.SphereGeometry(0.012 * H, 6, 4), sx * 0.055, 1.42 - i * 0.11, -0.148 + i * 0.006), C.brass, spine);
  add(at(new THREE.CylinderGeometry(0.075 * H, 0.085 * H, 0.08 * H, 14), 0, 1.62, 0), C.coatHi, spine);
  for (const sx of [-1, 1]) add(at(new THREE.BoxGeometry(0.1 * H, 0.02 * H, 0.1 * H), sx * 0.15, 1.535, 0), C.coatHi, spine);
  // the head: a long face, grey moustache; the cap: crown, band, a peak that shades the eyes, a badge
  const headY = 1.76;
  add(at(new THREE.SphereGeometry(0.095 * H, 14, 10).scale(0.88, 1.18, 0.95), 0, headY + 0.06, 0), C.skin, head);
  add(at(new THREE.BoxGeometry(0.07 * H, 0.016 * H, 0.025 * H), 0, headY + 0.015, -0.085), C.grey, head);
  add(at(new THREE.CylinderGeometry(0.112 * H, 0.1 * H, 0.085 * H, 16), 0, headY + 0.165, 0.005), C.cap, head);
  add(at(new THREE.CylinderGeometry(0.104 * H, 0.104 * H, 0.03 * H, 16), 0, headY + 0.115, 0.005), C.coatHi, head);
  add(at(new THREE.CylinderGeometry(0.075 * H, 0.075 * H, 0.008 * H, 14, 1, false, Math.PI * 0.5, Math.PI).rotateY(0).scale(1.2, 1, 1), 0, headY + 0.1, -0.075), C.boot, head);
  add(at(new THREE.BoxGeometry(0.03 * H, 0.025 * H, 0.008 * H), 0, headY + 0.165, -0.11), C.brass, head);
  add(at(new THREE.CylinderGeometry(0.045 * H, 0.05 * H, 0.08 * H, 10), 0, 1.66, 0), C.skin, spine);   // the neck, inside the collar
  // arms: coat sleeves, a cuff, white cotton gloves
  for (const [arm, fore, sx] of [[armR, foreR, 1], [armL, foreL, -1]]) {
    const a = world(arm), f = world(fore);
    add(new THREE.CylinderGeometry(0.052 * H, 0.058 * H, 0.33 * H, 10).translate(a.x, (a.y + f.y) / 2, a.z), C.coat, arm);
    add(new THREE.CylinderGeometry(0.044 * H, 0.05 * H, 0.27 * H, 10).translate(f.x, f.y - 0.135 * H, f.z), C.coat, fore);
    add(new THREE.CylinderGeometry(0.05 * H, 0.05 * H, 0.03 * H, 10).translate(f.x, f.y - 0.255 * H, f.z), C.coatHi, fore);
    add(new THREE.SphereGeometry(0.042 * H, 10, 8).scale(0.9, 1.25, 0.7).translate(f.x + sx * 0.003, f.y - 0.31 * H, f.z), C.glove, fore);
  }
  // legs: dark trousers (mostly under the coat), long black boots
  for (const [thigh, shin] of [[thighR, shinR], [thighL, shinL]]) {
    const t = world(thigh), s = world(shin);
    add(new THREE.CylinderGeometry(0.068 * H, 0.078 * H, 0.47 * H, 10).translate(t.x, (t.y + s.y) / 2, t.z), C.trousers, thigh);
    add(new THREE.CylinderGeometry(0.052 * H, 0.062 * H, 0.38 * H, 10).translate(s.x, s.y - 0.19 * H, s.z), C.trousers, shin);
    add(new THREE.BoxGeometry(0.095 * H, 0.08 * H, 0.27 * H).translate(s.x, 0.04 * H, s.z - 0.045 * H), C.boot, shin);
  }

  // one geometry: positions, normals, colours, and the bone weights of every corner
  const geos = parts.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), si4 = new Uint16Array(n * 4), sw4 = new Float32Array(n * 4);
  let o = 0;
  geos.forEach((g, gi) => {
    const P = g.attributes.position, N = g.attributes.normal, part = parts[gi];
    for (let i = 0; i < P.count; i++, o++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      pos.set([x, y, z], o * 3); nor.set([N.getX(i), N.getY(i), N.getZ(i)], o * 3);
      // a little grime low on the coat, a hint of wear: no surface is one flat colour
      const grime = part.color === C.coat ? 0.75 + 0.25 * smoothstep(0.4 * H, 1.0 * H, y) : 1;
      col.set(part.color.map((v) => v * grime), o * 3);
      const ws = part.weights(x, y, z).filter(([, w]) => w > 1e-4).slice(0, 4);
      const sum = ws.reduce((s, [, w]) => s + w, 0) || 1;
      ws.forEach(([b, w], k) => { si4[o * 4 + k] = b; sw4[o * 4 + k] = w / sum; });
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si4, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw4, 4));
  const mat = patchStandard(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.0 }));
  mat.name = 'attendant';
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = 'attendantBody';
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 0.5;
  const bones = { root, hips, spine, head, armR, foreR, armL, foreL, thighR, shinR, thighL, shinL };
  return { mesh, bones, hand: handR };
}

// ------------------------------------------------------------------------------- his lantern
// An oil lantern of black iron: a wire handle, a vented cap, four corner posts, a glass globe,
// a round base. Lantern space: the handle's top at the origin, hanging down (-y).
function buildLantern(game) {
  const parts = [];
  const add = (g) => parts.push(g.index ? g.toNonIndexed() : g);
  add(new THREE.TorusGeometry(0.045, 0.004, 5, 14, Math.PI).rotateX(Math.PI).translate(0, -0.045, 0));
  add(new THREE.ConeGeometry(0.06, 0.05, 10).translate(0, -0.075, 0));
  add(new THREE.CylinderGeometry(0.02, 0.025, 0.02, 8).translate(0, -0.05, 0));
  add(new THREE.CylinderGeometry(0.068, 0.068, 0.012, 12).translate(0, -0.103, 0));
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; add(new THREE.CylinderGeometry(0.004, 0.004, 0.15, 4).translate(Math.cos(a) * 0.058, -0.18, Math.sin(a) * 0.058)); }
  add(new THREE.CylinderGeometry(0.07, 0.075, 0.03, 12).translate(0, -0.268, 0));
  const geo = mergeGeos(parts);
  const iron = patchStandard(new THREE.MeshStandardMaterial({ color: 0x2c2722, roughness: 0.55, metalness: 0.7 }));
  iron.name = 'lanternIron';
  const frame = new THREE.Mesh(geo, iron); frame.castShadow = false;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.15, 12).translate(0, -0.18, 0), game.mats ? game.mats.lampOff : new THREE.MeshBasicMaterial());
  glass.name = 'lanternGlass';
  const group = new THREE.Group(); group.name = 'lantern';
  group.add(frame, glass);
  return { group, glass, frame };
}

function mergeGeos(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const size = geos[0].attributes[name].itemSize, arr = new Float32Array(n * size); let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

function glowTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.18, 'rgba(255,255,255,0.35)'); r.addColorStop(0.5, 'rgba(255,255,255,0.06)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
