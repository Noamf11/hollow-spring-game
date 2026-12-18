// Motor: how the player's body moves. Walking, sprinting, crouching, jumping, falling, climbing
// onto ledges, wading and swimming. No camera, no keyboard, no sound in here: it gets "intents"
// (what the player wants to do this frame) and moves a capsule through the world. That keeps it
// testable in Node (tests/unit/player*.test.js run this exact code).
//
// States:  'walk'  feet on the ground (also crouching and sprinting)
//          'air'   jumping or falling
//          'swim'  chest under water
//          'climb' pulling up onto a ledge or over a railing (a short animation)
//          'ladder' on a ladder: forward climbs (down while looking down), Space lets go
//
// Intent (all optional): { forward: -1..1, right: -1..1, jump: held, jumpPressed: this frame,
//                          crouch: held, sprint: held }
// Events (on(name, data)): 'jump', 'land' { speed, impact 0..1 }, 'enterWater' { x, y, z, strength },
//                          'climb' { kind, height }, 'climbEnd', 'stuck'
import { Vector3 } from 'three';
import { TUNING } from '../tuning.js';
import { Body } from '../physics/body.js';
import { findLedge } from '../physics/ledge.js';
import { raycast } from '../physics/capsule.js';
import { clamp, lerp, smoothstep } from '../util.js';

const _fwd = new Vector3(), _right = new Vector3(), _wish = new Vector3(), _v = new Vector3(), _start = new Vector3(), _a = new Vector3(), _dir = new Vector3(), _c = new Vector3();
const DOWN = new Vector3(0, -1, 0), _hit = { distance: 0, point: new Vector3(), ny: 0 };
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeIn = (t) => t * t;

export class Motor {
  constructor({ colliders = () => [], water = () => null, ladders = () => [], on = () => {}, tuning = TUNING.player } = {}) {
    this.T = tuning;
    this.ladders = ladders;      // function returning the ladders near the player (see b.ladder in builder.js)
    this.onLadder = null;        // the ladder held, in state 'ladder'
    this.water = water;          // function returning the water object (or null), see src/engine/water.js
    this.on = on;
    this.body = new Body({ radius: tuning.radius, height: tuning.height, groundY: tuning.slopeLimitY, stepHeight: tuning.stepHeight, colliders });
    this.position = this.body.feet;   // feet
    this.velocity = new Vector3();
    // The speed the player is asking for with the keys (flat, m/s). Not always the speed they
    // have: leaning into a crate you stand still but still push, and the physics reads this.
    this.wishVel = new Vector3();
    this.yaw = 0; this.pitch = 0;     // look direction (radians); yaw 0 looks north (-z)
    this.state = 'air';
    this.grounded = false;
    this.crouched = false;
    this.sprinting = false;
    this.breath = 1;
    this.time = 0;
    // water at the feet: depth below the surface (negative = above it, -Infinity = no water)
    this.depth = -Infinity; this.surfaceY = 0; this.waterInfo = null;
    this.eyeUnder = false;
    this.coyote = 0; this.jumpBuffer = 0; this.jumping = false; this.airSpeed = 0;
    this.climb = null;           // the ledge climb in progress
    this.stuckTime = 0;
    this.groundNormalY = 1; this.groundNx = 0; this.groundNz = 0;   // what we stand on
    this.stepped = 0;            // height of a step walked up this frame (the camera smooths it)
    this.fallStartY = 0;
    this.crouchK = 0;            // 0 standing .. 1 crouched (the body height follows an S-curve of it)
    this._wt = NaN; this._wx = NaN; this._wy = NaN; this._wz = NaN;   // where/when water was last asked
  }

  get height() { return this.body.height; }
  // Eye height above the feet for the current body height (crouching lowers it smoothly).
  get eye() {
    const T = this.T, k = clamp((this.body.height - T.crouchHeight) / (T.height - T.crouchHeight), 0, 1);
    return lerp(T.crouchEye, T.eyeHeight, k);
  }
  get floatDepth() { return this.T.eyeHeight - this.T.floatEyes; }

