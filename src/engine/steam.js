// steam.js: soft wisps of steam rising off warm water.
//
// Each wisp is a flat card that always turns to face the camera, painted with soft cloudy
// noise. Where a wisp is, how big and how see-through it is at any moment is worked out on the
// graphics card from the clock alone (born at the surface, rising, swelling, fading away, born
// again somewhere else), so the computer does no per-wisp work each frame.
//
// Three things make it look like steam and not like cards:
//   - it fades out where it touches the water or a wall (it reads the depth copy post.js makes),
//     and near the camera, so you never see a card's edge;
//   - it is lit by the room (the blurriest reflection photo) and glows where a sunbeam crosses
//     it, more when you look toward the sun (fine droplets scatter light mostly forward);
//   - the noise inside each card drifts and turns slowly, so the wisp seems to curl.
import * as THREE from 'three';
import { GU } from './materials.js';
import { wispTexture } from './water/textures.js';
import { DEPTH_READ_GLSL } from './post.js';

const PER_BODY = 40;   // wisps per warm pool: enough for a soft veil, cheap to draw

const VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime, uLevel, uAmount;
  uniform vec4 uRect;
  uniform samplerCube tEnvCube;
  uniform float uEnvScale;
  varying vec2 vUv; varying float vAlpha, vViewZ, vY; varying vec3 vWorld, vAmb; varying vec4 vSeed;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float life = 7.0 + 5.0 * aSeed.x;
    float t = uTime + aSeed.y * life;
    float cycle = floor(t / life), a = fract(t / life);
    float h1 = hash(cycle * 13.1 + aSeed.z * 71.0), h2 = hash(cycle * 7.7 + aSeed.w * 53.0);
    vec2 start = mix(uRect.xy + 0.25, uRect.zw - 0.25, vec2(h1, h2));
    float age = a * life;
    // rises slowly, a little faster as it warms the air above, and sways on the draft
    vec3 c = vec3(start.x, uLevel + 0.04 + age * (0.07 + 0.012 * age), start.y);
    c.x += sin(uTime * 0.23 + aSeed.z * 6.28) * 0.25 * a + age * 0.02;
    c.z += cos(uTime * 0.19 + aSeed.w * 6.28) * 0.22 * a;
    float size = 0.45 + a * 1.5 + aSeed.x * 0.3;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float rot = aSeed.z * 6.28 + a * 0.6 * (aSeed.w - 0.5);
    vec2 p = mat2(cos(rot), sin(rot), -sin(rot), cos(rot)) * position.xy;
    vec3 w = c + (right * p.x + up * p.y) * size * 0.5;
    vWorld = w; vY = w.y; vUv = position.xy; vSeed = aSeed;
    vAlpha = smoothstep(0.0, 0.18, a) * (1.0 - smoothstep(0.45, 1.0, a)) * uAmount;
    vAmb = (textureLod(tEnvCube, vec3(0.0, 1.0, 0.0), 7.0).rgb * 0.5 + textureLod(tEnvCube, vec3(0.0, 0.0, 1.0), 7.0).rgb * 0.5) * uEnvScale;
    vec4 mv = viewMatrix * vec4(w, 1.0);
    vViewZ = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  uniform sampler2D tWisp;
  ${DEPTH_READ_GLSL}
  uniform highp sampler2DShadow tShadow;
  uniform mat4 uShadowMatrix;
  uniform vec3 uSunDir, uSunColor, uTint;
  uniform vec2 uRes;
  uniform float uTime, uLevel, uDepthOn, uShadowOn;
  varying vec2 vUv; varying float vAlpha, vViewZ, vY; varying vec3 vWorld, vAmb; varying vec4 vSeed;
  void main() {
    float r = length(vUv);
    if (r > 1.0 || vAlpha <= 0.001) discard;
    vec2 q = vUv * 0.35 + vSeed.zw * 7.0 + vec2(uTime * 0.012, -uTime * 0.02);
    vec2 n = texture2D(tWisp, q).rg;
    float wisp = mix(n.r, n.g, vSeed.x);
    float dens = (1.0 - smoothstep(0.15, 1.0, r)) * smoothstep(0.3, 0.75, wisp + 0.25 * (1.0 - r));
    float alpha = dens * vAlpha * 0.34;
    // soft where it meets things, at the water line and right in front of the camera
    if (uDepthOn > 0.5) alpha *= clamp((hsDepthCopy(gl_FragCoord.xy / uRes) - vViewZ) / 0.6, 0.0, 1.0);
    alpha *= smoothstep(uLevel, uLevel + 0.3, vY) * smoothstep(0.25, 1.2, vViewZ);
    if (alpha < 0.002) discard;
    // light: the room, plus the sun where it reaches (forward scattering: brighter toward it)
    vec3 V = normalize(vWorld - cameraPosition);
    float g = 0.55, ct = dot(V, uSunDir);
    float phase = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * ct, 1.5));
    float vis = 0.0;
    if (uShadowOn > 0.5) {
      vec4 sc = uShadowMatrix * vec4(vWorld, 1.0); sc.xyz /= sc.w;
      if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) vis = texture(tShadow, vec3(sc.xy, sc.z - 0.002));
    }
    vec3 col = (vAmb * 1.25 + uSunColor * vis * phase * 1.5) * uTint;
    gl_FragColor = vec4(col, alpha);
  }`;

export class Steam {
  // envScale: { value } that dims the room light taken from the reflection photo (water.js
  // keeps it up to date; 1 = the photo is as bright as the room is now).
  constructor(game, envScale = { value: 1 }) {
    this.game = game; this.items = [];
    this.wisps = wispTexture();
    this.shared = {
      uTime: { value: 0 }, tWisp: { value: this.wisps }, tDepthCopy: { value: null }, uDepthPacked: { value: 0 }, uDepthOn: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
      tEnvCube: GU.tEnvCube, uEnvScale: envScale, uSunDir: GU.uSunDirW, uSunColor: { value: new THREE.Color(0, 0, 0) },
      tShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 },
    };
  }

  // Adds a veil of steam over a warm body of water (see water/bodies.js). Returns the mesh.
  add(body, parent, seed = 1) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(PER_BODY * 4);
    let s = seed * 9301 + 49297;
    for (let i = 0; i < seeds.length; i++) { s = (s * 9301 + 49297) % 233280; seeds[i] = s / 233280; }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = PER_BODY;
    const own = { uLevel: { value: body.level }, uAmount: { value: 1 }, uRect: { value: new THREE.Vector4(body.x0, body.z0, body.x1, body.z1) }, uTint: { value: new THREE.Color(1.0, 0.97, 0.92) } };
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: Object.assign({}, this.shared, own), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    m.name = 'steam';
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'steam:' + body.id; mesh.frustumCulled = false;
    mesh.layers.set(2);            // drawn after the water, like other see-through effects
    mesh.renderOrder = 10;
    mesh.onBeforeRender = () => this._bind();
    parent.add(mesh);
    this.items.push({ body, mesh, own });
    return mesh;
  }

  _bind() {
    const g = this.game, T = g.post && g.post.targets, sh = this.shared;
    sh.tDepthCopy.value = T && T.depth ? T.depth.texture : null; sh.uDepthOn.value = sh.tDepthCopy.value ? 1 : 0;
    sh.uDepthPacked.value = g.post && g.post.depthPacked ? 1 : 0;
    if (g.post) sh.uRes.value.set(g.post.w, g.post.h);
    const sun = g.env && g.env.sun, map = sun && sun.shadow.map;
    sh.tShadow.value = map ? map.depthTexture : null;
    sh.uShadowOn.value = map && map.depthTexture && sun.intensity > 0.02 ? 1 : 0;
    if (map) sh.uShadowMatrix.value.copy(sun.shadow.matrix);
  }

  // amount(body) -> 0..1, how strongly a body steams right now (0 when it is drained).
  update(dt, time, amount) {
    const sh = this.shared, g = this.game;
    sh.uTime.value = time;
    if (g.env) sh.uSunColor.value.copy(g.env.sun.color).multiplyScalar(g.env.sun.intensity);
    for (const it of this.items) {
      const a = amount(it.body);
      it.own.uAmount.value = a; it.own.uLevel.value = it.body.level;
      it.mesh.visible = a > 0.001;
    }
  }
}
