// water.js: every pool, basin and puddle-to-be in the game.
//
// CONTRACT (main.js and the player rely on exactly this):
//   new Water(game)
//   water.addZone(zone)          build surfaces for zone.waters (defs from b.water({...}) in zone files)
//   water.update(dt)             ripples, level animation, GU.uPoolA/uPoolB, post.fx.underwater
//   water.query(x, y, z)         -> null when (x, z) is outside every pool's rectangle or the pool is
//                                  empty; otherwise { id, surfaceY, floorY (floor height at x, z),
//                                  depth: surfaceY - y (negative above the surface), warm, current: [vx, vz] }
//   water.setLevel(id, level, seconds = 0)   animate a pool's water level
//   water.splash(x, y, z, strength = 1)      ripples only; the caller plays game.audio.splash itself
//   water.hasSurfaces            true when any water surface is drawn (post draws layer 1 then)
// Added later, all optional (nothing above changed):
//   water.setMurk(id, murk, seconds = 0)     0 = clear, 1 = green and cloudy (the story cleans pools)
//   water.getLevel(id)           current level, or null for an unknown id
//   water.bodies                 the bodies (see water/bodies.js for their fields)
//   water.setFountain(id, on)    switch the fountain spilling into a pool on or off
//   Optional fields in b.water({...}): slope, murk, leaves, fountain, current (see water/bodies.js),
//   round (the surface is drawn as the ellipse inside the rectangle: a round basin).
//   water.queryInto(x, y, z, out)  like query(), but fills `out` (with out.current = [0, 0]) instead
//                                  of making a new object; null outside the water (the physics)
//   water.wavesAt(id, x, z)      [height, slope x, slope z] of the ripples on pool `id` at (x, z),
//                                  in an array reused by the next call; null for an unknown id
//   water.ripple(x, z, r, h)     a quiet ring (no splash): radius r (m), height h (m, negative =
//                                  a dent), on whichever pool is at (x, z). A float pushed along
//                                  leaves these behind it (physics/dynamics.js)
//   Rings that reach a pool's edge near the camera lap against it (the sound 'waterLap').
//   post.js got: targets.depth (half-size copy of the distance of each pixel; read it in GLSL with
//   post.js's DEPTH_READ_GLSL, because on devices without float images it is packed into bytes,
//   post.depthPacked), post.beforeScene (the mirror photo is taken there), post.fx.waterLevel
//   (where the picture splits at the surface).
//   post.fx.wobble: water ADDS its share (and takes back only its own), so other systems can
//   wobble the picture too.
//
// What lives where:
//   water/bodies.js    the plain rules (levels, floor slope, query), tested in Node
//   water/surface.js   the look of the surface (the big shader)
//   water/ripples.js   rings that spread on the pool nearest the camera
//   water/mirror.js    the true mirror image on better quality presets
//   water/leaves.js    dead leaves drifting on the great pool
//   water/fountain.js  threads of water spilling from a fountain bowl
//   steam.js           steam over warm water
import * as THREE from 'three';
import { GU } from './materials.js';
import { makeBody, floorAt, isEmpty, inside, setLevel as setBodyLevel, setMurk as setBodyMurk, stepBody, queryBodies, queryBodiesInto, distanceTo } from './water/bodies.js';
import { sharedUniforms, surfaceMaterial } from './water/surface.js';
import { RippleSim } from './water/ripples.js';
import { Mirror, screenRect } from './water/mirror.js';
import { Leaves } from './water/leaves.js';
import { Fountain } from './water/fountain.js';
import { waveSlopeTexture } from './water/textures.js';
import { Steam } from './steam.js';
import { rng, damp, saturate, lerp } from '../util.js';
import { TUNING } from '../tuning.js';

