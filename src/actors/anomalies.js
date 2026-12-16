// The hunting anomalies in the game: their figures, their sounds, where they come from (rules:
// src/game/anomalies.js, numbers: TUNING.hunt.anomalies, design: docs/creatures.md).
//
//   new Anomalies(game, hunt)       made by the Hunt (src/actors/creature.js), which owns the kill
//   begin(kind) -> true | false     the director sent one; false: it cannot come here (the Hunt
//                                   sends the Understudy instead)
//   update(dt, senses)              every frame, after the Understudy's brain
//   hold(cam, face)                 while it has you: in front of your eyes; face <- where to look
//   vanish(why)                     gone at once (a kill's darkness, leaving the water, spooky off)
//   brain                           the one hunting now (AnomalyBrain), or null
//
// They are the Deep's own people, built with the same kit (src/actors/human.js) and the same
// material (withFigure: drowned colours, the lamp's near field squeezed), each one instanced mesh
// that changes its geometry when it changes pose: one draw call, and no new shader.
//   mannequin  a performer of the chorus in pale robes. It only moves while you are not looking,
//              and every time it has moved it stands in a different pose.
//   stagehand  a thin stagehand in a cap, scuttling upside down along whatever is over you, its
//              head turned right round so its face looks down at you.
//   risen      one of the audience. Every head in the rows turns to you at once, then the one
//              that has chosen you stands up out of its seat and drifts after you.
import * as THREE from 'three';
import { AnomalyBrain } from '../game/anomalies.js';
import { edgeSpots } from '../game/hunt.js';
import { posedGeo, figureLook } from '../world/zones/deep.sets.js';
import { TUNING } from '../tuning.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _ray = new THREE.Ray();

// How each is dressed and posed. `chest`: how far its feet are below the point the brain moves
// (about the chest, which is what has to reach you).
const LOOKS = {
  mannequin: {
    look: { wear: 'robe', top: [0.36, 0.34, 0.3], hair: '#2a221c', hairStyle: 'slick', mouth: 'open', height: 1.8, build: 'slight' },
    poses: ['chorus', 'sing', 'puppet', 'stand', 'reach'], chest: 1.2, seed: 31,
  },
  stagehand: {
    look: { wear: 'overalls', top: [0.07, 0.065, 0.06], bottom: [0.05, 0.05, 0.05], hat: 'cap', hair: '#141110', build: 'slight', thin: true, height: 1.86 },
    poses: ['crawl', 'crawl2', 'reach'], chest: 0, seed: 47,
  },
};

