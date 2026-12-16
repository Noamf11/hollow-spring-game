// silt.js: specks floating in deep water (bits of silt, plaster, paper and lint: "marine snow").
//
// Why: in clear dark water nothing tells the eye how far away anything is. Specks drifting
// between you and the street do: the near ones are big and quick to pass, the far ones small and
// slow, and they catch the light of whatever is near them (the helmet lamp's beam, a street
// lamp). They are what makes the water read as water and not as fog.
//
// How: a few thousand points in a box that travels with the camera and wraps round (like the
// dust in dust.js). All their motion is made on the graphics card. They are drawn after the
// picture's haze (post.js afterComp), so each speck carries its own haze for its own distance;
// a speck behind a wall is dropped by comparing its depth with the picture's depth image.
// Additive and tiny: one draw call, nothing written to the depth image.
//
// Contract:
//   const silt = new Silt(game)      (makes its own little scene; draws nothing while off)
//   silt.on = true / false            deep.js switches it with the Deep's water
//   silt.update()                     every frame before drawing (lights, camera, haze)
//   game.post.afterComp = (r, target, depth, camera) => silt.draw(r, target, depth, camera)
import * as THREE from 'three';

// The travelling box (metres): wide and long, less tall (the specks above and below the view
// matter less), centred a little below the eyes, where the lamp's beam usually points.
const BOX = [30, 16, 30];
const LIFT = -1.5;
const SIZE = 0.006;      // metres: a typical speck (a few millimetres)
const LIGHTS = 8;        // the nearest lit lamps whose glow the specks catch (lamps.js hands them out)

const vertex = /* glsl */ `
uniform float uTime, uPx, uDensity, uSpotCos, uGain;
uniform vec3 uBox, uCam, uSpotPos, uSpotDir, uSpotColor, uAmb;
uniform vec4 uLampP[${LIGHTS}];
uniform vec3 uLampC[${LIGHTS}];
uniform highp sampler2D tDepth;
attribute float aRnd;
varying vec3 vCol;
void main() {
  float ph = aRnd * 6.2831853;
  // A slow sideways wander and a slower sinking (lighter flakes sink slower).
  vec3 drift = vec3(sin(uTime * 0.045 + ph) * 0.9 + uTime * 0.012,
                    -uTime * (0.015 + 0.03 * aRnd) + sin(uTime * 0.11 + ph * 2.3) * 0.08,
                    cos(uTime * 0.038 + ph * 1.3) * 0.9);
  vec3 C = uCam + vec3(0.0, ${LIFT.toFixed(2)}, 0.0);
  vec3 p = position * uBox + drift;
  p = C + mod(p - C + 0.5 * uBox, uBox) - 0.5 * uBox;
  vec3 q = abs(p - C) / (0.5 * uBox);
  vec3 toP = p - uCam; float dist = length(toP);

  vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec3 ndc = clip.xyz / max(clip.w, 1e-5);
  vec2 uv = ndc.xy * 0.5 + 0.5;
  // behind the camera, off the picture, or behind what the picture shows there: not drawn
  bool hidden = clip.w <= 0.05 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0
    || ndc.z * 0.5 + 0.5 > textureLod(tDepth, uv, 0.0).x;

  // The water's own faint light, then the helmet lamp's beam, then the lamps nearby.
  vec3 col = uAmb * (0.5 + aRnd);
  vec3 L = p - uSpotPos; float dl = length(L);
  float cone = smoothstep(uSpotCos, mix(uSpotCos, 1.0, 0.55), dot(L / max(dl, 1e-3), uSpotDir));
  col += uSpotColor * cone * 0.012 / (1.0 + dl * dl * 0.05);
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 d = p - uLampP[i].xyz; float r2 = dot(d, d), R = max(uLampP[i].w, 0.01);
    col += uLampC[i] * 0.01 * max(0.0, 1.0 - r2 / (R * R)) / (0.3 + r2);
  }
  // flakes turn as they sink: now and then one catches the light flat on
  col *= 0.6 + 1.2 * pow(0.5 + 0.5 * sin(uTime * (0.6 + aRnd * 1.8) + ph * 7.0), 5.0);
  // the water between the speck and the eye; the box's edges and the eye itself fade it out
  col *= exp(-dist * uDensity) * smoothstep(1.0, 0.75, max(q.x, max(q.y, q.z))) * smoothstep(0.25, 0.8, dist);
  float px = ${SIZE.toFixed(4)} * (0.4 + aRnd) * uPx / max(dist, 0.05);
  vCol = col * clamp(px / 1.6, 0.2, 1.0) * uGain;
  bool dark = hidden || max(vCol.r, max(vCol.g, vCol.b)) < 1e-5;
  gl_PointSize = dark ? 0.0 : clamp(px, 1.6, 9.0);
  gl_Position = dark ? vec4(2.0, 2.0, 2.0, 1.0) : clip;
}`;

