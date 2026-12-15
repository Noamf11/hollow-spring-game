// The slow camera behind the title screen.
//
// It visits the current zone's bookmarks (b.marks in the zone file) one after another. At each
// one the camera glides about a metre and a half over 17 seconds, the way a film camera on a
// dolly would, then the picture dips softly to a warm dark and opens on the next bookmark.
//
// Why dips and not one long flight from bookmark to bookmark: the straight line between two
// bookmarks often runs through a column or a gallery floor. A short glide around each bookmark
// can be checked against the walls (see _clearance) and never clips through anything.
//
// The drift only moves game.camera. It never touches the player, so starting the game hands
// the camera back to the player exactly where the player stands.
import * as THREE from 'three';
import { smoothstep, clamp } from '../util.js';

export const SHOT = 17;            // seconds at each bookmark
const DIP_IN = 2.2, DIP_OUT = 1.5;    // the picture opens from dark / sinks into dark at the ends
const MARGIN = 0.55;                  // keep the lens this far from any wall at the end of a glide

const _ray = new THREE.Ray(), _up = new THREE.Vector3(0, 1, 0);

// Which bookmarks make good title shots, in the order shown. Not every bookmark does: some were
// placed to check a corner of the lighting, not to be looked at for 17 seconds (in the Great
// Hall, 'aisle' stares at the blank underside of a staircase). A zone not listed here uses all
// of its bookmarks; a zone can also carry its own list as zone.titleMarks.
export const TITLE_MARKS = {
  greatHall: ['nave', 'poolside', 'vault', 'gallery', 'dais', 'high'],
};

export class TitleDrift {
  constructor(game) {
    this.game = game;
    this.shots = []; this.zone = null;
    this.i = 0; this.t = DIP_IN;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3();
  }

  // Plan one glide per bookmark of the current zone.
  plan() {
    const z = this.game.world && this.game.world.current;
    if (!z || this.zone === z) return;
    this.zone = z; this.shots = [];
    const marks = z.marks || {};
    const names = (z.titleMarks || TITLE_MARKS[z.name] || Object.keys(marks)).filter((n) => marks[n]);
    names.forEach((name, k) => {
      const m = marks[name], pos = new THREE.Vector3().fromArray(m.pos), look = new THREE.Vector3().fromArray(m.look);
      this.shots.push(Object.assign({ name, fov: m.fov }, this._glide(pos, look, k)));
    });
  }

  // Choose how the camera moves at one bookmark: sideways (a truck), forward (a push in),
  // back, or up. Bookmarks take turns starting with a different move, so the shots vary. The
  // first move with room for the whole glide wins; the bookmark itself sits at the middle of it.
  _glide(pos, look, k) {
    const fwd = new THREE.Vector3().subVectors(look, pos); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, _up).normalize();
    const moves = [
      { dir: right, len: 1.6, pan: 0.35 },
      { dir: fwd, len: 1.8, pan: 0 },
      { dir: right.clone().negate(), len: 1.6, pan: 0.35 },
      { dir: fwd.clone().negate(), len: 1.5, pan: 0 },
      { dir: _up.clone(), len: 0.8, pan: 0.5 },
    ];
    const order = moves.map((_, i) => moves[(i + k) % moves.length]);
    for (const scale of [1, 0.5]) {
      for (const mv of order) {
        const half = mv.len * scale * 0.5;
        if (this._clearance(pos, mv.dir, half + MARGIN) && this._clearance(pos, mv.dir.clone().negate(), half + MARGIN)) {
          const off = mv.dir.clone().multiplyScalar(half);
          return {
            from: pos.clone().sub(off), to: pos.clone().add(off),
            // the point looked at moves a little less than the camera: a gentle turn that shows depth
            lookFrom: look.clone().addScaledVector(off, -mv.pan), lookTo: look.clone().addScaledVector(off, mv.pan),
          };
        }
      }
    }
    return { from: pos.clone(), to: pos.clone(), lookFrom: look.clone(), lookTo: look.clone() };
  }

  // Is there nothing solid within `dist` metres of `from` in direction `dir`?
  _clearance(from, dir, dist) {
    const cols = (this.game.world && this.game.world.colliders) || [];
    _ray.origin.copy(from); _ray.direction.copy(dir).normalize();
    for (const bvh of cols) {
      if (!bvh || !bvh.raycastFirst) continue;
      const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, dist);
      if (hit && hit.distance < dist) return false;
    }
    return true;
  }

  // Start at bookmark `index`. `reveal` = open from dark (a cut); otherwise start fully visible
  // (the loading screen's own fade is the reveal then).
  begin(index = 0, reveal = true) {
    this.plan();
    this.i = this.shots.length ? ((index % this.shots.length) + this.shots.length) % this.shots.length : 0;
    this.t = reveal ? 0 : DIP_IN;
    this._place(true);
  }

  // Jump to the middle of a shot, where its bookmark sits (tests use this for a steady picture).
  settle(index = 0) { this.begin(index, false); this.t = SHOT / 2; this._place(true); }

  // Advance by dt seconds. Returns how dark the dip is right now (0 = clear picture, 1 = dark).
  update(dt) {
    if (!this.shots.length) { this.plan(); if (!this.shots.length) return 0; }
    this.t += dt;
    let cut = false;
    while (this.t >= SHOT) { this.t -= SHOT; this.i = (this.i + 1) % this.shots.length; cut = true; }
    this._place(cut);
    return this.veil();
  }

  veil() {
    const t = this.t;
    if (t < DIP_IN) return 1 - smoothstep(0, DIP_IN, t);
    if (t > SHOT - DIP_OUT) return smoothstep(SHOT - DIP_OUT, SHOT, t);
    return 0;
  }

  _place(cut) {
    const s = this.shots[this.i]; if (!s) return;
    const g = this.game, cam = g.camera;
    // The speed eases in and out, but never to a full stop: a held camera would feel frozen.
    const u = clamp(this.t / SHOT, 0, 1), e = u - Math.sin(u * Math.PI * 2) / (Math.PI * 2) * 0.6;
    this.pos.lerpVectors(s.from, s.to, e); this.look.lerpVectors(s.lookFrom, s.lookTo, e);
    // a breath of float, as if the camera were held, not bolted down
    const tt = g.time || 0;
    this.pos.y += Math.sin(tt * 0.37) * 0.018; this.look.x += Math.sin(tt * 0.23) * 0.03;
    cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(this.look);
    const fov = s.fov || (g.settings && g.settings.fov) || cam.fov;
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    // after a cut the picture's automatic exposure should not slowly swim from the old room's
    // brightness to the new one: let it settle at once, while the dip still hides it
    if (cut && g.post) g.post.snapAdapt = true;
  }
}