  teleport(x, y, z, yaw = this.yaw, pitch = 0) {
    this.position.set(x, y, z); this.velocity.set(0, 0, 0); this.wishVel.set(0, 0, 0);
    this.yaw = yaw; this.pitch = pitch;
    this.body.height = this.T.height; this.crouched = false; this.crouchK = 0;
    this.state = 'air'; this.grounded = false; this.climb = null; this.onLadder = null; this.jumping = false;
    this.coyote = 0; this.jumpBuffer = 0; this.stuckTime = 0; this.fallStartY = y;
    this._sampleWater(true);
    this._probeGround(0.06);
  }

  // Look direction as a vector (for swimming along where you look).
  lookDir(out = new Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  step(dt, intent = {}) {
    if (!(dt > 0)) return;
    this.time += dt; this.stepped = 0;
    const T = this.T;
    if (intent.jumpPressed) this.jumpBuffer = T.jumpBuffer; else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    const prevDepth = this.depth;
    this._sampleWater();
    if (this.state !== 'climb' && this.state !== 'ladder') this._grabLadder(intent);
    if (this.state === 'climb') { this.wishVel.set(0, 0, 0); this._climb(dt); }
    else if (this.state === 'ladder') { this.wishVel.set(0, 0, 0); this._ladder(dt, intent); }
    else if (this.state === 'swim') this._swim(dt, intent);
    else this._land(dt, intent);
    this._sampleWater();
    // chest under water: the water carries you now
    if ((this.state === 'walk' || this.state === 'air') && this.depth > this.T.swimChest) {
      this.state = 'swim'; this.grounded = false; this.jumping = false;
    }
    // Splash when the feet go through the surface (falling in, or stepping down into the pool).
    if (prevDepth <= 0 && this.depth > 0 && this.waterInfo) {
      const strength = clamp(Math.max(0, -this.velocity.y) / 7 + Math.hypot(this.velocity.x, this.velocity.z) / 16, 0.12, 1);
      this.on('enterWater', { x: this.position.x, y: this.surfaceY, z: this.position.z, strength });
    }
    this._breathe(dt);
  }

  // ------------------------------------------------------------------------------------ water
  // Asks the water system about the spot where the feet are. Each answer is a new object, so the
  // question is asked only when it can have a new answer: the body moved, or time went on (the
  // level of a filling pool changes even when you stand still).
  _sampleWater(force = false) {
    const p = this.position;
    if (!force && this._wt === this.time && this._wx === p.x && this._wy === p.y && this._wz === p.z) return;
    this._wt = this.time; this._wx = p.x; this._wy = p.y; this._wz = p.z;
    const w = this.water && this.water();
    const q = w && w.query ? w.query(p.x, p.y, p.z) : null;
    this.waterInfo = q;
    if (q) { this.surfaceY = q.surfaceY; this.depth = q.surfaceY - this.position.y; } else this.depth = -Infinity;
  }

  _breathe(dt) {
    const T = this.T;
    const eyeDepth = this.waterInfo ? this.surfaceY - (this.position.y + this.eye) : -Infinity;
    // a little hysteresis, so a ripple at the eyes does not flicker between above and below
    this.eyeUnder = this.eyeUnder ? eyeDepth > -0.02 : eyeDepth > 0.03;
    if (this.eyeUnder) this.breath = Math.max(0, this.breath - dt / T.breath);
    else this.breath = Math.min(1, this.breath + dt / T.breathRefill);
  }

  // ---------------------------------------------------------------------------- crouching
  // The body shrinks quickly when you crouch and grows back when you let go, but only while
  // there is room above your head: under a low ceiling you stay crouched.
  // The height follows an S-curve (slow, fast, slow), not a straight line: the eye (which rides
  // on the body's height) then starts moving softly and settles softly, like a real head.
  _heightAt(k) { const T = this.T; return lerp(T.height, T.crouchHeight, k * k * (3 - 2 * k)); }

  _updateHeight(dt, wantCrouch) {
    const T = this.T, b = this.body;
    if (wantCrouch) this.crouchK = Math.min(1, this.crouchK + dt / T.crouchTime);
    else if (this.crouchK > 0) {
      const k = Math.max(0, this.crouchK - dt / T.standTime), h = this._heightAt(k);
      if (h <= b.height || b.fits(this.position, h, 0.002)) this.crouchK = k;   // room above the head?
    }
    b.height = this._heightAt(this.crouchK);
    this.crouched = b.height < T.height - 0.05;
  }

  // ------------------------------------------------------------------------------ on land
  _land(dt, intent) {
    const T = this.T, v = this.velocity;
    this._updateHeight(dt, !!intent.crouch);
    // what the player asks for, as a direction on the ground
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wish.set(0, 0, 0).addScaledVector(_fwd, intent.forward || 0).addScaledVector(_right, intent.right || 0);
    if (_wish.lengthSq() > 1) _wish.normalize();
    const wantSprint = !!intent.sprint && (intent.forward || 0) > 0.1 && !this.crouched;
    let speed = this.crouched ? T.crouchSpeed : wantSprint ? T.sprintSpeed : T.walkSpeed;
    // wading: water around the legs slows you down (ankle deep: hardly; waist deep: a lot)
    if (this.depth > 0) speed *= 1 - (1 - T.wadeSlowdown) * smoothstep(0.1, 1.0, this.depth);
    this.sprinting = wantSprint && this.grounded;
    this.wishVel.set(_wish.x * speed, 0, _wish.z * speed);

    // jumping: a press counts for a short while (jump buffer), and you may still jump a moment
    // after walking off an edge (coyote time). Both make the controls feel fair instead of exact.
    let jumpedNow = false;
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
      if (this.grounded && this._tryClimb('ground', null)) return;
      if (!this.crouched || this.body.fits(this.position, T.height)) {
        v.y = Math.sqrt(2 * T.gravity * T.jumpHeight);
        this.grounded = false; this.state = 'air'; this.jumping = true; jumpedNow = true;
        this.coyote = 0; this.jumpBuffer = 0; this.fallStartY = this.position.y;
        this.airSpeed = Math.max(T.walkSpeed, Math.hypot(v.x, v.z));
        this.on('jump');
      }
    }

    if (this.grounded) {
      // ground: speed up toward what is asked; with no keys, friction brings you to a stop
      const vx = v.x, vz = v.z;
      if (_wish.lengthSq() > 1e-6) {
        let dx = _wish.x * speed - vx, dz = _wish.z * speed - vz;
        const d = Math.hypot(dx, dz), max = T.groundAccel * dt;
        if (d > max) { dx *= max / d; dz *= max / d; }
        v.x += dx; v.z += dz;
      } else {
        const s = Math.hypot(vx, vz);
        if (s > 0) { const ns = Math.max(0, s - Math.max(s, T.stopSpeed) * T.groundFriction * dt); v.x *= ns / s; v.z *= ns / s; }
      }
      v.y = 0;
      this._groundMove(v.x * dt, v.z * dt, dt);
    } else {
      // air: you can steer, but not much (a jump is a commitment); momentum is kept
      if (_wish.lengthSq() > 1e-6) {
        const cap = Math.max(this.airSpeed, speed * T.airSteer);
        let dx = _wish.x * cap - v.x, dz = _wish.z * cap - v.z;
        // never brake below your take-off speed just because you steer
        const d = Math.hypot(dx, dz), max = T.airAccel * dt;
        if (d > max) { dx *= max / d; dz *= max / d; }
        v.x += dx; v.z += dz;
      }
      if (!jumpedNow) this.coyote = Math.max(0, this.coyote - dt);
      // letting go of jump early makes a small hop (only once per jump, only on the way up)
      if (this.jumping && !intent.jump && v.y > 0) { v.y *= T.jumpCutoff; this.jumping = false; }
      if (v.y <= 0) this.jumping = false;
      // Gravity, integrated exactly for constant acceleration (y += v t - g t^2 / 2), so a jump
      // peaks at exactly jumpHeight whatever the frame rate.
      const g = T.gravity * (v.y < 0 ? T.fallGravity : 1);
      let dy = v.y * dt - 0.5 * g * dt * dt;
      v.y -= g * dt;
      if (v.y < -T.maxFallSpeed) { v.y = -T.maxFallSpeed; dy = Math.max(dy, -T.maxFallSpeed * dt); }
      this._airMove(v.x * dt, dy, v.z * dt, _wish, dt);
    }
  }