const fragment = /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-r2 * 2.2), 1.0);
}`;

export class Silt {
  constructor(game) {
    this.game = game;
    const n = Math.max(0, Math.round((game.Q && game.Q.dust ? game.Q.dust : 2500) * 1.2));
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    // a fixed pattern (not Math.random) so test pictures are the same every run
    let s = 7654321;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { pos[i * 3] = rand(); pos[i * 3 + 1] = rand(); pos[i * 3 + 2] = rand(); rnd[i] = rand(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
    this.uniforms = {
      uTime: { value: 0 }, uPx: { value: 500 }, uDensity: { value: 0.05 }, uSpotCos: { value: 0.9 }, uGain: { value: 1 },
      uBox: { value: new THREE.Vector3(...BOX) }, uCam: { value: new THREE.Vector3() },
      uSpotPos: { value: new THREE.Vector3() }, uSpotDir: { value: new THREE.Vector3(0, 0, -1) }, uSpotColor: { value: new THREE.Color(0, 0, 0) },
      uAmb: { value: new THREE.Color(0, 0, 0) },
      uLampP: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4()) },
      uLampC: { value: Array.from({ length: LIGHTS }, () => new THREE.Color(0, 0, 0)) },
      tDepth: { value: null },
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms,
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.points = new THREE.Points(geo, mat);
    this.points.name = 'silt';
    this.points.frustumCulled = false;   // (positions are made on the graphics card)
    this.scene = new THREE.Scene();
    this.scene.add(this.points);
    this.on = false;
    this.count = n;
    this._v = new THREE.Vector3();
  }

  // ambient x ambientK: the colour the water's own light gives a speck; density: the haze per metre
  update({ ambient = null, ambientK = 1, density = 0.05, gain = 1 } = {}) {
    if (!this.on) return;
    const g = this.game, u = this.uniforms, cam = g.camera;
    u.uTime.value = g.time;
    u.uCam.value.copy(cam.position);
    u.uDensity.value = density; u.uGain.value = gain;
    if (ambient) u.uAmb.value.copy(ambient).multiplyScalar(ambientK);
    const h = g.post?.targets?.comp?.height || g.renderer.domElement.height;
    u.uPx.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    const fl = g.player && g.player.flashlight, L = fl && fl.light;
    if (L && L.intensity > 0) {
      L.getWorldPosition(u.uSpotPos.value);
      L.target.getWorldPosition(this._v);
      u.uSpotDir.value.copy(this._v).sub(u.uSpotPos.value).normalize();
      u.uSpotColor.value.copy(L.color).multiplyScalar(L.intensity);
      u.uSpotCos.value = Math.cos(L.angle);
    } else u.uSpotColor.value.setRGB(0, 0, 0);
    const lights = g.lamps ? g.lamps.lights : [];
    for (let i = 0; i < LIGHTS; i++) {
      const l = lights[i];
      if (l && l.intensity > 0) { u.uLampP.value[i].set(l.position.x, l.position.y, l.position.z, l.distance || 10); u.uLampC.value[i].copy(l.color).multiplyScalar(l.intensity); }
      else u.uLampC.value[i].setRGB(0, 0, 0);
    }
  }

  // Into the hazed picture (post.js afterComp), over what is already there.
  draw(renderer, target, depthTexture, camera) {
    if (!this.on || !this.count) return;
    this.uniforms.tDepth.value = depthTexture;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, camera);
    renderer.autoClear = ac;
  }
}
