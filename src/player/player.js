// The player's body in the game. Reads the keyboard and mouse, moves the body (motor.js),
// places the camera (view.js), holds the flashlight (flashlight.js) and makes the sounds of
// walking, landing and splashing.
//
// CONTRACT (main.js relies on exactly this):
//   new Player(game)            game.camera, game.world.colliders (MeshBVH list), game.water, game.audio
//   player.enabled              false = camera is moved by someone else (debug bookmarks, cutscenes)
//   player.update(dt)           read input, move, collide, place game.camera (eye position + look)
//                               Safe to call every frame: while enabled is false or game.freeCam is
//                               on it leaves the body and the camera alone, drops input meant for
//                               the body, and keeps the flashlight in the hand of whoever holds the
//                               camera (main.js calls it every frame for that reason).
//   player.teleport(pos, yaw = 0, pitch = 0)   pos = feet position [x, y, z]
//   player.syncFromCamera()     take position/look from game.camera (after a debug camera move)
//   player.position             THREE.Vector3, feet
//   player.state                'walk' | 'air' | 'swim' | 'climb'   ('climb' = pulling up onto a ledge)
//   player.input                the Input object (keys, mouse); input.lock() is called from a click
//   player.breath               0..1, how much air is left (the HUD shows it while diving)
//   player.underwater           true while the eyes are under the surface
//   player.flashlight           { light: THREE.SpotLight, on } (post.js draws its beam in the haze)
//   player.lookRay()            { origin: Vector3, dir: Vector3 } for interaction
//   events: game.events.emit('interact') when E is pressed, 'flashlight' (on), 'land' (impact)
// Additions (backward compatible):
//   player.controlling          enabled and no debug camera: the body is being steered right now
//   player.lookRay(out)         may fill an object of yours instead of making a new one
//   player.grounded, player.crouched, player.velocity (Vector3, m/s), player.yaw, player.pitch
//   player.motor                the movement state machine (motor.js), for tests and debugging
//   events: 'jump', 'climb' ({ kind: 'mantle' | 'vault' }), 'respawn' (put back at the start)
//   player.pin                  null, or { update(dt, mouse, usePressed) }: holds the body still
//                               and places the camera instead (hiding in a locker, being caught)
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { Input } from './input.js';
import { Motor } from './motor.js';
import { View } from './view.js';
import { Flashlight } from './flashlight.js';
import { SurfaceProbe } from './surface.js';
import { clamp, DEG } from '../util.js';

const _e = new THREE.Euler();

export class Player {
  constructor(game) {
    this.game = game;
    this._enabled = false;
    this.input = new Input(game);
    this.input.isControlling = () => this.controlling;
    this.motor = new Motor({
      colliders: () => (game.world ? game.world.colliders : []),
      water: () => game.water || null,
      ladders: () => (game.world ? game.world.ladders : []),
      on: (name, data) => this._onMotor(name, data),
    });
    this.view = new View();
    this.flashlight = new Flashlight(game);
    this.surface = new SurfaceProbe();
    this.strokeDist = 0;
    this._under = false;
    this.pin = null;
    // what the player wants to do this frame (one object, refilled every frame)
    this._intent = { forward: 0, right: 0, jump: false, jumpPressed: false, crouch: false, sprint: false };
    // The search trees for "what am I standing on" are built now, during loading, so the first
    // footstep does not stall the game; later zones build theirs in quiet moments.
    if (game.events) game.events.on('zone', (z) => this.surface.warm(z));
    if (game.world && game.world.current) this.surface.warm(game.world.current, { now: true });
  }

  // Handing control back (after a cutscene or a debug camera) starts from a clean slate: nothing
  // pressed or moved in the meantime is applied all at once.
  get enabled() { return this._enabled; }
  set enabled(on) { on = !!on; if (on && !this._enabled) this.input.flush(); this._enabled = on; }
  get controlling() { return this._enabled && !this.game.freeCam; }

  get position() { return this.motor.position; }
  get velocity() { return this.motor.velocity; }
  get state() { return this.motor.state; }
  get breath() { return this.motor.breath; }
  get underwater() { return !!this.motor.eyeUnder; }    // the eyes are under the surface (the HUD shows the breath ring)
  get grounded() { return this.motor.grounded; }
  get crouched() { return this.motor.crouched; }
  get yaw() { return this.motor.yaw; }
  get pitch() { return this.motor.pitch; }

  update(dt) {
    const g = this.game, m = this.motor, inp = this.input, s = g.settings || {};
    if (!this.controlling) { this._idle(dt); return; }
    // look around: mouse pixels to radians
    const mouse = inp.takeMouse();
    // [attendant] Something holds the body still: a locker you hide in (src/play/hide.js), the
    // Attendant's hand on your arm (src/actors/attendant.js). It places the camera itself and
    // gets the mouse and E; the body does not move; the torch follows the camera.
    if (this.pin) {
      this.pin.update(dt, mouse, inp.tapped('KeyE'));
      this.flashlight.update(dt, g.camera, g.time || 0, 0);
      inp.endFrame();
      return;
    }
    // [/attendant]
    const sens = TUNING.player.mouseSensitivity * (s.sensitivity ?? 1);
    m.yaw -= mouse.dx * sens;
    m.pitch = clamp(m.pitch - mouse.dy * sens * (s.invertY ? -1 : 1), -89 * DEG, 89 * DEG);
    // what the player wants to do this frame
    const ax = inp.axes(), it = this._intent;
    it.forward = ax.forward; it.right = ax.right;
    it.jump = inp.held('Space'); it.jumpPressed = inp.tapped('Space');
    it.crouch = inp.held('KeyC', 'ControlLeft'); it.sprint = inp.held('ShiftLeft', 'ShiftRight');
    m.step(dt, it);
    if (inp.tapped('KeyE')) g.events.emit('interact');
    if (inp.tapped('KeyF')) {
      const on = this.flashlight.toggle();
      if (g.audio) g.audio.play('click', { volume: 0.6 });
      g.events.emit('flashlight', on);
    }
    this._safety();
    // camera, footsteps, flashlight
    if (this.view.update(dt, m, g.camera, s)) this._footstep();
    this._water(dt);
    const walk = m.state === 'walk' ? clamp(Math.hypot(m.velocity.x, m.velocity.z) / TUNING.player.walkSpeed, 0, 1.5) : 0;
    this.flashlight.update(dt, g.camera, g.time || 0, walk);
    inp.endFrame();
  }