  // Walking: slide along walls, walk up small steps, stay glued to the floor going downhill.
  _groundMove(dx, dz, dt) {
    const T = this.T, b = this.body, v = this.velocity;
    _start.copy(this.position);
    const want = Math.hypot(dx, dz);
    const c = b.move(dx, 0, dz, { vertical: true });
    const wall = this._clipWalls(c);
    if (wall && want > 1e-5) {
      const got = this._progress(_start, dx, dz);
      if (got < want * 0.9) this._stepUp(wall, dx, dz, got);
    }
    // stay on the ground: look for it below (as far as a step is high)
    if (!this._probeGround(T.stepHeight + 0.02)) {
      // walked off an edge: start falling, but allow a late jump for a moment
      this.state = 'air'; this.grounded = false; this.coyote = T.coyoteTime;
      this.airSpeed = Math.max(T.walkSpeed, Math.hypot(v.x, v.z)); this.fallStartY = this.position.y;
    } else if (this.groundNormalY < T.slopeLimitY) {
      // Only a corner holds us up (most of the body hangs past an edge). Nobody can stand like
      // that: unless you are walking onto it, you slip off, gently.
      const hl = Math.hypot(this.groundNx, this.groundNz);
      if (hl > 1e-3 && (_wish.x * this.groundNx + _wish.z * this.groundNz) / hl > -0.3) {
        b.move((this.groundNx / hl) * T.edgeSlip * dt, 0, (this.groundNz / hl) * T.edgeSlip * dt, { vertical: true });
      }
    }
    this._checkStuck(dt);
  }

