// air.js: the air in a room, as far as anyone can see it: the dust in a sunbeam stirring as you
// walk through it, a page on the floor lifting in a gust.
//
// Two things move the air:
//   - the wind (src/engine/wind.js through game.world.windAt(p, out), metres per second; a zone
//     without drafts has still air), which carries the dust along and lifts loose paper;
//   - "puffs": the air a body pushes aside. Walking pushes a little air ahead of you and leaves it
//     rolling behind you; a thing falling on the floor squeezes air out sideways. Each puff is a
//     ball of air (centre, radius) given a push (m/s), an outward burst and a roll (a swirl about
//     an axis), which slow down over `settle` seconds as real stirred air does.
//
// The dust (dust.js) reads the puffs as uniforms and moves each speck by them on the graphics
// card: offsetAt() below is the same sum in JavaScript, for tests and for anyone curious. The
// physics reads velocityAt() for paper (see src/physics/aero.js).
//
// Contract:
//   new Air(game)            game may be null (tests)
//   air.update(dt)           once a frame: ages the puffs, adds the player's, drifts the dust
//   air.stir(x, y, z, { vx, vy, vz, radius, burst, swirl, axis })   a puff of your own
//   air.knock(pos, speed, size)    something hit the floor or a wall: a puff there
//   air.velocityAt(x, y, z, out)   the air's motion there (wind + puffs), m/s, into out [x, y, z]
//   air.offsetAt(x, y, z, out)     how far the puffs have moved a speck of dust resting there (m)
//   air.uniforms             { uPuffA, uPuffB, uPuffC } (vec4 arrays) for shaders
//   air.windOff              { x, y, z }: how far the wind has carried the dust so far (m)
//   air.cost                 milliseconds the last update took (tests report it)
import * as THREE from 'three';
import { TUNING } from '../tuning.js';

export const PUFFS = 12;       // puffs alive at once (the dust shader loops over this many)

