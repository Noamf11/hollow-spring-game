// env.js: the sky, the sun (later the moon), and the time of day.
// The whole look of the game hangs on one number, `time`, that runs from 0 (golden hour)
// to 4 (night). Everything else (sun height, colors, fog, exposure) is read off a table of
// keyframes and blended, so the story can move the clock forward smoothly.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { SkyDome } from './skydome.js';
import { GU } from './materials.js';
import { lerp, clamp, DEG, rng } from '../util.js';

// Keyframes. elev = sun height in degrees, turn = how far the sun has swung from west to north-west.
//            time  elev  turn  sun color            sunI  sky-fill color       fillI  exposure  haze
// sky / gain: which HDR sky photograph (assets/skies) and how bright. The gains were measured so
// the photo is as bright as the formula sky it replaces (zenith and horizon averaged, 14 Dec 2026),
// which keeps every light level tuned on the formula sky valid.
const KEYS = [
  { t: 0, elev: 16, turn: 34, sun: [1.0, 0.8, 0.56], sunI: 9.0, fill: [0.62, 0.74, 1.0], fillI: 0.5, exp: 1.0, haze: 0.022, stars: 0, turb: 5, ray: 2.2, sky: 'golden_hour', gain: 1.13 },
  { t: 1, elev: 9, turn: 26, sun: [1.0, 0.7, 0.42], sunI: 7.5, fill: [0.6, 0.7, 1.0], fillI: 0.42, exp: 0.95, haze: 0.026, stars: 0, turb: 6, ray: 2.6, sky: 'golden_hour', gain: 0.58 },
  { t: 2, elev: 3, turn: 14, sun: [1.0, 0.48, 0.22], sunI: 5.0, fill: [0.55, 0.6, 0.95], fillI: 0.3, exp: 0.85, haze: 0.03, stars: 0.05, turb: 8, ray: 3.2, sky: 'sunset_clouds', gain: 0.115 },
  { t: 3, elev: -7, turn: 4, sun: [0.5, 0.62, 1.0], sunI: 0.5, fill: [0.3, 0.42, 0.9], fillI: 0.14, exp: 0.55, haze: 0.016, stars: 0.7, turb: 6, ray: 2.5, sky: 'dusk', gain: 0.245 },
  { t: 4, elev: -24, turn: -6, sun: [0.55, 0.68, 1.0], sunI: 0.9, fill: [0.16, 0.24, 0.6], fillI: 0.06, exp: 0.4, haze: 0.014, stars: 1, turb: 4, ray: 1.5, sky: 'dusk', gain: 0.06 },
];

export class Environment {
  constructor(scene, Q) {
    this.scene = scene; this.Q = Q; this.GU = GU;
    this.time = 0; this.targetTime = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0);     // direction TOWARD the light (sun or moon)
    this.skySunDir = new THREE.Vector3(0, 1, 0);  // where the sun disc is, even after the moon took over
    this.isMoon = false;