  // Blocked by something low? Feel with a ray just past its face for a top no higher than a
  // step. If there is one and the body fits up there, rise onto it and walk on. (The camera
  // smooths the little lift away, see view.js, so stairs and kerbs do not jolt the view.)
  _stepUp(wall, dx, dz, got) {
    const T = this.T, b = this.body, r = T.radius;
    const hl = Math.hypot(wall.nx, wall.nz);
    if (hl < 0.5) return false;
    const nx = -wall.nx / hl, nz = -wall.nz / hl;
    _a.set(_start.x + nx * (r + 0.04), _start.y + T.stepHeight + 0.02, _start.z + nz * (r + 0.04));
    const hit = raycast(b.colliders(), _a, DOWN, T.stepHeight + 0.01, _hit);
    if (!hit || hit.ny < T.slopeLimitY) return false;
    const rise = hit.point.y - _start.y;
    if (rise < 0.01 || rise > T.stepHeight) return false;
    _v.copy(this.position);
    this.position.set(_start.x, hit.point.y + 0.003, _start.z);
    if (b.fits(this.position, b.height, 0.002)) {
      b.move(dx, 0, dz, { vertical: true });
      if (this._progress(_start, dx, dz) > got + 0.001) { this.stepped = rise; return true; }
    }
    this.position.copy(_v);
    return false;
  }

  // Looks for a floor up to `dist` below. If found, stands on it; if not, leaves the body where it was.
  _probeGround(dist) {
    _a.copy(this.position);
    const c = this.body.move(0, -dist, 0, { vertical: true, stopOnGround: true, maxStep: 0.05 });
    const g = c.ground();
    if (g) {
      this.grounded = true; this.groundNormalY = g.ny; this.groundNx = g.nx; this.groundNz = g.nz;
      if (this.state === 'air') this.state = 'walk';
      return true;
    }
    this.position.copy(_a);
    this.grounded = false;
    return false;
  }

