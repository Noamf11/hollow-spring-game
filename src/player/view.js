// View: where the camera goes, given where the body is. This is where movement gets its FEEL:
// the head bobs with each footstep, sinks and springs back after a landing, the view widens a
// little at a sprint, leans a touch when you step sideways, and nods as you pull yourself up a
// ledge. All of it is small. If you notice it, it is too much.
import { TUNING } from '../tuning.js';
import { clamp, damp, lerp, DEG } from '../util.js';

export class View {
  constructor() { this.reset(); }

  reset() {
    this.phase = 0;            // walking cycle: one footstep every PI
    this.bobW = 0;             // how much of the bob is shown (fades in and out)
    this.stepLift = 0;         // smooths sudden height changes (steps, kerbs) away
    this.dip = 0; this.dipV = 0;   // landing spring (meters, meters per second)
    this.roll = 0; this.fovKick = 0; this.nod = 0;
    this.airSprint = false;    // left the ground while sprinting (the sprint feel lasts the whole jump)
    this.lastFeetY = null;
    this.eye = TUNING.player.eyeHeight;
  }

  // Kick the landing spring. impact 0..1. The kick is sized so that the deepest point of the dip
  // is landDip * impact^landDipCurve: for a spring of stiffness k and damping ratio z, a kick of
  // speed v sinks at most v * peak, with peak worked out below.
  land(impact) {
    const P = TUNING.player, w = Math.sqrt(P.landSpring), z = Math.min(0.99, P.landDamping), s = Math.sqrt(1 - z * z);
    const peak = Math.exp(-(z / s) * Math.atan2(s, z)) / w;
    this.dipV -= (P.landDip * Math.pow(Math.max(0, impact), P.landDipCurve)) / peak;
  }

  // Returns true when a footstep happened this frame (so the owner can play its sound).
  update(dt, motor, camera, settings) {
    const P = TUNING.player, v = motor.velocity, pos = motor.position;
    const speedH = Math.hypot(v.x, v.z);
    const onFoot = motor.state === 'walk' && motor.grounded;

    // 1. Steps and kerbs lift the body in a few hundredths of a second. The eye follows more
    //    gently. Slopes are not smoothed (only the part of a height change that is steeper than a
    //    35 degree ramp), so the camera does not lag behind on the big staircases.
    if (this.lastFeetY !== null && onFoot) {
      const dy = pos.y - this.lastFeetY, ramp = speedH * dt * 0.7;
      const excess = dy > 0 ? Math.max(0, dy - ramp) : Math.min(0, dy + ramp);
      this.stepLift = clamp(this.stepLift - excess, -0.45, 0.45);
    }
    this.lastFeetY = pos.y;
    this.stepLift = damp(this.stepLift, 0, 16, dt);

    // 2. Footsteps: the walking cycle advances with distance walked, not with time.
    let stepped = false;
    const sprintK = clamp((speedH - P.walkSpeed) / (P.sprintSpeed - P.walkSpeed), 0, 1);
    if (onFoot && speedH > 0.3) {
      const stride = motor.crouched ? P.strideWalk * 0.75 : lerp(P.strideWalk, P.strideSprint, sprintK);
      const before = Math.floor((this.phase + Math.PI / 2) / Math.PI);
      this.phase += (speedH * dt / stride) * Math.PI;
      stepped = Math.floor((this.phase + Math.PI / 2) / Math.PI) !== before;
    }
    // (the bob does not grow past walking strength at a sprint: a bigger one made running bouncy)
    this.bobW = damp(this.bobW, onFoot ? clamp(speedH / P.walkSpeed, 0, 1) : 0, 9, dt);
    const bobK = P.headBob * (settings.headBob ?? 1) * this.bobW;
    const amp = P.bobHeight * (motor.crouched ? 0.6 : 1 + sprintK * P.bobSprint);
    // the eye is lowest when a foot strikes the ground (phase = PI/2, 3PI/2, ...)
    const s = Math.sin(this.phase);
    const bobY = -amp * s * s * bobK;
    const bobX = P.bobSway * Math.sin(this.phase) * bobK;

    // 3. Landing: a spring that sinks and comes back up, quickly and without wobbling.
    const k = P.landSpring, c = 2 * Math.sqrt(k) * P.landDamping;
    this.dipV += (-k * this.dip - c * this.dipV) * dt;
    this.dip += this.dipV * dt;
    if (this.dip < -P.landDipMax) { this.dip = -P.landDipMax; this.dipV = Math.max(0, this.dipV); }

    // 4. Swimming: a slow rise and fall (the floating itself is in the motor; this is the roll).
    const swimming = motor.state === 'swim';
    const swayR = swimming ? Math.sin(motor.time * 0.9) * 0.9 * DEG : 0;

    // 5. Lean into sideways steps, widen the view at a sprint, nod while climbing.
    const rightX = Math.cos(motor.yaw), rightZ = -Math.sin(motor.yaw);
    const side = (v.x * rightX + v.z * rightZ) / P.sprintSpeed;
    this.roll = damp(this.roll, -clamp(side, -1, 1) * P.strafeRoll * DEG * (onFoot ? 1 : 0.4) + swayR, 7, dt);
    // The sprint widens the view, and it stays wide through a jump taken at a sprint (you are
    // still flying at sprint speed): otherwise every sprint-jump would zoom in mid-air and back
    // out on landing. A climb holds whatever it was. (On the frame you land, the motor has not
    // yet decided that you sprint again: it decides that at the start of its next step. The jump's
    // sprint carries over that one frame, or the view would twitch narrower at every landing.)
    const air = motor.state === 'air' || motor.state === 'climb';
    const sprintFeel = onFoot ? motor.sprinting || this.airSprint : air && this.airSprint;
    if (onFoot) this.airSprint = motor.sprinting;
    else if (!air) this.airSprint = false;
    const kick = !sprintFeel ? 0 : motor.state === 'climb' ? this.fovKick : sprintK;
    this.fovKick = damp(this.fovKick, kick, 5, dt);
    let nodT = 0;
    if (motor.climb) { const u = clamp(motor.climb.t / motor.climb.dur, 0, 1); nodT = Math.sin(Math.PI * u) * 5.5 * DEG; }
    this.nod = damp(this.nod, nodT, 18, dt);

    // Eye height follows crouching (the motor shrinks the body smoothly); never above the body's top.
    this.eye = Math.min(motor.eye, motor.height - 0.1);
    // (the smoothing and the bob may only lower the eye below the top of the body, never raise it
    // above: so the camera cannot poke through a low ceiling right after stepping down a kerb)
    const y = Math.min(pos.y + this.eye + bobY + this.stepLift + this.dip, pos.y + motor.height - 0.08);
    camera.position.set(pos.x + bobX * rightX, y, pos.z + bobX * rightZ);
    const pitch = clamp(motor.pitch - this.nod + this.dip * 0.22 + bobY * P.bobPitch, -89 * DEG, 89 * DEG);
    camera.rotation.set(pitch, motor.yaw, this.roll, 'YXZ');
    const fov = (settings.fov || P.fov) + P.sprintFov * this.fovKick;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    return stepped;
  }
}