  // Someone else has the camera (a debug camera, a cutscene). The body waits where it is, and
  // input meant for it is dropped (see input.js). The torch goes on following the camera, so a
  // torch left on does not keep lighting the room from the spot where you last stood.
  _idle(dt) {
    const g = this.game;
    this.input.flush();
    if (g.camera) this.flashlight.update(dt, g.camera, g.time || 0, 0);
  }

  teleport(pos, yaw = 0, pitch = 0) {
    this.motor.teleport(pos[0], pos[1], pos[2], yaw, pitch);
    this.view.reset();
    this.view.update(1e-4, this.motor, this.game.camera, this.game.settings || {});
    if (this.game.camera) this.game.camera.updateMatrixWorld();
  }

  // After a debug camera move: put the body under the camera, looking the same way.
  syncFromCamera() {
    const c = this.game.camera;
    _e.setFromQuaternion(c.quaternion, 'YXZ');
    this.motor.teleport(c.position.x, c.position.y - TUNING.player.eyeHeight, c.position.z, _e.y, clamp(_e.x, -89 * DEG, 89 * DEG));
    this.view.reset();
    this.flashlight.snap();   // the hand is where the camera is now, not swinging over from the old spot
  }

  // Where the player looks: from the eye, straight ahead.
  lookRay(out = { origin: new THREE.Vector3(), dir: new THREE.Vector3() }) {
    const c = this.game.camera;
    c.updateMatrixWorld();
    c.getWorldPosition(out.origin); c.getWorldDirection(out.dir);
    return out;
  }

  // ------------------------------------------------------------------------- sounds and water
  _surfaceName() {
    const m = this.motor;
    if (m.depth > 0.06) return 'water';
    const z = this.game.world && this.game.world.current;
    return this.surface.materialAt(z, m.position.x, m.position.y, m.position.z) || 'floorStone';
  }

  _footstep() {
    const a = this.game.audio; if (!a) return;
    const v = this.motor.velocity;
    a.footstep(this._surfaceName(), Math.hypot(v.x, v.z));
  }

  _onMotor(name, d) {
    const g = this.game, a = g.audio;
    if (name === 'jump') { if (a) a.footstep(this._surfaceName(), Math.hypot(this.motor.velocity.x, this.motor.velocity.z)); g.events.emit('jump'); }
    else if (name === 'land') {
      if (d.speed > TUNING.player.landSoundSpeed) {
        this.view.land(d.impact);
        if (a) a.land(this._surfaceName(), d.impact);
        g.events.emit('land', d.impact);
      } else this._footstep();
    } else if (name === 'enterWater') {
      if (g.water) g.water.splash(d.x, d.y, d.z, d.strength);
      if (a) a.splash(d.x, d.y, d.z, d.strength);
    } else if (name === 'climb') {
      if (a) a.footstep(this._surfaceName(), 1.5);
      g.events.emit('climb', d);
    } else if (name === 'climbEnd') this._footstep();
    else if (name === 'stuck') this._stuck = true;   // handled after the move, in _safety()
  }

  // Swimming leaves small ripples around you; under water, the sound is muffled.
  _water(dt) {
    const m = this.motor, g = this.game;
    if (m.state === 'swim' && m.waterInfo && m.depth < m.floatDepth + 0.4) {
      const sp = m.velocity.length();
      this.strokeDist += sp * dt;
      if (this.strokeDist > TUNING.player.swimRippleStride && sp > 0.4) { this.strokeDist = 0; if (g.water) g.water.splash(m.position.x, m.surfaceY, m.position.z, 0.15); }
    }
    if (m.eyeUnder !== this._under) { this._under = m.eyeUnder; if (g.audio) g.audio.setUnderwater(this._under); }
  }

  // ------------------------------------------------------------------------------- safety
  // Below the room (fell through a gap), lost in nowhere (bad numbers), or stuck inside a wall:
  // back to the zone's start. It should never happen; if it does, it must not trap the player.
  _safety() {
    const p = this.motor.position, z = this.game.world && this.game.world.current;
    const bad = !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z);
    if (bad || this._stuck || (z && z.bounds && p.y < z.bounds.min.y - 4)) this.respawn();
    this._stuck = false;
  }

  respawn() {
    const z = this.game.world && this.game.world.current;
    const s = z && z.spawns && z.spawns.start;
    if (!s) return;
    this.teleport(s.pos, s.yaw || 0, 0);
    this.game.events.emit('respawn');
  }
}