  _progress(from, dx, dz) {
    const l = Math.hypot(dx, dz) || 1;
    return ((this.position.x - from.x) * dx + (this.position.z - from.z) * dz) / l;
  }

  // Removes the part of the velocity that goes into walls (and the ceiling). Returns the most
  // head-on wall touched, or null.
  _clipWalls(c) {
    const v = this.velocity, gy = this.T.slopeLimitY;
    let wall = null, best = 1;
    for (let i = 0; i < c.count; i++) {
      const n = c.list[i];
      if (n.ground || n.ny > gy) continue;
      if (n.ny < -0.3) { if (v.y > 0) { v.y = 0; this.jumping = false; } continue; }   // head bump
      const hl = Math.hypot(n.nx, n.nz) || 1, nx = n.nx / hl, nz = n.nz / hl;
      const into = v.x * nx + v.z * nz;
      if (into < 0) { v.x -= nx * into; v.z -= nz * into; }
      const facing = nx * _wish.x + nz * _wish.z;
      if (facing < best) { best = facing; wall = n; }
    }
    return wall;
  }

  _airMove(dx, dy, dz, wish, dt) {
    const T = this.T, v = this.velocity, b = this.body;
    const vy = v.y;
    const c = b.move(dx, dy, dz, { vertical: vy <= 0 });
    const wall = this._clipWalls(c);
    const g = c.ground();
    if (g && vy <= 0) {
      this.grounded = true; this.state = 'walk'; this.groundNormalY = g.ny; this.groundNx = g.nx; this.groundNz = g.nz;
      const speed = -vy;
      v.y = 0; this.jumping = false;
      // how hard was it? A normal jump lands at about 0.45, a fall from the gallery at 1.
      const impact = clamp((speed - T.landSoft) / (T.landHard - T.landSoft), 0, 1);
      this.on('land', { speed, impact, drop: this.fallStartY - this.position.y });
      return;
    }
    // Moving into a ledge in the air (a jump that was a bit short): grab it and pull up.
    if (wall && v.y > -T.grabMaxFall && wish.lengthSq() > 0.1) {
      const hl = Math.hypot(wall.nx, wall.nz) || 1;
      if ((wall.nx * wish.x + wall.nz * wish.z) / hl < -0.4) this._tryClimb('air', wall);
    }
    this._checkStuck(dt);
  }

  // ----------------------------------------------------------------------------- climbing
  // mode: 'ground' (jump pressed while facing a ledge), 'air' (pushing into one mid-jump),
  // 'swim' (at the edge of a pool). `wall`: the wall touched, if any (climb straight at it).
  _tryClimb(mode, wall) {
    const T = this.T;
    if (wall) { const hl = Math.hypot(wall.nx, wall.nz) || 1; _dir.set(-wall.nx / hl, 0, -wall.nz / hl); }
    else _dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const L = findLedge(this.body.colliders(), this.position, _dir, {
      radius: T.radius, height: T.height, crouchHeight: T.crouchHeight, groundY: T.slopeLimitY, vaultDrop: T.vaultDrop,
      minH: mode === 'ground' ? T.mantleMin : 0.08, maxH: T.mantleReach,
      reach: T.radius + (mode === 'ground' ? 0.5 : mode === 'ladder' ? 0.8 : 0.32),
    });
    if (!L) return false;
    const rise = L.apexY - this.position.y;
    const k = clamp((rise - T.mantleMin) / (T.mantleReach - T.mantleMin), 0, 1);
    const dur = T.mantleTime * lerp(T.mantleTimeLow, T.mantleTimeHigh, k) * (L.kind === 'vault' ? T.vaultTimeK : 1) * (mode === 'swim' ? T.swimClimbTimeK : 1);
    this.climb = { kind: L.kind, from: this._climbStart(L.apexY, Math.max(this.body.height, L.climbHeight)), to: L.to, apexY: L.apexY, t: 0, dur, h0: this.body.height, h1: L.climbHeight, stand: L.stand, dir: _dir.clone() };
    this.state = 'climb'; this.grounded = false; this.jumping = false; this.jumpBuffer = 0; this.coyote = 0;
    this.on('climb', { kind: L.kind, height: rise });
    return true;
  }