export class Anomalies {
  constructor(game, hunt) {
    this.game = game; this.hunt = hunt;
    this.T = TUNING.hunt.anomalies;
    this.brain = null; this.kind = null;
    this.brains = {};           // one brain per kind, kept (their dice carry on from attack to attack)
    this.figs = {};             // per kind: { geos: { pose: geo }, ... } built on first use
    this.pose = null; this.rec = null; this.crowd = null;
    this._gait = 0; this._ceil = { t: 0, y: null };
    const mat = game.mats && game.mats.figure;
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1, 0]), 4);
    this.mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), mat || new THREE.MeshBasicMaterial(), 1);
    this.mesh.name = 'anomaly'; this.mesh.visible = false; this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.setMatrixAt(0, new THREE.Matrix4());
    this.mesh.rotation.order = 'YXZ';
    if (game.scene) game.scene.add(this.mesh);
    // Every pose of every one of them is built now, while the game loads (about half a second):
    // built when an attack starts, it would freeze the game at the very moment of its warning.
    for (const kind of Object.keys(LOOKS)) this._build(kind);
    for (const k of RISERS) for (const p of ['follow', 'reach']) posedGeo(figureLook(k), p, { seed: 7, detail: 0.8, key: 'risen:' + k });
  }

  get present() { return !!(this.brain && this.brain.present); }

  // The director sent `kind`. Where it shows itself depends on what it is.
  begin(kind) {
    const g = this.game, eye = P(g.camera.position), look = P(g.camera.getWorldDirection(_v));
    const b = this.brains[kind] || (this.brains[kind] = new AnomalyBrain({ kind, level: this.hunt.level, seed: 1914 + kind.length }));
    b.setLevel(this.hunt.level);
    let at = null;
    if (kind === 'risen') {
      // one of the audience, in sight, a few rows away: no audience here, no risen
      const z = g.world && g.world.current, crowd = z && z.crowd;
      if (!crowd || !crowd.take) return false;
      const K = this.T.risen;
      const rec = crowd.take(eye, { min: K.minDist, max: K.rows, ok: (r) => this.hunt._clear(eye, r.head) && inSight(eye, look, r.head, 0.7) });
      if (!rec) return false;
      this.crowd = crowd; this.rec = rec;
      crowd.turn(eye);
      at = { x: rec.x, y: rec.y + LOOK_CHEST.risen, z: rec.z };
      this._riseYaw = Math.atan2(-rec.m.elements[8], -rec.m.elements[10]);   // the way its seat faces
    } else {
      const K = this.T[kind], C0 = TUNING.hunt.creature;
      // where it would like to show itself first; then anywhere at the lamp's edge, as the Understudy does
      const spots = [...edgeSpots(eye, look, b.rnd, { ...C0, appearDist: K.appear, appearAngle: K.appearAngle || C0.appearAngle }),
        ...edgeSpots(eye, look, b.rnd, { ...C0, appearDist: K.appear })];
      for (const s of spots) {
        // the stagehand somewhere over you (under whatever is there); the mannequin standing on the
        // floor, as it stood on its stage, or else just where the spot is
        let tries;
        if (kind === 'stagehand') { const up = this._ray({ x: s.x, y: eye.y, z: s.z }, 1, 6); tries = [{ x: s.x, y: eye.y + (up == null ? K.above : Math.max(0.9, Math.min(K.above, up - 0.4))), z: s.z }]; }
        else { const fy = this._down(s); tries = fy != null ? [{ x: s.x, y: fy + LOOKS.mannequin.chest, z: s.z }, s] : [s]; }
        for (const want of tries) {
          const c = this.hunt._swim(want, want);
          if (Math.hypot(c.x - want.x, c.z - want.z) < 0.5 && this.hunt._clear(eye, c)) { at = c; break; }
        }
        if (at) break;
      }
      if (!at) return false;
    }
    this.kind = kind; this.brain = b;
    b.begin(at);
    this._build(kind);
    this._setPose(kind === 'risen' ? null : LOOKS[kind].poses[0]);
    this.mesh.visible = kind !== 'risen';     // the risen is still in its seat, among the others
    for (const e of b.events) this._event(e);  // its tell: now, with the sound
    b.events = [];
    this._place(0);
    return true;
  }

  update(dt, s) {
    const b = this.brain; if (!b) return;
    b.setLevel(this.hunt.level);
    if (b.present) {
      if (this.kind === 'stagehand') s.ceiling = this._ceiling(dt, s.eye);
      for (const e of b.update(dt, s)) this._event(e);
      s.ceiling = undefined;
      if (b.state === 'gone') this._ended(b.why);
    }
    if (this.brain) this._place(dt);
  }

  // It has you: right in front of your eyes, reaching. Writes where your view is dragged to.
  hold(cam, face) {
    if (!this.brain) return face.copy(cam.position);
    if (this.pose !== 'reach') this._setPose('reach');
    cam.getWorldDirection(_w); _w.y *= 0.3; _w.normalize();
    const F = this.figs[this.kind], head = F.pivot;
    this.mesh.rotation.set(0, Math.atan2(_w.x, _w.z), 0);
    this.mesh.position.copy(cam.position).addScaledVector(_w, 0.62);
    this.mesh.position.y = cam.position.y - head[1] * 0.98;
    this.mesh.updateMatrixWorld();
    face.set(head[0], head[1], head[2]).applyMatrix4(this.mesh.matrixWorld);
    this.mesh.visible = true;
    return face;
  }

  vanish(why = 'abort') {
    const b = this.brain; if (!b) return;
    if (b.present) { b.why = why; b.vanish(); }
    this._gone();
  }

  // ---- what the brain says ---------------------------------------------------------------------
  _event(e) {
    const g = this.game, a = g.audio, h = this.hunt;
    const at = { x: this.brain.pos.x, y: this.brain.pos.y, z: this.brain.pos.z };
    if (e.type === 'tell') {
      if (a) a.play(this.kind === 'mannequin' ? 'limbCreak' : this.kind === 'stagehand' ? 'knuckles' : 'murmur', { pos: at });
      g.events.emit('hunt', { type: 'tell', kind: this.kind });
    } else if (e.type === 'creak') {
      // it has just moved: next time you look, it stands differently
      if (a) a.play('limbCreak', { pos: at });
      this._nextPose();
    } else if (e.type === 'tick') { if (a) a.play('knuckles', { pos: at, volume: 0.8 }); }
    else if (e.type === 'rise') {
      if (this.crowd && this.rec) this.crowd.hide(this.rec);
      this._setPose('follow'); this.mesh.visible = true;
      if (a) a.play('limbCreak', { pos: at, volume: 0.7 });
    } else if (e.type === 'stinger') { if (a) a.play('stinger'); }
    else if (e.type === 'seize') h._startKill(this);
    else if (e.type === 'state') {
      g.events.emit('hunt', { type: 'anomaly', kind: this.kind, to: e.to });
      if (this.kind === 'risen' && e.to === 'windup') this._setPose('reach');
      if (this.kind === 'risen' && e.to === 'hunt' && this.pose === 'reach') this._setPose('follow');
    }
  }

  // It gave up (an air pocket, too far, too long) or was sent away: the attack is over, you got away.
  _ended(why) {
    const g = this.game, h = this.hunt, kind = this.kind;
    this._gone();
    if (h.director.state === 'attack' && !h.kill) { h.director.end('escape'); g.events.emit('hunt', { type: 'escape', why, kind }); }
  }

  _gone() {
    if (this.crowd) { this.crowd.turn(null); if (this.rec) this.crowd.give(this.rec); }
    this.crowd = null; this.rec = null;
    this.mesh.visible = false;
    this.brain = null; this.kind = null;
  }

  // ---- the figure -------------------------------------------------------------------------------
  _build(kind) {
    if (kind === 'risen') {
      // the one that rises keeps its own look and cloth; only its pose is new
      const r = this.rec, look = figureLook(r.kind), tint = this.crowd.tintOf(r);
      this.figs.risen = this._geos(look, ['follow', 'reach'], 'risen:' + r.kind, 7);
      this.inst.array.set([tint[0], tint[1], tint[2], 0]); this.inst.needsUpdate = true;
      return;
    }
    if (!this.figs[kind]) { const L = LOOKS[kind]; this.figs[kind] = this._geos(L.look, L.poses, kind, L.seed); }
    this.inst.array.set([1, 1, 1, 0]); this.inst.needsUpdate = true;
  }

  // One geometry per pose, sharing nothing but this instance's numbers (hsInst).
  _geos(look, poses, key, seed) {
    const geos = {};
    let pivot = null;
    for (const p of poses) {
      const src = posedGeo(look, p, { seed, detail: 0.8, key }), g = new THREE.BufferGeometry();
      for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
      g.setAttribute('hsInst', this.inst);
      geos[p] = g;
      if (!pivot || p === 'reach') pivot = src.userData.pivot;
    }
    return { geos, pivot };
  }

  _setPose(p) {
    const F = this.figs[this.kind]; if (!F || !p || !F.geos[p]) return;
    this.pose = p; this.mesh.geometry = F.geos[p];
  }

  // The mannequin's new pose: a different one each time; the last few metres, always reaching.
  _nextPose() {
    const b = this.brain, eye = this.game.camera.position;
    const d = Math.hypot(b.pos.x - eye.x, b.pos.y - eye.y, b.pos.z - eye.z);
    if (d < 3.2) { this._setPose('reach'); return; }
    const list = LOOKS.mannequin.poses.filter((p) => p !== this.pose && p !== 'reach');
    this._setPose(list[Math.floor(b.rnd() * list.length)]);
  }

  // Where the figure is drawn, from where its brain is.
  _place(dt) {
    const b = this.brain, m = this.mesh, k = this.kind;
    if (!b || this.hunt.kill) return;
    const yaw = Math.atan2(b.facing.x, b.facing.z) + Math.PI;   // the kit's people face -z
    if (k === 'stagehand') {
      // upside down on what is above: its knees and hands up there, its back toward you
      if (b.moving) { this._gait += dt; if (this._gait > 0.13) { this._gait = 0; this._setPose(this.pose === 'crawl' ? 'crawl2' : 'crawl'); } }
      const drop = b.state === 'lunge' ? 1 : 0;
      m.rotation.set(-drop * 1.2, yaw, Math.PI);
      m.position.set(b.pos.x, b.pos.y + 0.42, b.pos.z);
    } else {
      // the mannequin turns to face you only while you are not looking, like everything else it does
      const turn = k !== 'mannequin' || !b.inView;
      if (k === 'risen' && b.state === 'tell') m.rotation.set(0, this._riseYaw || 0, 0);
      else if (turn) m.rotation.set(0, yaw, 0);
      const chest = k === 'risen' ? LOOK_CHEST.risen : LOOKS[k].chest;
      m.position.set(b.pos.x, b.pos.y - chest, b.pos.z);
    }
  }

  // The floor under a point (null: none within 8 m).
  _down(p) { const d = this._ray(p, -1, 8); return d == null ? null : p.y - d; }
  // How far straight up (dir 1) or down (-1) to the first solid thing; null: nothing within `max`.
  _ray(p, dir, max) {
    const cols = this.game.world && this.game.world.colliders; if (!cols) return null;
    _ray.origin.set(p.x, p.y, p.z); _ray.direction.set(0, dir, 0);
    let best = Infinity;
    for (const bvh of cols) { const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, max); if (hit && hit.distance < best) best = hit.distance; }
    return best < Infinity ? best : null;
  }

  // How high above you there is room (the first solid thing straight up), checked a few times a second.
  _ceiling(dt, eye) {
    const c = this._ceil; c.t -= dt;
    if (c.t > 0) return c.y;
    c.t = 0.3;
    const d = this._ray(eye, 1, 6);
    c.y = d == null ? null : eye.y + d;
    return c.y;
  }
}

// the seated kinds of the Deep's audiences (deep.sets.js FIGURES), any of which may be the one that rises
const RISERS = ['seatedSuit', 'seatedGown', 'seatedBlue', 'seatedBowed', 'seatedTurned', 'seatedTux', 'seatedFlapper'];
// the risen's chest above its seat's floor while it still sits, and its feet below it once up
const LOOK_CHEST = { risen: 1.15 };
const P = (o) => ({ x: o.x, y: o.y, z: o.z });
// within `cone` radians of where you look
function inSight(eye, look, p, cone) {
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, l = Math.hypot(dx, dy, dz) || 1;
  return (dx * look.x + dy * look.y + dz * look.z) / l > Math.cos(cone);
}
