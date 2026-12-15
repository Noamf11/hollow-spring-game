// Bodies: balls and other round things that fall, bounce, roll, float and can be kicked.
//
// Each body is a sphere. Every step it falls a little, then asks the zone's collision mesh
// "what is the closest surface point to my center?" (a BVH answers that quickly). If that point
// is closer than the radius, the ball is inside a wall or floor: push it out along the line to
// that point, and bounce the part of its speed that went into the surface. Doing this a few
// times per frame (substeps) keeps fast balls from passing through thin walls.
//
// In water a body gets lifted by the weight of the water it pushes aside (Archimedes): a beach
// ball, which is mostly air, floats high; a heavy ball sinks.
import * as THREE from 'three';
import { clamp } from '../util.js';
import { TUNING } from '../tuning.js';

// radius, bounce, friction, roll, airDrag, density, gravity: explained in src/tuning.js
const { kickPush, kickLift, ...defaults } = TUNING.bodies;
export const BODY_DEFAULTS = defaults;

const _n = new THREE.Vector3(), _hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
const _tri = new THREE.Triangle(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _axis = new THREE.Vector3(), _q = new THREE.Quaternion(), _rel = new THREE.Vector3();

export class Body {
  constructor(def) {
    Object.assign(this, BODY_DEFAULTS, def);
    this.pos = new THREE.Vector3().fromArray(def.pos || [0, 0, 0]);
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.ground = false;          // touching something below it this step
    this.sleep = 0;               // seconds spent almost still (then physics stops until disturbed)
    this.asleep = false;
    this.inWater = 0;             // 0..1 how much of it is under water
    this.held = false;            // carried by the player: physics off
  }
  wake() { this.asleep = false; this.sleep = 0; }
}

// Pushes `body` out of every collider it overlaps. Returns the largest push (0 = no contact).
export function collide(body, colliders) {
  let pushed = 0; body.ground = false;
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (const bvh of colliders) {
      const hit = bvh.closestPointToPoint(body.pos, _hit, 0, body.radius);
      if (!hit || hit.distance >= body.radius) continue;
      if (hit.distance > 1e-5) _n.subVectors(body.pos, hit.point).divideScalar(hit.distance);
      else {
        // the center is exactly on the surface: use the triangle's own facing
        const idx = bvh.geometry.index, P = bvh.geometry.attributes.position, f = hit.faceIndex * 3;
        const i0 = idx ? idx.getX(f) : f, i1 = idx ? idx.getX(f + 1) : f + 1, i2 = idx ? idx.getX(f + 2) : f + 2;
        _tri.set(_a.fromBufferAttribute(P, i0), _b.fromBufferAttribute(P, i1), _c.fromBufferAttribute(P, i2)).getNormal(_n);
      }
      const depth = body.radius - hit.distance;
      body.pos.addScaledVector(_n, depth + 1e-4);
      const vn = body.vel.dot(_n);
      if (vn < 0) {
        // split speed into "into the surface" and "along it"; bounce the first, rub the second
        const into = -vn;
        body.vel.addScaledVector(_n, into);                                   // now purely tangential
        body.vel.multiplyScalar(1 - body.friction * clamp(into / 6, 0, 1));
        body.vel.addScaledVector(_n, into > 0.6 ? into * body.bounce : 0);    // slow contacts do not bounce (no endless jitter)
        body.lastImpact = Math.max(body.lastImpact || 0, into);
      }
      if (_n.y > 0.6) body.ground = true;
      pushed = Math.max(pushed, depth); any = true;
    }
    if (!any) break;
  }
  return pushed;
}

export class Bodies {
  constructor() { this.list = []; }
  add(def) { const b = def instanceof Body ? def : new Body(def); this.list.push(b); return b; }
  remove(b) { const i = this.list.indexOf(b); if (i >= 0) this.list.splice(i, 1); }