  // Where the climb starts. The way up was checked for room only at its top (see findLedge).
  // Rising straight up along a wall, the body can still graze something that sticks out below
  // the edge (the lip of a pool's coping, a moulding): then it leans back from the wall, a couple
  // of centimetres at a time, just far enough that the whole way up is clear.
  _climbStart(apexY, h) {
    const p = this.position, from = p.clone(), b = this.body;
    const clear = () => { for (let y = p.y; y < apexY; y += 0.15) if (!b.fits(_c.set(from.x, y, from.z), h, 0.004)) return false; return true; };
    for (let back = 0; back <= this.T.climbLeanBack + 1e-6; back += 0.02) {
      from.set(p.x - _dir.x * back, p.y, p.z - _dir.z * back);
      if (clear()) return from;
    }
    return from.copy(p);   // nothing better: climb from where you are
  }

  // The climb is an animation, not physics: up first (hands on the edge, pulling), then over.
  // The path was checked for room before it started (see findLedge).
  _climb(dt) {
    const m = this.climb, T = this.T, p = this.position;
    m.t += dt;
    const u = Math.min(1, m.t / m.dur);
    const prevX = p.x, prevY = p.y, prevZ = p.z;
    // the body tucks in for the climb and unfolds at the end
    const hk = Math.min(1, u / 0.3);
    this.body.height = u < 0.7 ? lerp(m.h0, m.h1, hk) : lerp(m.h1, m.stand ? T.height : T.crouchHeight, (u - 0.7) / 0.3);
    const h = easeInOut(clamp((u - 0.28) / 0.72, 0, 1));
    const x = lerp(m.from.x, m.to.x, h), z = lerp(m.from.z, m.to.z, h);
    let y = m.from.y + (m.apexY - m.from.y) * easeOut(Math.min(1, u / 0.6));
    if (m.kind === 'vault') {
      y -= (m.apexY - m.to.y) * easeIn(clamp((u - 0.62) / 0.38, 0, 1));
      // Over the railing the tucked legs must not dip into it. The path was checked at a few
      // points only, so on the way down each step is tried first: where the body would sink into
      // the rail, it keeps its height for this frame and goes on moving over. (If it is still
      // up when the vault ends, it simply drops the rest of the way as a short fall.)
      if (y < prevY && !this.body.fits(_c.set(x, y, z), this.body.height, 0.005)) y = prevY;
    } else y += (m.to.y - m.apexY) * clamp((u - 0.8) / 0.2, 0, 1);
    p.set(x, y, z);
    this.crouched = this.body.height < T.height - 0.05;
    this.velocity.set((p.x - prevX) / dt, (p.y - prevY) / dt, (p.z - prevZ) / dt);
    if (u >= 1) {
      this.climb = null; this.state = 'walk';
      this.body.height = m.stand ? T.height : T.crouchHeight; this.crouched = !m.stand; this.crouchK = m.stand ? 0 : 1;
      // keep a little of the forward motion, so you flow on instead of stopping dead
      this.velocity.set(m.dir.x * T.climbExitSpeed, 0, m.dir.z * T.climbExitSpeed);
      if (!this._probeGround(0.08)) { this.state = 'air'; this.fallStartY = p.y; }
      this.on('climbEnd', { kind: m.kind });
    }
  }