    this.sky = new Sky(); this.sky.scale.setScalar(4000); this.sky.name = 'sky';
    // A brightness knob for the sky (the stock shader has none): the bounce-light bake turns the
    // sky down a little, standing in for the dirt on every pane between the sky and the room.
    const sm = this.sky.material;
    sm.uniforms.uSkyGain = { value: 1 };
    sm.fragmentShader = sm.fragmentShader.replace('uniform float showSunDisc;', 'uniform float showSunDisc;\nuniform float uSkyGain;').replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * uSkyGain, 1.0 );');
    if (!sm.fragmentShader.includes('texColor * uSkyGain')) console.warn('Hollow Spring: sky shader changed, sky gain is off');
    this.sky.material.uniforms.cloudCoverage.value = 0.32; this.sky.material.uniforms.cloudDensity.value = 0.45;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.name = 'sun'; this.sun.layers.enableAll();   // see onAllLayers in post.js
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.set(Q.shadow, Q.shadow); s.bias = -0.0005; s.normalBias = 0.035; s.radius = 2.2;
    // The shadow map covers a square this many metres each side of its centre. The centre sits
    // ahead of where you look (see update), so the smaller maps of low and medium can cover less
    // ground, in sharper pixels, and still reach as far in front of you.
    this.shadowHalf = Q.shadowHalf || 46; s.camera.left = -this.shadowHalf; s.camera.right = this.shadowHalf; s.camera.top = this.shadowHalf; s.camera.bottom = -this.shadowHalf;
    s.camera.near = 1; s.camera.far = 220;
    scene.add(this.sun); scene.add(this.sun.target);

    this.fill = new THREE.HemisphereLight(0xffffff, 0x554433, 0.3); this.fill.name = 'fill'; this.fill.layers.enableAll();
    scene.add(this.fill);

    // stars: fixed random points on a big sphere, faded in at dusk
    const R = rng(7), n = 1400, p = new Float32Array(n * 3), sz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const u = R() * 2 - 0.15, a = R() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - Math.min(1, u) ** 2)); p[i * 3] = Math.cos(a) * r * 900; p[i * 3 + 1] = Math.min(1, Math.max(0.02, u)) * 900; p[i * 3 + 2] = Math.sin(a) * r * 900; sz[i] = 0.6 + R() * R() * 2.6; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    this.starMat = new THREE.ShaderMaterial({ uniforms: { uAlpha: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSize; varying float vS; void main() { vS = aSize; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w * 0.9999; gl_PointSize = aSize * 1.6; }`,
      fragmentShader: `uniform float uAlpha; varying float vS; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * uAlpha * vS * 0.5 * smoothstep(0.5, 0.0, d), 1.0); }` });
    this.stars = new THREE.Points(sg, this.starMat); this.stars.frustumCulled = false; this.stars.name = 'stars';
    scene.add(this.stars);

    this.cur = {}; this._center = new THREE.Vector3();
    this.apply(0);
  }

  // Swaps the formula sky for photographed HDR skies (skydome.js). The same box and the same
  // uniform names stay, so the bounce-light bake and the reflection probe work with either.
  // If a picture fails to load, the formula sky stays and the game goes on.
  async useHDRSkies(renderer) {
    const names = [...new Set(KEYS.map((k) => k.sky))];
    const dome = new SkyDome();
    try { await dome.load(renderer, names); } catch (e) { console.warn('Hollow Spring: HDR sky not loaded, keeping the formula sky.', e.message); return false; }
    this.dome = dome; this.formulaSkyMaterial = this.sky.material;
    this.sky.material = dome.material;
    this.apply(this.time);
    return true;
  }

  sample(t) {
    t = clamp(t, 0, KEYS[KEYS.length - 1].t);
    let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = (t - a.t) / (b.t - a.t), o = this.cur;
    o.keyA = a; o.keyB = b; o.k = k;
    for (const key of ['elev', 'turn', 'sunI', 'fillI', 'exp', 'haze', 'stars', 'turb', 'ray']) o[key] = lerp(a[key], b[key], k);
    o.sun = a.sun.map((v, j) => lerp(v, b.sun[j], k)); o.fill = a.fill.map((v, j) => lerp(v, b.fill[j], k));
    return o;
  }

  // Sets everything for time t. Cheap enough to call every frame while the clock is moving.
  apply(t) {
    this.time = t;
    const o = this.sample(t);
    const el = o.elev * DEG, tu = o.turn * DEG;
    // The sun sits in the west (-x), swung toward the south (+z) by `turn`.
    this.skySunDir.set(-Math.cos(tu) * Math.cos(el), Math.sin(el), Math.sin(tu) * Math.cos(el)).normalize();
    // Below the horizon the directional light becomes the moon, high in the south-east.
    const sunUp = clamp((o.elev + 1.5) / 4, 0, 1), moonUp = clamp((-o.elev - 4) / 5, 0, 1);
    this.isMoon = sunUp <= 0;
    if (!this.isMoon) this.sunDir.copy(this.skySunDir); else this.sunDir.set(0.55, 0.62, 0.56).normalize();
    this.sun.color.setRGB(o.sun[0], o.sun[1], o.sun[2]);
    this.sun.intensity = o.sunI * (this.isMoon ? moonUp : sunUp);
    this.fill.color.setRGB(o.fill[0], o.fill[1], o.fill[2]);
    this.fill.groundColor.setRGB(o.fill[0] * 0.35 + o.sun[0] * 0.2, o.fill[1] * 0.3 + o.sun[1] * 0.15, o.fill[2] * 0.25 + o.sun[2] * 0.1);
    this.fill.intensity = o.fillI * this.fillScale;
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.skySunDir); u.turbidity.value = o.turb; u.rayleigh.value = o.ray;
    u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.82;
    if (this.dome && this.dome.ready) this.dome.set(o.keyA, o.keyB, o.k, this.skySunDir, o.sun);
    this.starMat.uniforms.uAlpha.value = o.stars;
    GU.uSunDirW.value.copy(this.sunDir);
    this.exposure = o.exp; this.haze = o.haze;
  }

  // Called every frame. Moves the clock toward its target and keeps the shadow map centered
  // on the player. The center only moves in whole shadow-map pixels, otherwise shadow edges
  // would shimmer as you walk.
  update(dt, focus, timeSec, camera = null) {
    if (Math.abs(this.targetTime - this.time) > 1e-4) {
      const step = Math.sign(this.targetTime - this.time) * Math.min(Math.abs(this.targetTime - this.time), dt * this.clockSpeed);
      this.apply(this.time + step);
    }
    this.sky.material.uniforms.time.value = timeSec;
    this.sky.position.copy(focus); this.stars.position.copy(focus);
    const s = this.sun.shadow, texel = (this.shadowHalf * 2) / s.mapSize.x;
    // Centre the map ahead of you: behind your back a shadow can't be seen. (Level only: looking
    // up or down keeps it where it is, so the ground under your feet stays covered.)
    if (camera) {
      _f.set(0, 0, -1).applyQuaternion(camera.quaternion); _f.y = 0;
      const n = _f.length();
      focus = _p.copy(focus); if (n > 1e-3) focus.addScaledVector(_f, this.shadowHalf * this.shadowAhead * Math.min(1, n * 1.5) / n);
    }
    const L = this.sunDir, up = Math.abs(L.y) > 0.99 ? _X : _Y;
    _r.crossVectors(up, L).normalize(); _u.crossVectors(L, _r).normalize();
    const cx = Math.round(focus.dot(_r) / texel) * texel, cy = Math.round(focus.dot(_u) / texel) * texel, cz = focus.dot(L);
    this._center.set(0, 0, 0).addScaledVector(_r, cx).addScaledVector(_u, cy).addScaledVector(L, cz);
    this.sun.target.position.copy(this._center);
    this.sun.position.copy(this._center).addScaledVector(L, 110);
    this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
  }
}
Environment.prototype.fillScale = 1;
Environment.prototype.clockSpeed = 0.12;
Environment.prototype.shadowAhead = 0.5;   // share of shadowHalf the map's centre sits ahead of you   // clock units per second when the story advances time
const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3();
