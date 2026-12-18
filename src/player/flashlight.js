// Flashlight: a warm hand torch. F switches it on and off.
//
// The light ALWAYS exists, from the first frame: switched off it just has brightness 0. Adding or
// removing a light makes three.js rebuild every shader in the scene, which freezes the game for a
// moment (see AGENTS.md), so we never do that.
//
// It is held in the right hand, a little below and beside the eyes, and it follows where you look
// with a slight delay, like a real hand that is a moment behind the head. The beam is aimed at a
// point ahead of you, so it lands where you look even though it comes from the side; and because
// it comes from the side, the shadows it casts are visible (a light at the eye hides its own shadows).
//
// A real torch does not paint an even disc. Its reflector makes a small hot core that fades
// softly into a dimmer, warmer halo, with faint rings and smudges, and a weak spill around it.
// That pattern is a small picture the light shines through (a "cookie", light.map), made by code
// below. It is set in the constructor and never removed: like the light itself, adding it later
// would rebuild every shader. The haze in the air (post.js) is lit only by the core, because the
// spill is too weak to show up in the air; a haze filling the whole cone reads as grey fog.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';

const _q = new THREE.Quaternion(), _off = new THREE.Vector3(), _dir = new THREE.Vector3(), _e = new THREE.Euler();

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = (x, w) => Math.exp(-(x / w) * (x / w));

// How bright the beam is at a distance r from its centre (0 = centre, 1 = edge of the cone) and
// at angle a around it, and how warm it is there (0 = the bulb's own white, 1 = the warm fringe).
// Shared with the unit test, which checks the core is bright and the edge dim.
export function beamPattern(r, a, F = TUNING.flashlight) {
  const core = bell(r, F.core);                                        // the hot spot
  const halo = F.halo * bell(r - 0.34, 0.24) * smooth(0.06, 0.3, r);   // the reflector's ring of light
  const spill = F.spill * (1 - smooth(0.62, 1.0, r));                  // the weak light around it all
  let v = core + halo + spill;
  v *= 1 - 0.28 * bell(r - 0.24, 0.035);                               // the bulb's shadow: a faint darker ring
  v *= 1 + 0.07 * Math.sin(r * 41) * smooth(0.2, 0.4, r) * (1 - smooth(0.72, 0.92, r));   // reflector facets
  v *= 1 + 0.05 * Math.sin(3 * a + 1.3) * Math.sin(5 * a + 0.4) * smooth(0.1, 0.5, r);   // a slightly dented reflector
  return { v: Math.max(0, v), warm: smooth(0.12, 0.55, r) };
}

// The cookie picture: 128 x 128, centre = the beam's axis, the circle touching the edges = the cone.
export function makeCookie(F = TUNING.flashlight, size = 128) {
  const data = new Uint8Array(size * size * 4);
  const w = new THREE.Color(F.fringe);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = ((x + 0.5) / size - 0.5) * 2, v = ((y + 0.5) / size - 0.5) * 2;
    const r = Math.hypot(u, v), { v: b, warm } = beamPattern(r, Math.atan2(v, u), F);
    // a faint smudge on the glass, a little off centre
    const k = b * (1 - 0.1 * bell(Math.hypot(u - 0.16, v + 0.1), 0.09));
    const i = (y * size + x) * 4;
    data[i] = Math.round(255 * Math.min(1, k * (1 + (w.r - 1) * warm)));
    data[i + 1] = Math.round(255 * Math.min(1, k * (1 + (w.g - 1) * warm)));
    data[i + 2] = Math.round(255 * Math.min(1, k * (1 + (w.b - 1) * warm)));
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;   // these are brightness factors, not colors to convert
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.name = 'flashlightCookie';
  t.needsUpdate = true;
  return t;
}

export class Flashlight {
  constructor(game) {
    const F = TUNING.flashlight;
    this.game = game;
    const light = (this.light = new THREE.SpotLight(F.color, 0, F.distance, F.angle, F.penumbra, 2));
    light.name = 'flashlight'; light.layers.enableAll();   // see onAllLayers in post.js
    light.castShadow = true;            // (three.js only uses light.map on a light with shadows)
    light.map = makeCookie(F);
    // read by post.js: how strongly the core lights the haze, and how wide that core is
    light.userData.haze = F.haze; light.userData.hazeAngle = F.hazeAngle;
    const s = light.shadow;
    s.mapSize.set(F.shadowSize, F.shadowSize);
    s.bias = -0.0006; s.normalBias = 0.03; s.radius = 2;
    s.camera.near = 0.2; s.camera.far = F.distance;
    // Switched off, its shadow map is not redrawn every frame (that would cost a full extra
    // drawing of the room for nothing). It is drawn once now, so the map exists from the start.
    s.autoUpdate = false; s.needsUpdate = true;
    if (game.scene) { game.scene.add(light); game.scene.add(light.target); }
    this.on = false;
    // In deep water (deep.js sets this): the beam's numbers come from TUNING.flashlight.deep.
    this.water = false;
    this.level = 0;                        // 0..1, eased so switching is a quick fade, not a pop
    this.aim = new THREE.Quaternion();     // where the hand points (lags behind the view)
    this.sway = 0;
    this._first = true;
  }

  // The view jumped (teleport, debug camera): the hand is there at once, it does not swing over.
  snap() { this._first = true; }

  toggle(on = !this.on) {
    this.on = on;
    this.light.shadow.autoUpdate = on;
    if (on) this.light.shadow.needsUpdate = true;
    return on;
  }

  // camera: the view; t: game time; walk: 0..1 how much the body is walking (adds hand sway)
  update(dt, camera, t = 0, walk = 0) {
    const F = TUNING.flashlight, L = this.light;
    if (this._first) { this.aim.copy(camera.quaternion); this._first = false; }
    // the hand follows the head, a little late
    this.aim.slerp(camera.quaternion, 1 - Math.exp(-F.lag * dt));
    // and sways gently as you walk
    this.sway += dt * (1 + walk * 4);
    _e.set(Math.sin(this.sway * 2.1) * 0.006 * (0.3 + walk), Math.sin(this.sway * 1.3) * 0.008 * (0.3 + walk), 0, 'YXZ');
    _q.setFromEuler(_e);
    // held low and to the right of the eyes
    _off.set(0.17, -0.21, -0.12).applyQuaternion(camera.quaternion);
    L.position.copy(camera.position).add(_off);
    // aimed at a point 9 m ahead along the (lagging) view
    _dir.set(0, 0, -1).applyQuaternion(_q.premultiply(this.aim));
    L.target.position.copy(camera.position).addScaledVector(_dir, 9);
    const target = this.on ? 1 : 0;
    this.level += (target - this.level) * (1 - Math.exp(-dt * 30));
    if (!this.on && this.level < 0.002) this.level = 0;
    // (all of these are numbers the shaders already take: changing them rebuilds nothing)
    const W = this.water && F.deep ? F.deep : F;
    L.intensity = W.intensity * this.level;
    L.distance = W.distance; L.decay = W.decay ?? 2; L.angle = W.angle; L.penumbra = W.penumbra;
    L.updateMatrixWorld(); L.target.updateMatrixWorld();
  }
}