  // ------------------------------------------------------------------------------ ladders
  // A ladder is taken by walking or swimming into it while looking at it, or, standing at its
  // top facing out over it, by crouching. On it the body hangs at arm's length from the rungs:
  // forward climbs up, or down while looking down (as one does on a real ladder); Space pushes
  // off. At the top the usual ledge climb pulls the body over the edge; at the bottom it lets go.
  _grabLadder(intent) {
    const list = this.ladders(); if (!list || !list.length) return;
    const p = this.position, T = this.T, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    for (const L of list) {
      const dx = p.x - L.x, dz = p.z - L.z, along = dx * L.nx + dz * L.nz, lat = dx * -L.nz + dz * L.nx;
      if (Math.abs(lat) > L.w + 0.15) continue;
      const facing = -(fx * L.nx + fz * L.nz);   // 1 = looking straight at the rungs
      // from below or the side: pushing into it, looking at it
      if ((intent.forward || 0) > 0.3 && facing > 0.5 && along > -0.05 && along < T.radius + 0.45 && p.y > L.y0 - (this.state === 'swim' ? 0.8 : 0.3) && p.y < L.y1 - 0.25) {
        this._takeLadder(L, p.y, lat); return;
      }
      // from the top: standing at its head, facing out over it, crouching
      if (intent.crouch && this.grounded && facing < -0.5 && along < 0.05 && along > -0.8 && Math.abs(p.y - L.y1) < 0.3) {
        this._takeLadder(L, L.y1 - Math.min(1.2, L.y1 - L.y0), lat); return;
      }
    }
  }

  _takeLadder(L, y, lat) {
    const a = this.T.radius + 0.12, l = clamp(lat, -L.w * 0.5, L.w * 0.5);
    this.position.set(L.x + L.nx * a - L.nz * l, y, L.z + L.nz * a + L.nx * l);
    this.velocity.set(0, 0, 0);
    this.onLadder = L; this.state = 'ladder'; this.grounded = false; this.jumping = false; this.climb = null;
    this.body.height = this.T.height; this.crouched = false; this.crouchK = 0;
    this.on('ladder', { id: L.id || null });
  }

  _ladder(dt, intent) {
    const L = this.onLadder, T = this.T, p = this.position, v = this.velocity;
    const leave = (vx, vy, vz) => {
      this.onLadder = null; this.state = 'air'; this.grounded = false; v.set(vx, vy, vz); this.fallStartY = p.y;
      this._sampleWater(true);
      if (this.depth > T.swimChest) this.state = 'swim';
    };
    if (this.jumpBuffer > 0) { this.jumpBuffer = 0; leave(L.nx * 2.2, 2.2, L.nz * 2.2); this.on('jump'); return; }
    const down = this.pitch < -0.45 ? -1 : 1;
    const vy = (intent.forward || 0) * down * T.ladderSpeed * (intent.sprint ? 1.5 : 1);
    const prevY = p.y;
    // in water the feet may hang below the lowest rung (a floating body is taken where it is)
    const foot = this.depth > 0 ? Math.min(L.y0, prevY) : L.y0;
    p.y = clamp(p.y + vy * dt, foot, L.y1);
    v.set(0, (p.y - prevY) / dt, 0);
    // near the top: over the edge with the ledge climb, as from the water
    if (vy > 0 && L.y1 - p.y < T.ladderTop && this._tryClimb('ladder', L)) { this.onLadder = null; return; }
    // at the foot, still stepping down: off
    if (vy < 0 && p.y <= foot + 1e-3) { leave(0, 0, 0); this._probeGround(0.08); }
  }