// The look of water by kind. absorb: how much of red, green and blue each metre of water takes
// out of the light passing through (red goes first, which is why water is blue-green; cloudy
// water also scatters it away, so it hides the floor sooner). glow: the color the water itself
// shows when it is thick, lit by the room (fine particles in it send light back to the eye).
const CLEAR = { absorb: [0.46, 0.11, 0.085], scatter: [0.02, 0.11, 0.13] };
// Old spring water with algae in it: it soaks up red and blue (so what gets through is green),
// sends back only a little dark green, and is slightly cloudy (the surface shader adds that
// part). The great pool starts at murk 0.55: there the floor shows clearly through half a metre
// of water, is a green shadow through one metre, and the deep end is a dark bottle green.
const MURKY = { absorb: [1.43, 0.61, 1.26], scatter: [0.013, 0.024, 0.003] };
const SPRING = { absorb: [1.5, 0.9, 0.85], scatter: [0.45, 0.8, 0.8] };        // warm mineral water: milky turquoise
const _fw = new THREE.Vector3(), _rect = [0, 0, 0, 0];
const RING_SPEED = 1.0;    // m/s, matches the ripple grid (ripples.js), for things bobbing on rings
const MAX_RINGS = 24;      // recent drops remembered for the leaves (oldest are reused)
// A ring laps at the pool's edge when it gets there, if it is still at least this high (m) and
// the camera is within LAP_NEAR metres of that spot; at most one lap every LAP_GAP seconds.
const LAP_MIN = 0.00025, LAP_NEAR = 9, LAP_GAP = 0.35;
const _lap = new THREE.Vector3();
// The ripple grid and the mirror stay on their pool until another one is clearly nearer, so
// turning your head between two pools does not wipe the rings or swap the reflection back and forth.
const SWITCH_MARGIN = 2.0; // metres
// The mirror is worth a second picture of the room only when the pool covers at least this
// share of the screen; smaller or off-screen pools use the room's reflection photo.
const MIRROR_MIN_SCREEN = 0.02;

export class Water {
  constructor(game) {
    this.game = game;
    this.hasSurfaces = false;
    this.bodies = []; this.byId = new Map();
    this.time = 0;
    this.rand = rng(1234);            // seeded, so test pictures repeat exactly
    // Recent drops, for the leaves to bob on (the grid itself lives on the graphics card). A
    // fixed set of slots, reused oldest first: nothing new is made while the game runs.
    this.rings = Array.from({ length: MAX_RINGS }, () => ({ b: null, x: 0, z: 0, t0: -1e9, amp: 0, edge: 0, ex: 0, ez: 0, lapped: true }));
    this._lapT = 0; this.laps = 0;
    this.ringNext = 0;
    // Scratch space reused every frame (making new arrays 60 times a second makes the browser
    // stop now and then to clean up).
    this._live = []; this._near = []; this._w = [0, 0, 0]; this._xz = [0, 0];
    this._byCamDist = (a, b) => a._camD - b._camD;
    // How much steam a warm pool gives off: none when drained or out of sight.
    this._steamAmount = (b) => (isEmpty(b) || (b.zoneObj && !b.zoneObj.group.visible) ? 0 : saturate((b.level - b.emptyLevel) / 0.08));
    this._wavesOf = new Map();        // body -> its waves(x, z, t) function for the leaves
    this._myWobble = 0;
    // How bright the room is now compared with when its reflection photo was taken (water,
    // steam and fountains take their room light from that photo). Shared with their shaders.
    this.envScale = { value: 1 }; this._capLight = null;
    this.underwater = false; this.wobble = 0;
    this.gpu = !!(game.renderer && game.renderer.isWebGLRenderer);   // unit tests run without one
    this.nearest = null; this.mirrorBody = null;
    this.dripT = 2; this.leaks = [];
    this._prev = null; this._wake = 0; this._bob = 0;
    this._lastSplash = { t: -1e9, x: 0, z: 0 };   // the latest splash(), to tell a double report from two splashes
    if (!this.gpu) return;
    this.slopes = waveSlopeTexture();
    this.shared = sharedUniforms(this.slopes, this.envScale);
    this.sim = new RippleSim(game.renderer, 256);
    this.shared.uRippleTexel.value.set(1 / this.sim.size, 1 / this.sim.size);
    this.mirror = game.Q && game.Q.reflect > 0 ? new Mirror(game.renderer, game.Q.reflect) : null;
    this.steam = new Steam(game, this.envScale);
    if (game.post) game.post.beforeScene = (scene, camera) => this._beforeScene(scene, camera);
    // The reflection photo is retaken now and then by envprobe.js (at start, on a new zone).
    // Note the room's light each time, so the water knows how much brighter or darker the room
    // has become since. (Wrapping the method keeps envprobe.js's contract exactly as it is.)
    const ep = game.envProbe;
    if (ep && typeof ep.capture === 'function') {
      const capture = ep.capture.bind(ep);
      ep.capture = (...args) => { const r = capture(...args); this._capLight = this._roomLight(); return r; };
    }
  }

