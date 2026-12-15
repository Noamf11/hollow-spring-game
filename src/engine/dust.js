// dust.js: specks of dust floating in the air.
// In a real old building you only see dust where a sunbeam (or a flashlight) crosses the air:
// each speck lights up while it drifts through the beam and vanishes when it leaves it. So every
// speck asks the sun's shadow map "am I in sunlight right now?", the same question the
// light-shaft effect in post.js asks for each step along a line of sight.
//
// The specks live in a box that travels with the player and wraps around (a speck leaving one
// side comes back on the other), so a few thousand of them are enough for the whole game.
// All the motion happens on the graphics card: one draw call, nothing updated per speck in
// JavaScript.
//
// The air moves them too (src/engine/air.js): the wind carries the whole cloud along, and the
// puffs of air you push aside as you walk (or a thing knocks out of the floor) shove and roll the
// specks near them, which then settle back into the room's slow drift. The puffs are a dozen
// uniforms, the same for every speck; no speck is updated in JavaScript.
//
// Contract: new Dust(game) adds itself to game.scene; call dust.update() once per frame before
// rendering. Drawn on camera layer 2 (post.js adds that layer's light on top of the picture).
import * as THREE from 'three';
import { Air, PUFFS } from './air.js';

// The travelling box of dust: 16 m across and 20 m tall, centred 4 m above the eyes, because
// in a tall hall at golden hour most of the sunlit air is up under the glass roof.
const BOX = [16, 20, 16];
const LIFT = 4;
const SIZE = 0.0035;     // metres: a typical speck (lint and plaster dust, a few millimetres)

const vertex = /* glsl */ `
uniform float uTime, uPx, uHasShadow, uSpotCos, uDebug, uGain, uLift;
uniform vec3 uBox, uCam, uSunDir, uSunColor, uSpotPos, uSpotDir, uSpotColor, uWindOff;
${Air.glsl()}
uniform highp sampler2DShadow tShadow;
uniform mat4 uShadowMatrix;
attribute float aRnd;
varying vec3 vCol;

void main() {
  float ph = aRnd * 6.2831853;
  // Slow wandering, a faint sideways draft and very slow settling, plus a small flutter.
  vec3 drift = vec3(sin(uTime * 0.050 + ph) * 0.7 + uTime * 0.010,
                    sin(uTime * 0.031 + ph * 1.7) * 0.30 - uTime * 0.003,
                    cos(uTime * 0.043 + ph * 1.3) * 0.7);
  drift += 0.05 * vec3(sin(uTime * 0.71 + ph * 3.1), sin(uTime * 0.53 + ph * 2.3), sin(uTime * 0.67 + ph * 4.7));
  vec3 C = uCam + vec3(0.0, uLift, 0.0);                       // centre of the box
  vec3 p = position * uBox + drift + uWindOff;                 // (the wind carries the cloud)
  p = C + mod(p - C + 0.5 * uBox, uBox) - 0.5 * uBox;          // wrap around the player
  vec3 q = abs(p - C) / (0.5 * uBox);                          // 0 at the centre, 1 at a face
  p += airOffset(p);                                           // stirred by whoever walked past

  vec3 toP = p - uCam; float dist = length(toP); vec3 v = toP / max(dist, 1e-4);

  // In the sunbeam?
  float vis = 0.0;
  if (uHasShadow > 0.5) {
    vec4 sc = uShadowMatrix * vec4(p, 1.0); sc.xyz /= sc.w;
    if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0)))) vis = textureLod(tShadow, vec3(sc.xy, sc.z - 0.002), 0.0);
  }
  // Dust throws most of its light forward: specks glow brightest when you look toward the sun.
  float g = 0.65, c = dot(v, uSunDir);
  float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.08 + 0.04;
  // Flat flakes turn as they float, so each one glints now and then.
  float glint = 0.35 + 1.6 * pow(0.5 + 0.5 * sin(uTime * (0.8 + aRnd * 2.5) + ph * 5.0), 6.0);
  vec3 col = uSunColor * vis * phase * glint;

  // In the flashlight's cone?
  vec3 L = p - uSpotPos; float dl = length(L);
  float cone = smoothstep(uSpotCos, mix(uSpotCos, 1.0, 0.4), dot(L / max(dl, 1e-3), uSpotDir));
  col += uSpotColor * cone * glint * 0.02 / (1.0 + dl * dl * 0.6);

  // Fade out at the edges of the box (so the wrap-around is never seen) and right at the eye.
  float fade = smoothstep(1.0, 0.7, max(q.x, max(q.y, q.z))) * smoothstep(0.2, 0.6, dist);
  col *= fade;

  // A speck is far smaller than a pixel, yet in a sunbeam it still reads as a sharp sparkle
  // (it scatters far more light than its size suggests). Draw at least 1.5 pixels and dim
  // distant specks only gently.
  float px = ${SIZE.toFixed(4)} * (0.5 + aRnd) * uPx / max(dist, 0.05);
  float k = clamp(px / 1.5, 0.25, 1.0);
  vCol = col * k * uGain;
  // Test view (dust.uniforms.uDebug.value = 1): every speck big, red if sunlit, blue if not.
  if (uDebug > 0.0) { vCol = mix(vec3(0.0, 0.0, 0.3), vec3(3.0, 0.0, 0.0), vis); px = 3.0; }
  if (uDebug > 1.5) { vCol = vec3(0.0, 8.0, 0.0); px = 6.0; }   // (= 2: all specks green, to test drawing)
  bool dark = max(vCol.r, max(vCol.g, vCol.b)) < 1e-4;
  gl_PointSize = dark ? 0.0 : max(px, 1.5);
  gl_Position = dark ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-r2 * 1.6), 1.0);
}`;