  // ------------------------------------------------------------------------------ swimming
  _swim(dt, intent) {
    const T = this.T, v = this.velocity, b = this.body;
    if (!this.waterInfo) { this.state = 'air'; this.grounded = false; this.fallStartY = this.position.y; return; }
    this._updateHeight(dt, false);   // C means "dive" in water, not crouch
    this.lookDir(_fwd);
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wish.set(0, 0, 0).addScaledVector(_fwd, intent.forward || 0).addScaledVector(_right, intent.right || 0);
    if (intent.jump) _wish.y += 1;
    if (intent.crouch) _wish.y -= 1;
    if (_wish.lengthSq() > 1) _wish.normalize();
    const speed = intent.sprint ? T.swimSprint : T.swimSpeed;
    this.wishVel.set(_wish.x * speed, 0, _wish.z * speed);
    // out of air: the body heads for the surface by itself (it is a game about calm, not drowning)
    if (this.breath <= 0) { _wish.x *= 0.3; _wish.z *= 0.3; _wish.y = 1; }
    // At the surface, swimming "up" cannot lift you out of the water: it fades out as the body
    // reaches its floating height.
    const floatD = this.floatDepth + Math.sin(this.time * 1.7) * 0.022;   // slow breathing bob
    if (_wish.y > 0) _wish.y = Math.min(_wish.y, Math.max(0, (this.depth - (floatD - 0.06)) * 3));
    const cur = this.waterInfo.current || [0, 0];
    // horizontal: stroke toward the wish; glide (drag) when not stroking
    if (Math.abs(_wish.x) + Math.abs(_wish.z) > 1e-3) {
      let dx = _wish.x * speed + cur[0] - v.x, dz = _wish.z * speed + cur[1] - v.z;
      const d = Math.hypot(dx, dz), max = T.swimAccel * dt;
      if (d > max) { dx *= max / d; dz *= max / d; }
      v.x += dx; v.z += dz;
    } else {
      const k = Math.exp(-T.swimDrag * dt);
      v.x = cur[0] + (v.x - cur[0]) * k; v.z = cur[1] + (v.z - cur[1]) * k;
    }
    // vertical: stroke up/down, or drift; buoyancy always pulls toward floating height
    if (Math.abs(_wish.y) > 1e-3) v.y += clamp(_wish.y * speed - v.y, -T.swimAccel * dt, T.swimAccel * dt);
    else v.y *= Math.exp(-T.swimDrag * dt);
    // (a diver deep down is weighted to float level: no pull toward a surface 30 m overhead)
    if (!this.waterInfo.neutral) v.y += T.buoyancy * clamp((this.depth - floatD) / 0.35, -1.6, 1) * dt;
    // a fast plunge (falling in from high up) is braked hard by the water
    const s = v.length();
    if (s > speed * 1.2) v.multiplyScalar(1 / (1 + T.plungeDrag * (s - speed) * dt));

    const c = b.move(v.x * dt, v.y * dt, v.z * dt);
    const wall = this._clipWalls(c);
    for (let i = 0; i < c.count; i++) if (c.list[i].ground && v.y < 0) v.y = 0;   // pool floor
    // climb out: push into the pool edge at the surface, or press jump while facing it
    const nearSurface = this.depth < this.floatDepth + 0.45;
    if (nearSurface && (intent.jumpPressed || this.jumpBuffer > 0 || (wall && (wall.nx * _wish.x + wall.nz * _wish.z) / (Math.hypot(wall.nx, wall.nz) || 1) < -0.4))) {
      if (this._tryClimb('swim', intent.jumpPressed || this.jumpBuffer > 0 ? null : wall)) return;
    }
    this._sampleWater();
    // touching bottom in shallower water: stand up and walk
    if (this.depth < T.swimChest - 0.1 && this._probeGround(0.05)) { this.state = 'walk'; return; }
    this._checkStuck(dt);
  }

  // ------------------------------------------------------------------------------- safety
  // Sunk deep into a wall for a while (it should not happen, but if it does, the player must not
  // be trapped): tell the owner, who puts the player back at the zone's start.
  _checkStuck(dt) {
    // (body.depth is how deep a move sank in before being pushed out, which is normal; only a
    // body that is STILL inside something after the push counts)
    const stuck = this.body.depth > 0.12 && this.body.penetration() > 0.1;
    if (stuck) this.stuckTime += dt; else this.stuckTime = 0;
    if (this.stuckTime > 0.5) { this.stuckTime = 0; this.on('stuck'); }
  }
}