  addZone(zone) {
    for (const def of zone.waters) {
      if (this.byId.has(def.id)) continue;
      const body = makeBody(Object.assign({}, def, { zone: zone.name }));
      body.zoneObj = zone;
      this.bodies.push(body); this.byId.set(body.id, body);
      // Places where the glass roof leaks: drips keep falling on the same few spots.
      for (let i = 0; i < 4; i++) this.leaks.push({ body, x: lerp(body.x0 + 0.5, body.x1 - 0.5, this.rand()), z: lerp(body.z0 + 0.5, body.z1 - 0.5, this.rand()) });
      if (!this.gpu) continue;
      const w = body.x1 - body.x0, l = body.z1 - body.z0;
      const mat = surfaceMaterial(this.shared);
      mat.uniforms.uRect.value.set(body.x0, body.z0, body.x1, body.z1);
      // round: true draws the surface as the ellipse inside the rectangle (a round basin: the
      // rectangle's corners would stick out past its rim)
      const geo = def.round ? new THREE.CircleGeometry(0.5, 48).scale(w, l, 1) : new THREE.PlaneGeometry(w, l);
      const mesh = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat);
      mesh.position.set((body.x0 + body.x1) / 2, body.level, (body.z0 + body.z1) / 2);
      mesh.name = 'water:' + body.id;
      mesh.layers.set(1);                     // post.js draws layer 1 after copying the picture behind it
      mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.onBeforeRender = () => this._bind();
      zone.group.add(mesh); mesh.updateMatrixWorld();
      body.mesh = mesh; body.mat = mat;
      body._absorb = [0, 0, 0]; body._scatter = [0, 0, 0];
      if (def.leaves) { body.leaves = new Leaves(body, def.leaves, 7 + this.bodies.length); zone.group.add(body.leaves.mesh); }
      if (def.warm) body.steam = this.steam.add(body, zone.group, this.bodies.length);
      if (def.fountain) body.fountain = new Fountain(body, def.fountain, this.steam.wisps, zone.group, this.envScale);
      this._wavesOf.set(body, (x, z, t) => this.waves(body, x, z, t));
    }
  }

  // `extra` (set by the Deep, src/world/zones/deep.js) answers for water that is no pool: the
  // drowned city, where everything is under water.
  query(x, y, z) { return queryBodies(this.bodies, x, y, z) || (this.extra ? this.extra(x, y, z) : null); }
  queryInto(x, y, z, out) { return queryBodiesInto(this.bodies, x, y, z, out); }
  wavesAt(id, x, z) { const b = this.byId.get(id); return b ? this.waves(b, x, z, this.time) : null; }

  setLevel(id, level, seconds = 0) { const b = this.byId.get(id); if (b) setBodyLevel(b, level, seconds); }
  setMurk(id, murk, seconds = 0) { const b = this.byId.get(id); if (b) setBodyMurk(b, murk, seconds); }
  getLevel(id) { const b = this.byId.get(id); return b ? b.level : null; }
  setFountain(id, on) { const b = this.byId.get(id); if (b && b.fountain) b.fountain.on = !!on; }

  // Something hit the water at (x, y, z): rings on the surface. The sound is the caller's job
  // (game.audio.splash), because the caller knows what fell in: play.js and the player already
  // play their own, and a second one from here would double it.
  splash(x, y, z, strength = 1) {
    const b = this._bodyAt(x, z);
    if (!b || Math.abs(y - b.level) > 0.8) return;
    const s = Math.max(0, strength);
    this._drop(b, x, z, 0.15 + 0.25 * Math.min(s, 2), -0.025 * Math.min(s, 3));
    const L = this._lastSplash; L.t = this.time; L.x = x; L.z = z;
  }

  // A quiet ring: something moving through the water, not falling into it.
  ripple(x, z, r, h) {
    const b = this._bodyAt(x, z);
    if (b) this._drop(b, x, z, r, h);
  }

  _bodyAt(x, z) { for (const b of this.bodies) if (inside(b, x, z) && !isEmpty(b)) return b; return null; }

  // A drop into the ripple grid (if it is on this pool) and into the list the leaves listen to.
  _drop(b, x, z, r, h) {
    if (this.sim && this.sim.body === b) this.sim.drop(x, z, r, h);
    if (Math.abs(h) > 0.002) {
      const ring = this.rings[this.ringNext]; this.ringNext = (this.ringNext + 1) % MAX_RINGS;
      ring.b = b; ring.x = x; ring.z = z; ring.t0 = this.time; ring.amp = Math.min(Math.abs(h) * 0.6, 0.02);
      // where it will first meet the pool's edge (the nearest wall), for the lap
      let e = x - b.x0; ring.ex = b.x0; ring.ez = z;
      if (b.x1 - x < e) { e = b.x1 - x; ring.ex = b.x1; }
      if (z - b.z0 < e) { e = z - b.z0; ring.ex = x; ring.ez = b.z0; }
      if (b.z1 - z < e) { e = b.z1 - z; ring.ex = x; ring.ez = b.z1; }
      ring.edge = Math.max(0, e); ring.lapped = false;
    }
  }

  // Height and slope of the passing rings at a point (cheap stand-in for reading the GPU grid).
  // Returns [height, slope x, slope z] in an array that is reused by the next call.
  waves(b, x, z, t) {
    let h = 0.0015 * Math.sin(t * 0.9 + x * 1.3 + z * 0.7), sx = 0, sz = 0;
    for (const r of this.rings) {
      if (r.b !== b) continue;
      const age = t - r.t0; if (age < 0 || age > 6) continue;
      const dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz) + 1e-4, q = d - RING_SPEED * age;
      if (Math.abs(q) > 0.6) continue;
      const env = Math.exp(-q * q * 9) * r.amp * Math.exp(-age * 0.6) / Math.sqrt(1 + d * 3);
      h += Math.cos(q * 14) * env;
      const dh = -Math.sin(q * 14) * 14 * env;
      sx += dh * dx / d; sz += dh * dz / d;
    }
    const w = this._w; w[0] = h; w[1] = sx; w[2] = sz;
    return w;
  }

  update(dt) {
    const g = this.game, cam = g.camera.position;
    this.time += dt;
    const live = this._live; live.length = 0;
    for (const b of this.bodies) {
      stepBody(b, dt);
      b._live = (!b.zoneObj || b.zoneObj.group.visible) && !isEmpty(b);
      if (b._live) live.push(b);
    }
    this.hasSurfaces = live.length > 0;

    // The pool nearest the camera gets the ripple grid and the mirror.
    // Measured from a spot a few steps ahead of the camera, so a pool behind you loses to the
    // one you are looking at; the current pool keeps them until another is clearly nearer.
    const fw = g.camera.getWorldDirection(_fw); fw.y = 0; fw.normalize();
    const ax = cam.x + fw.x * 3, az = cam.z + fw.z * 3;
    let best = null, bd = Infinity;
    for (const b of live) { const d = this._nearness(b, ax, az, cam.y); if (d < bd) { bd = d; best = b; } }
    const cur = this.nearest;
    if (cur && cur._live && best !== cur && this._nearness(cur, ax, az, cam.y) < bd + SWITCH_MARGIN) best = cur;
    this.nearest = best;
    if (this.sim) this.sim.attach(best);

    this._player(dt, live);
    this._laps(dt, cam);
    this._drips(dt, best);
    this._fountains(dt);
    if (this.sim) this.sim.update(dt);
    const t = this.time;

    this._caustics(live, cam);
    this._underwater(dt, live, cam);
    this._envLight(dt);

    if (!this.gpu) return;
    const sh = this.shared, env = g.env;
    sh.uTime.value = t;
    if (env) sh.uSunColor.value.copy(env.sun.color).multiplyScalar(env.sun.intensity);
    sh.tRipple.value = this.sim.texture;
    for (const b of this.bodies) {
      const on = b._live;
      b.mesh.visible = on;
      b.mesh.position.y = b.level; b.mesh.updateMatrixWorld();
      const u = b.mat.uniforms;
      u.uLevel.value = b.level;
      // a running fountain keeps its whole basin gently stirred
      u.uWaves.value = b.fountain && b.fountain.on ? 0.1 : 0.05;
      u.uRippleOn.value = this.sim.body === b ? 1 : 0;
      if (this.sim.body === b) u.uRippleCell.value.set(this.sim.cell[0], this.sim.cell[1]);
      u.uMirrorOn.value = this.mirror && this.mirror.active && this.mirrorBody === b ? 1 : 0;
      this._look(b);
      u.uAbsorb.value.fromArray(b._absorb); u.uScatter.value.fromArray(b._scatter);
      u.uDeep.value.fromArray(b._scatter).multiplyScalar(0.9 * this._light(b));
      u.uMurk.value = b.murk; u.uFogDensity.value = this._fogDensity(b);
      if (b.leaves) { b.leaves.mesh.visible = !b.zoneObj || b.zoneObj.group.visible; b.leaves.update(dt, t, this._wavesOf.get(b)); }
      if (b.fountain) b.fountain.update(t, on && b.fountain.on);
    }
    this.steam.update(dt, t, this._steamAmount);
  }

  // How near a pool is, for choosing which one gets the ripple grid and the mirror: distance
  // from the spot (ax, az) ahead of the camera, and from high above a pool counts as farther.
  _nearness(b, ax, az, camY) { return distanceTo(b, ax, az) + Math.max(0, camY - b.level - 4) * 0.5; }

  // Absorb and glow colors for a body, from its kind and how murky it is right now
  // (written into the body's own b._absorb and b._scatter).
  _look(b) {
    // The first bit of algae changes the color most (a little green tints a whole pool), so the
    // color follows murk on a curve rather than a straight line: half murky is already mostly
    // algae green, with only a hint of the clean water's blue left.
    const base = b.warm ? SPRING : CLEAR, m = 1 - Math.pow(1 - b.murk, 2.5);
    if (!b._absorb) { b._absorb = [0, 0, 0]; b._scatter = [0, 0, 0]; }
    for (let i = 0; i < 3; i++) { b._absorb[i] = lerp(base.absorb[i], MURKY.absorb[i], m); b._scatter[i] = lerp(base.scatter[i], MURKY.scatter[i], m); }
    return b;
  }

  // How far you can see under water: clear water, across the pool; murky, a few metres.
  _fogDensity(b) { return 0.06 + 0.26 * b.murk; }

  // A rough measure of all the light in the room right now: sun (or moon), sky and lamps.
  _roomLight() {
    const env = this.game.env;
    if (!env) return 1;
    const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    let lamps = 0;
    for (const l of this.game.world.lamps || []) { const lv = l.level ?? (l.on ? 1 : 0); if (lv > 0) lamps += lv * (l.power || 34) / 34; }
    // Most of a room's light is the sun's, bounced around; a lamp lights only its corner.
    return lum(env.sun.color) * env.sun.intensity + lum(env.fill.color) * env.fill.intensity * 4 / (env.fillScale || 1) + lamps * 0.15;
  }

  // Keeps envScale (see the constructor) in step with the room's light, easing so a lamp
  // switching on does not make the water jump.
  _envLight(dt) {
    if (this._capLight === null) this._capLight = this._roomLight();   // no capture seen: assume it was taken now
    const k = Math.min(1.5, Math.max(0.05, this._roomLight() / Math.max(this._capLight, 1e-3)));
    this.envScale.value = dt > 0 ? damp(this.envScale.value, k, 2, dt) : k;
  }

  // How much light falls into the room right now, about 1 at golden hour, small at night;
  // lamps near a body add to it. Used for caustic strength and for the color seen under water.
  _light(b) {
    const env = this.game.env, sunI = env ? env.sun.intensity : 9;
    let lamps = 0;
    if (b) for (const l of this.game.world.lamps || []) {
      const lv = l.level ?? (l.on ? 1 : 0); if (!(lv > 0)) continue;
      const d = Math.max(0, distanceTo(b, l.pos.x, l.pos.z)) + Math.abs(l.pos.y - b.level) * 0.5;
      lamps += lv * (l.power / 34) * 0.12 * Math.max(0, 1 - d / (l.range || 16));
    }
    return Math.min(1.5, sunI / 9 + 0.1 + lamps);
  }

  // Tell every surface shader where the water is (materials.js draws the caustics from this).
  _caustics(live, cam) {
    const list = this._near; list.length = 0;
    for (const b of live) { b._camD = distanceTo(b, cam.x, cam.z); list.push(b); }
    list.sort(this._byCamDist);
    for (let i = 0; i < 4; i++) {
      const b = list[i], A = GU.uPoolA.v[i], B = GU.uPoolB.v[i];
      if (!b) { A.set(0, 0, 0, 0); B.set(0, 0, 0, 0); continue; }
      const light = Math.min(1, this._light(b));
      // Cloudy water spreads the focused light, so its caustics are weaker.
      const caus = b.caustics * (1 - 0.5 * b.murk) * (0.3 + 0.7 * light);
      const glow = 0.55 * b.caustics * (1 - 0.3 * b.murk) * (0.3 + 0.7 * light);
      A.set(b.x0, b.z0, b.x1, b.z1);
      B.set(b.level, floorAt(b, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), caus, glow);
    }
  }

  // Under water: fog, wobble and muffled sound. The picture splits at the surface line itself
  // (post.js decides per pixel), so bobbing up and down through it never pops.
  _underwater(dt, live, cam) {
    const fx = this.game.post && this.game.post.fx;
    let body = null;
    for (const b of live) if (inside(b, cam.x, cam.z) && cam.y < b.level + 0.2 && cam.y > floorAt(b, cam.x, cam.z) - 1) { body = b; break; }
    const below = body ? cam.y < body.level : false;
    this.wobble = damp(this.wobble, below ? 1 : 0, 3, dt);
    if (fx) {
      // Add our share of wobble and take back only what we added last frame, so a wobble
      // another system asks for (dizziness, heat haze) is not wiped out.
      const mine = this.wobble * 0.8;
      fx.wobble = Math.max(0, (fx.wobble || 0) - this._myWobble) + mine; this._myWobble = mine;
      if (body) {
        const sc = this._look(body)._scatter, k = 0.75 * this._light(body);
        fx.underwater = 1; fx.waterLevel = body.level;
        fx.waterFogColor.setRGB(sc[0] * k, sc[1] * k, sc[2] * k);
        fx.waterFogDensity = this._fogDensity(body);
      } else fx.underwater = 0;
    }
    // sound muffles a little after the ears go under and clears a little after they come up
    const wasUnder = this.underwater;
    if (body && cam.y < body.level - 0.03) this.underwater = true;
    else if (!body || cam.y > body.level + 0.03) this.underwater = false;
    if (wasUnder !== this.underwater) { const a = this.game.audio; if (a && a.setUnderwater) a.setUnderwater(this.underwater); }
  }

  // The player disturbs the water: a splash when jumping in, a wake when wading or swimming.
  _player(dt, live) {
    const g = this.game, p = g.player;
    if (!p || !p.enabled || g.freeCam || !p.position || dt <= 0) { this._prev = null; return; }
    // player.position is the feet (player contract); the body is TUNING.player.height tall.
    const pos = p.position, prev = this._prev || pos.clone();
    const vx = (pos.x - prev.x) / dt, vz = (pos.z - prev.z) / dt, vy = (pos.y - prev.y) / dt, sp = Math.hypot(vx, vz);
    const prevY = prev.y;
    this._prev = prev.copy(pos);
    let b = null;
    for (const x of live) if (inside(x, pos.x, pos.z)) { b = x; break; }
    if (!b) return;
    const height = TUNING.player.height;
    const touching = pos.y < b.level + 0.02 && pos.y + height > b.level - 0.05;
    if (!touching) return;
    // Jumping in. A player that reports its own entry splash (the player system does) has
    // already called splash() this frame; then this one is skipped, so there is one splash.
    const L = this._lastSplash;
    if (prevY >= b.level && pos.y < b.level && vy < -1 && !(this.time - L.t < 0.3 && Math.hypot(L.x - pos.x, L.z - pos.z) < 1.2)) {
      const s = Math.min(2.5, -vy / 4);
      this.splash(pos.x, b.level, pos.z, s);
      const a = g.audio; if (a && a.splash) a.splash(pos.x, b.level, pos.z, s);
    }
    this._wake += sp * dt;
    if (this._wake > 0.22 && sp > 0.15) {   // a ring every 22 cm, a little behind the body
      this._wake = 0;
      const k = 0.25 / Math.max(sp, 0.01);
      this._drop(b, pos.x - vx * k * 0.5, pos.z - vz * k * 0.5, 0.26, -0.0035 * Math.min(sp, 4));
    }
    this._bob -= dt;
    if (p.state === 'swim' && this._bob <= 0) { this._bob = 0.9 + this.rand() * 0.6; this._drop(b, pos.x, pos.z, 0.3, -0.0018); }
  }

  // Rings reaching the edge of the pool lap against it: a soft slosh, if the ring is still big
  // enough and the camera near enough to hear it. (Rings run at RING_SPEED and fade as in waves().)
  _laps(dt, cam) {
    this._lapT -= dt;
    const a = this.game.audio;
    for (const r of this.rings) {
      if (r.lapped || !r.b) continue;
      const age = this.time - r.t0;
      if (age * RING_SPEED < r.edge) continue;
      r.lapped = true;
      const amp = (r.amp * Math.exp(-age * 0.6)) / Math.sqrt(1 + r.edge * 3);
      if (amp < LAP_MIN || this._lapT > 0 || Math.hypot(cam.x - r.ex, cam.z - r.ez) > LAP_NEAR || isEmpty(r.b)) continue;
      this._lapT = LAP_GAP; this.laps++;
      if (a && a.play) a.play('waterLap', { pos: _lap.set(r.ex, r.b.level, r.ez), volume: Math.min(1, amp / 0.002) });
    }
  }

  // Now and then a drop falls from the glass roof into the pool nearest the camera.
  _drips(dt, b) {
    this.dripT -= dt;
    if (this.dripT > 0 || !b) return;
    this.dripT = 1.2 + this.rand() * 4.5;
    let n = 0;
    for (const l of this.leaks) if (l.body === b) n++;
    let x, z;
    if (n && this.rand() < 0.75) {
      let k = Math.floor(this.rand() * n), s = null;
      for (const l of this.leaks) if (l.body === b && k-- === 0) { s = l; break; }
      x = s.x + (this.rand() - 0.5) * 0.1; z = s.z + (this.rand() - 0.5) * 0.1;
    } else { x = lerp(b.x0 + 0.3, b.x1 - 0.3, this.rand()); z = lerp(b.z0 + 0.3, b.z1 - 0.3, this.rand()); }
    if (floorAt(b, x, z) > b.level - 0.02) return;   // dry floor there
    this._drop(b, x, z, 0.12, -0.007);
    const a = this.game.audio; if (a && a.splash) a.splash(x, b.level, z, 0.05);
  }

  // Fountain threads land in a ring of small, constant drops.
  _fountains(dt) {
    for (const b of this.bodies) {
      const f = b.fountain;
      if (!f || !f.on || isEmpty(b) || this.sim?.body !== b) continue;
      f.acc = (f.acc || 0) + dt * 30;               // drops per second, spread over the threads
      while (f.acc >= 1) {
        f.acc -= 1;
        const xz = f.landing(Math.floor(this.rand() * f.threads), this._xz);
        this._drop(b, xz[0] + (this.rand() - 0.5) * 0.04, xz[1] + (this.rand() - 0.5) * 0.04, 0.1, -0.004);
      }
    }
  }

  // Called by post.js just before the scene is drawn: take the mirror photo if this preset has
  // one and it is worth it: the pool must be on screen and not tiny (a far pool is mostly a
  // blur of the reflection photo anyway), and the camera above it.
  _beforeScene(scene, camera) {
    this.mirrorBody = null;
    if (!this.mirror) return;
    // switched off in Settings: the water shows the room's reflection photo instead (as on Medium)
    if (this.game.settings && this.game.settings.reflections === false) {
      this.mirror.active = false;
      for (const x of this.bodies) if (x.mat) x.mat.uniforms.uMirrorOn.value = 0;
      return;
    }
    const b = this.nearest, p = camera.position;
    const r = b && b.mesh.visible && p.y >= b.level + 0.05 && distanceTo(b, p.x, p.z) <= 30
      ? screenRect(camera.matrixWorldInverse, camera.projectionMatrix, camera.near, b.x0, b.z0, b.x1, b.z1, b.level, _rect) : null;
    if (!r || (r[2] - r[0]) * (r[3] - r[1]) / 4 < MIRROR_MIN_SCREEN) {
      this.mirror.active = false;
      for (const x of this.bodies) if (x.mat) x.mat.uniforms.uMirrorOn.value = 0;
      return;
    }
    const post = this.game.post;
    this.mirror.render(scene, camera, b.level, post.w, post.h, b);
    if (this.mirror.active) { this.mirrorBody = b; this.shared.tMirror.value = this.mirror.rt.texture; this.shared.uMirrorMatrix.value.copy(this.mirror.matrix); }
    for (const x of this.bodies) x.mat.uniforms.uMirrorOn.value = this.mirror.active && x === b ? 1 : 0;
  }

  // Hands the surface shaders the pictures post.js made this frame (called while drawing).
  _bind() {
    const g = this.game, T = g.post.targets, sh = this.shared;
    sh.tCopy.value = T.copy.texture; sh.tDepthCopy.value = T.depth.texture; sh.uDepthPacked.value = g.post.depthPacked ? 1 : 0;
    sh.uRes.value.set(g.post.w, g.post.h);
    const pe = g.camera.projectionMatrix.elements; sh.uFocal.value.set(pe[0], pe[5]);
    const sun = g.env.sun, map = sun.shadow.map;
    sh.tShadow.value = map ? map.depthTexture : null;
    sh.uShadowOn.value = map && map.depthTexture && sun.intensity > 0.02 ? 1 : 0;
    if (map) sh.uShadowMatrix.value.copy(sun.shadow.matrix);
  }
}