export class Dust {
  constructor(game) {
    this.game = game;
    const n = Math.max(0, Math.round(game.Q.dust || 0));
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    // A fixed pattern (not Math.random) so test pictures are the same every run.
    let s = 1234567;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { pos[i * 3] = rand(); pos[i * 3 + 1] = rand(); pos[i * 3 + 2] = rand(); rnd[i] = rand(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
    this.uniforms = {
      uTime: { value: 0 }, uPx: { value: 500 }, uHasShadow: { value: 0 }, uSpotCos: { value: 0.9 }, uDebug: { value: 0 }, uGain: { value: 12 }, uLift: { value: LIFT }, uBox: { value: new THREE.Vector3(...BOX) },
      uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(0, 0, 0) },
      uSpotPos: { value: new THREE.Vector3() }, uSpotDir: { value: new THREE.Vector3(0, 0, -1) }, uSpotColor: { value: new THREE.Color(0, 0, 0) },
      tShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uWindOff: { value: new THREE.Vector3() },
    };
    // the puffs of stirred air, shared with game.air (the same arrays: nothing is copied)
    if (game.air) Object.assign(this.uniforms, game.air.uniforms);
    else for (const k of ['uPuffA', 'uPuffB', 'uPuffC']) this.uniforms[k] = { value: new Float32Array(PUFFS * 4) };
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, mat);
    this.points.name = 'dust';
    this.points.frustumCulled = false;   // positions are made on the graphics card
    this.points.layers.set(2);
    this.points.visible = n > 0;
    game.scene.add(this.points);
    this._v = new THREE.Vector3();
  }

  update() {
    const g = this.game, u = this.uniforms, env = g.env, cam = g.camera;
    if (!this.points.visible) return;
    u.uTime.value = g.time;
    u.uCam.value.copy(cam.position);
    // how far the wind has carried the cloud, wrapped into the box (whole boxes change nothing)
    const w = g.air && g.air.windOff;
    if (w) u.uWindOff.value.set(w.x % BOX[0], w.y % BOX[1], w.z % BOX[2]);
    // pixels per metre at 1 m distance, in the picture the dust is drawn into
    const h = g.post?.targets?.scene?.height || g.renderer.domElement.height;
    u.uPx.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    const sh = env.sun.shadow;
    const ok = !!(sh.map && sh.map.depthTexture) && env.sun.intensity > 0;
    u.uHasShadow.value = ok ? 1 : 0;
    if (ok) { u.tShadow.value = sh.map.depthTexture; u.uShadowMatrix.value.copy(sh.matrix); }
    u.uSunDir.value.copy(env.sunDir);
    u.uSunColor.value.copy(env.sun.color).multiplyScalar(env.sun.intensity);
    const fl = g.player && g.player.flashlight, L = fl && fl.light;
    if (L && L.intensity > 0 && L.visible !== false) {
      L.getWorldPosition(u.uSpotPos.value);
      L.target.getWorldPosition(this._v);
      u.uSpotDir.value.copy(this._v).sub(u.uSpotPos.value).normalize();
      u.uSpotColor.value.copy(L.color).multiplyScalar(L.intensity);
      u.uSpotCos.value = Math.cos(L.angle);
    } else u.uSpotColor.value.setRGB(0, 0, 0);
  }
}