const _v = new THREE.Vector3();
const _wv = new THREE.Vector3();
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Air {
  constructor(game = null, T = TUNING.air) {
    this.game = game; this.T = T;
    // A fixed ring of puffs, reused oldest first: nothing is made while the game runs.
    this.puffs = Array.from({ length: PUFFS }, () => ({ on: false, x: 0, y: 0, z: 0, r: 1, vx: 0, vy: 0, vz: 0, burst: 0, swirl: 0, kx: 0, ky: 1, kz: 0, age: 0 }));
    this.next = 0;
    // What the shaders read (plain arrays: three.js takes a flat Float32Array for a vec4 array).
    this.uniforms = {
      uPuffA: { value: new Float32Array(PUFFS * 4) },    // centre x, y, z; 1 / radius²  (0 = empty)
      uPuffB: { value: new Float32Array(PUFFS * 4) },    // how far it has pushed the air (m); outward burst
      uPuffC: { value: new Float32Array(PUFFS * 4) },    // roll axis; roll angle (radians)
    };
    this.windOff = { x: 0, y: 0, z: 0 };
    this._walked = 0; this._gap = 0; this._feet = null;
    this.cost = 0;
    this._w = [0, 0, 0];
  }

  // The wind at a point (m/s) into out, or still air when there is no world (Node tests).
  windAt(x, y, z, out) {
    const w = this.game && this.game.world;
    const v = w && typeof w.windAt === 'function' ? w.windAt(_v.set(x, y, z), _wv) : null;
    if (v && Number.isFinite(v.x)) { out[0] = v.x; out[1] = v.y || 0; out[2] = v.z; } else { out[0] = out[1] = out[2] = 0; }
    return out;
  }

  // A puff of air at (x, y, z). o: { vx, vy, vz: the push (m/s); radius (m); burst: outward speed
  // at the radius (m/s); swirl: how far it rolls (radians); axis: [x, y, z] it rolls about }
  stir(x, y, z, o = {}) {
    const p = this.puffs[this.next]; this.next = (this.next + 1) % PUFFS;
    p.on = true; p.x = x; p.y = y; p.z = z; p.r = Math.max(0.05, o.radius ?? this.T.radius);
    p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.burst = o.burst || 0; p.swirl = o.swirl || 0; p.age = 0;
    const a = o.axis || [0, 1, 0], l = Math.hypot(a[0], a[1], a[2]) || 1;
    p.kx = a[0] / l; p.ky = a[1] / l; p.kz = a[2] / l;
    return p;
  }

  // Something hit a floor or a wall at `speed` m/s; size: about its radius (m).
  knock(pos, speed, size = 0.2) {
    const T = this.T, s = Math.min(1, speed / 6);
    if (s < 0.05) return;
    this.stir(pos.x, pos.y, pos.z, { radius: T.knockRadius + size * 2, vy: s * 0.5, burst: s * T.knockBurst * (0.5 + size * 2), swirl: s * 0.6 });
  }

  update(dt) {
    const t0 = now(), T = this.T, g = this.game;
    for (const p of this.puffs) if (p.on) { p.age += dt; if (p.age > T.life) p.on = false; }
    // the player's body pushing through the air: a puff every `stride` metres walked
    const pl = g && g.player;
    if (pl && pl.position && pl.enabled !== false && !g.freeCam && dt > 0) {
      const f = pl.position;
      if (!this._feet) this._feet = f.clone();
      const vx = (f.x - this._feet.x) / dt, vy = (f.y - this._feet.y) / dt, vz = (f.z - this._feet.z) / dt;
      this._feet.copy(f);
      const sp = Math.hypot(vx, vz);
      this._walked += sp * dt; this._gap -= dt;
      if (sp > T.minSpeed && sp < 20 && this._walked >= T.stride && this._gap <= 0) {
        this._walked = 0; this._gap = T.gap;
        // ahead of the chest, pushed along at a share of your speed, rolling over your shoulders
        // (about the level axis across your path, as the air does behind a walker)
        this.stir(f.x + vx * 0.12, f.y + T.bodyHeight, f.z + vz * 0.12, {
          radius: T.radius, vx: vx * T.carry, vy: Math.max(-2, Math.min(2, vy)) * T.carry, vz: vz * T.carry,
          swirl: T.swirl * sp, axis: [vz / sp, 0, -vx / sp],
        });
      }
    } else this._feet = null;
    // the wind carries all the dust along (dust.js wraps this into its travelling box)
    if (g && g.camera) {
      const w = this.windAt(g.camera.position.x, g.camera.position.y, g.camera.position.z, this._w), o = this.windOff;
      o.x += w[0] * dt * T.dustWind; o.y += w[1] * dt * T.dustWind; o.z += w[2] * dt * T.dustWind;
    }
    this._pack();
    this.cost = now() - t0;
  }

  // How far a puff of this age has moved its air: it rushes on, slows over `settle` seconds, and
  // in the second half of its life lets the dust drift back to where the room's own slow wander
  // takes it (the shader has no memory of where each speck was pushed).
  reach(age) {
    const T = this.T, tau = T.settle;
    const fade = age < T.life * 0.4 ? 1 : Math.max(0, 1 - (age - T.life * 0.4) / (T.life * 0.6));
    return tau * (1 - Math.exp(-age / tau)) * fade * fade * (3 - 2 * fade);
  }

  _pack() {
    const A = this.uniforms.uPuffA.value, B = this.uniforms.uPuffB.value, C = this.uniforms.uPuffC.value, tau = this.T.settle;
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[i], k = i * 4;
      if (!p.on) { A[k + 3] = 0; B[k] = B[k + 1] = B[k + 2] = B[k + 3] = 0; C[k + 3] = 0; continue; }
      const D = this.reach(p.age);
      A[k] = p.x; A[k + 1] = p.y; A[k + 2] = p.z; A[k + 3] = 1 / (p.r * p.r);
      B[k] = p.vx * D; B[k + 1] = p.vy * D; B[k + 2] = p.vz * D; B[k + 3] = (p.burst * D) / p.r;
      C[k] = p.kx; C[k + 1] = p.ky; C[k + 2] = p.kz; C[k + 3] = (p.swirl * D) / tau;
    }
  }

  // The same sum the dust shader does for each speck (keep the two alike).
  offsetAt(x, y, z, out) {
    const A = this.uniforms.uPuffA.value, B = this.uniforms.uPuffB.value, C = this.uniforms.uPuffC.value;
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < PUFFS * 4; k += 4) {
      if (A[k + 3] <= 0) continue;
      const rx = x - A[k], ry = y - A[k + 1], rz = z - A[k + 2];
      const w = Math.exp(-(rx * rx + ry * ry + rz * rz) * A[k + 3]);
      if (w < 0.01) continue;
      ox += w * (B[k] + B[k + 3] * rx); oy += w * (B[k + 1] + B[k + 3] * ry); oz += w * (B[k + 2] + B[k + 3] * rz);
      // the roll: the speck turned about the puff's axis (Rodrigues' rotation, less where it was)
      const th = C[k + 3] * w, c = Math.cos(th) - 1, s = Math.sin(th), kx = C[k], ky = C[k + 1], kz = C[k + 2];
      const kr = kx * rx + ky * ry + kz * rz;
      ox += rx * c + (ky * rz - kz * ry) * s - kx * kr * c;
      oy += ry * c + (kz * rx - kx * rz) * s - ky * kr * c;
      oz += rz * c + (kx * ry - ky * rx) * s - kz * kr * c;
    }
    out[0] = ox; out[1] = oy; out[2] = oz;
    return out;
  }

  // The air's motion at a point (m/s): the wind there plus every puff still moving.
  velocityAt(x, y, z, out) {
    this.windAt(x, y, z, out);
    const tau = this.T.settle;
    for (const p of this.puffs) {
      if (!p.on) continue;
      const rx = x - p.x, ry = y - p.y, rz = z - p.z;
      const w = Math.exp(-(rx * rx + ry * ry + rz * rz) / (p.r * p.r));
      if (w < 0.01) continue;
      const e = w * Math.exp(-p.age / tau), b = (e * p.burst) / p.r;
      out[0] += e * p.vx + b * rx; out[1] += e * p.vy + b * ry; out[2] += e * p.vz + b * rz;
    }
    return out;
  }

  // GLSL for the same offset (dust.js puts it into its vertex shader). Needs the three uniforms.
  static glsl() {
    return /* glsl */ `
uniform vec4 uPuffA[${PUFFS}], uPuffB[${PUFFS}], uPuffC[${PUFFS}];
vec3 airOffset(vec3 p) {
  vec3 o = vec3(0.0);
  for (int i = 0; i < ${PUFFS}; i++) {
    vec4 A = uPuffA[i];
    if (A.w <= 0.0) continue;
    vec3 r = p - A.xyz;
    float w = exp(-dot(r, r) * A.w);
    if (w < 0.01) continue;
    vec4 B = uPuffB[i], C = uPuffC[i];
    o += w * (B.xyz + B.w * r);
    float th = C.w * w, c = cos(th) - 1.0;
    o += r * c + cross(C.xyz, r) * sin(th) - C.xyz * dot(C.xyz, r) * c;
  }
  return o;
}`;
  }
}