  // colliders: MeshBVH list. water: object with query(x, y, z) (see engine/water.js) or null.
  // onSplash(body, x, y, z, strength), onImpact(body, speed): hooks for sound and ripples.
  update(dt, colliders, water = null, hooks = {}) {
    for (const b of this.list) {
      if (b.held) continue;
      if (b.asleep) {
        // asleep, but rising water must still lift it: look at the water now and then
        b.waterCheck = (b.waterCheck || 0) - dt;
        if (water && b.waterCheck <= 0) {
          b.waterCheck = 0.25;
          const q = water.query(b.pos.x, b.pos.y, b.pos.z);
          if (q && q.depth + b.radius > 0.005 && !(b.density > 1 && b.inWater)) b.wake();
        }
        if (b.asleep) continue;
      }
      // Steps no longer than half the radius, so even a small fast thing (the handwheel falling
      // from the gallery on a slow computer) cannot jump through a thin floor between two steps.
      const speed = b.vel.length();
      const steps = clamp(Math.ceil((speed * dt) / (b.radius * 0.5)), 1, 32), h = dt / steps;
      b.lastImpact = 0;
      for (let s = 0; s < steps; s++) {
        // forces: gravity, air, water
        b.vel.y -= b.gravity * h;
        b.vel.multiplyScalar(Math.exp(-b.airDrag * h));
        const q = water ? water.query(b.pos.x, b.pos.y, b.pos.z) : null;
        const wasIn = b.inWater;
        if (q) {
          // q.depth = how far the center is below the surface (negative above it)
          const sub = clamp((q.depth + b.radius) / (2 * b.radius), 0, 1);
          b.inWater = sub;
          if (sub > 0) {
            b.vel.y += (b.gravity / b.density) * sub * h;                    // lift = weight of water pushed aside
            b.vel.multiplyScalar(Math.exp(-(1.2 + 2.5 * sub) * h));          // water is thick: everything slows
            if (q.current) { b.vel.x += (q.current[0] - b.vel.x) * 0.8 * h; b.vel.z += (q.current[1] - b.vel.z) * 0.8 * h; }
            if (wasIn === 0 && hooks.onSplash) hooks.onSplash(b, b.pos.x, q.surfaceY, b.pos.z, clamp(-b.vel.y / 6, 0.1, 1));
          }
        } else b.inWater = 0;
        b.pos.addScaledVector(b.vel, h);
        collide(b, colliders);
        if (b.ground) { const k = Math.exp(-b.roll * h); b.vel.x *= k; b.vel.z *= k; }
      }
      if (b.lastImpact > 1.2 && hooks.onImpact) hooks.onImpact(b, b.lastImpact);
      // rolling: a ball on the floor turns as it moves (axis = up x velocity)
      if (b.ground || b.inWater) {
        _axis.set(b.vel.z, 0, -b.vel.x); const v = _axis.length();
        if (v > 1e-4) { _q.setFromAxisAngle(_axis.divideScalar(v), (v * dt) / b.radius); b.quat.premultiply(_q); }
      }
      // fall asleep when still (saves work; anything touching it wakes it again)
      // (a floating thing bobs and drifts, so it stays awake; one that sank to the bottom may sleep)
      if (b.vel.lengthSq() < 0.0025 && (b.ground || b.inWater > 0.2)) {
        b.sleep += dt;
        if (b.sleep > 0.8 && (!b.inWater || (b.density > 1 && b.ground))) { b.asleep = true; b.vel.set(0, 0, 0); }
      }
      else b.sleep = 0;
      // fell out of the world: put it back where it started
      if (b.pos.y < -40) { b.pos.fromArray(b.home || b.pos.toArray()); b.vel.set(0, 0, 0); }
    }
  }

  // The player walking into a ball nudges it: a soft kick along the walking direction.
  // feet = player's feet position, vel = player's velocity, r = player's radius.
  // colliders: the walls. The push out of the player's body is at most part of the ball's radius
  // per frame and is followed by a wall check, so a ball caught between the player and a wall
  // stays against the wall instead of being pushed into it.
  kick(feet, vel, r = 0.3, height = 1.7, colliders = null) {
    for (const b of this.list) {
      if (b.held) continue;
      const cy = clamp(b.pos.y, feet.y, feet.y + height);
      _rel.set(b.pos.x - feet.x, b.pos.y - cy, b.pos.z - feet.z);
      const d = _rel.length(), min = r + b.radius;
      if (d >= min || d < 1e-5) continue;
      _rel.divideScalar(d);
      b.pos.addScaledVector(_rel, Math.min(min - d, b.radius * 0.45));
      if (colliders) collide(b, colliders);
      const into = vel.x * _rel.x + vel.z * _rel.z;
      if (into > 0) { b.vel.x += _rel.x * into * kickPush; b.vel.z += _rel.z * into * kickPush; b.vel.y += Math.min(2.5, into * kickLift) * (b.density < 0.3 ? 1 : 0.3); }
      b.wake();
    }
  }
}
