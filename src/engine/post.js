// post.js: everything that happens to the picture AFTER the 3D scene is drawn.
//
//   1. draw the scene into an off-screen image (with a depth image: how far away each pixel is)
//   2. draw water on top (it needs a copy of what is behind it, to look see-through, and of how
//      far away each pixel is, to know how much water lies in front of it)
//   3. light shafts: walk along each pixel's line of sight and ask the sun's shadow map
//      "is this bit of air in sunlight?" (this is why beams appear exactly where windows are)
//   4. ambient occlusion: darken creases and corners, where less sky light can reach
//   5. bloom: very bright things glow
//   6. lens and film: distortion, color fringes, exposure, tone mapping, vignette, grain
//   7. anti-aliasing: smooth the jagged edges, either within one picture (FXAA) or over time
//      (TAA: each frame looks through a slightly different spot of every pixel, and the frames
//      are averaged, see mTaa)
import * as THREE from 'three';
import { STAIN_GLSL } from './materials.js';

const DEPTH_PACK_RANGE = 1024;   // metres; the packed depth copy holds 0 .. this (in 1/16 mm steps)
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const COMMON = /* glsl */ `
varying vec2 vUv;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uProjInv;
vec3 viewPos(vec2 uv, float d) { vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
`;

// Reading the depth copy (targets.depth): distance of a pixel from the camera in metres. On
// devices that cannot draw into float images, the copy is an ordinary 8-bit color image with the
// distance spread over its red, green and blue bytes (uDepthPacked = 1), so the water's
// thickness and the steam's soft edges still work there. Shaders that read the copy include
// this and set tDepthCopy / uDepthPacked (water.js and steam.js do).
export const DEPTH_READ_GLSL = /* glsl */ `
uniform sampler2D tDepthCopy; uniform float uDepthPacked;
float hsDepthCopy(vec2 uv) {
  vec4 t = texture2D(tDepthCopy, uv);
  return uDepthPacked > 0.5 ? dot(t.rgb, vec3(1.0, 1.0 / 255.0, 1.0 / 65025.0)) * ${DEPTH_PACK_RANGE.toFixed(1)} : t.r;
}`;

// Where inside its pixel each frame looks (temporal smoothing, mTaa): the first 8 points of the
// Halton sequence in base 2 and 3, which cover a pixel evenly however many of them are averaged.
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

function mat(frag, uniforms, extra = {}) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMMON + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
}

export class Post {
  constructor(renderer, Q) {
    this.r = renderer; this.Q = Q;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new THREE.Mesh(g, null); this.quad.frustumCulled = false;
    this.scn = new THREE.Scene(); this.scn.add(this.quad);
    this.hdr = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    // Without float images the depth copy is packed into 8-bit color (see DEPTH_READ_GLSL).
    this.depthPacked = this.hdr !== THREE.HalfFloatType;
    this.frame = 0;
    // Look settings. The game changes these (per room, per time of day, in the settings menu).
    this.fx = {
      exposure: 1.0, hdrPeak: 1, aa: null, sharp: 0, motionBlur: 0, bloom: 0.1, bloomThreshold: 1.0, vignette: 0.42, grain: 0.035, distort: 0.045, chroma: 0.0014,
      // automatic exposure, like an eye or a camera: key = how bright the average should end up,
      // adapt = how strongly to compensate (0 off .. 1 fully), adaptRate = speed per second
      key: 0.2, adapt: 0.8, adaptRate: 1.6, evMin: 0.08, evMax: 60,
      saturation: 1.06, contrast: 1.05, tint: new THREE.Color(1, 1, 1), fade: 0, fadeColor: new THREE.Color(0, 0, 0),
      // color grade: dark parts lean cool blue-green, bright parts lean warm (the golden-hour look)
      shadowTint: new THREE.Color(0.93, 1.0, 1.08), highTint: new THREE.Color(1.07, 1.0, 0.9),
      aoStrength: 0.75, aoRadius: 0.9, volDensity: 0.04, volG: 0.55, volMax: 46,
      // under water (set by the water system): underwater 0..1 turns it on, waterLevel is the
      // height of the surface the camera is at, so the picture can split along the waterline
      underwater: 0, waterLevel: 0, waterFogColor: new THREE.Color(0.03, 0.2, 0.22), waterFogDensity: 0.16, wobble: 0,
      // How the water's haze changes with the direction you look: waterFogBase looking down,
      // plus waterFogLift looking up (light comes from the surface). waterRays: faint shafts of
      // surface light seen looking up (0 = none). waterSil: how much darker than the open water
      // a solid thing stays far away (0 = none), fading with distance at waterSilK per metre: so
      // the silhouettes of big buildings stand against the lighter water above them, instead of
      // dissolving into one flat colour (the drowned city, src/world/zones/deep.js).
      waterFogBase: 0.5, waterFogLift: 1.1, waterRays: 0, waterSil: 0, waterSilK: 0.01,
    };
    // Called after the haze is applied, to draw into the finished (not yet exposed) picture:
    // afterComp(renderer, target, depthTexture, camera). The water's floating specks use it
    // (engine/silt.js): they carry their own haze, and are hidden behind what the depth shows.
    this.afterComp = null;
    // Called with (scene, camera) before the scene is drawn, when there is water: the water
    // system photographs its mirror image of the room here (see water/mirror.js).
    this.beforeScene = null;
    // A finished picture of the same view laid over the drawn scene before the light shafts,
    // exposure, bloom and film look: { texture, mix } (mix 0..1). The ray-traced view uses it
    // (raytrace.js), so its picture gets exactly the same treatment as the drawn one.
    this.overlay = null;
    this._makeMaterials();
    this.targets = {};
  }

  _rt(w, h, { depth = false, type = this.hdr, filter = THREE.LinearFilter, mips = false, format = THREE.RGBAFormat } = {}) {
    const t = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type, format, minFilter: mips ? THREE.LinearMipmapLinearFilter : filter, magFilter: filter, depthBuffer: depth, stencilBuffer: false, generateMipmaps: mips });
    if (depth) { t.depthTexture = new THREE.DepthTexture(t.width, t.height); t.depthTexture.type = THREE.UnsignedIntType; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; }
    return t;
  }

  resize(w, h) {
    for (const k in this.targets) { const t = this.targets[k]; if (Array.isArray(t)) t.forEach((x) => x.dispose()); else t.dispose(); }
    this.w = w; this.h = h;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    const T = (this.targets = {});
    T.scene = this._rt(w, h, { depth: true });
    T.copy = this._rt(hw, hh);
    // Distance of every pixel from the camera (along the view direction, in metres), copied
    // next to the color copy. The water cannot read the real depth image while it is drawing
    // into the very same picture, so it reads this copy to know how deep the water is in front
    // of the floor; steam reads it to fade softly where it touches things.
    // (Half floats keep about 3 significant digits: 1 cm at 10 m, plenty for soft edges.)
    T.depth = this.depthPacked
      ? this._rt(hw, hh, { type: THREE.UnsignedByteType, filter: THREE.NearestFilter })   // packed bytes must not be blended
      : this._rt(hw, hh, { type: THREE.HalfFloatType, format: THREE.RedFormat });
    T.vol = this._rt(hw, hh); T.volB = this._rt(hw, hh);
    T.ao = this._rt(hw, hh, { type: THREE.UnsignedByteType }); T.aoB = this._rt(hw, hh, { type: THREE.UnsignedByteType });
    T.comp = this._rt(w, h, { mips: true });   // with smaller copies, used to measure average brightness
    T.adaptA = this._rt(1, 1, { filter: THREE.NearestFilter }); T.adaptB = this._rt(1, 1, { filter: THREE.NearestFilter });
    this.adaptLod = Math.max(0, Math.floor(Math.log2(Math.max(w, h))) - 2); this.snapAdapt = true;
    T.ldr = this._rt(w, h, { type: THREE.UnsignedByteType });
    this.taaFresh = false; this.taaAge = 0;   // the history (T.taaA) holds nothing usable yet
    T.bloom = [];
    let bw = hw, bh = hh;
    for (let i = 0; i < this.Q.bloom; i++) { T.bloom.push(this._rt(bw, bh)); bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); }
    T.bloomUp = T.bloom.slice(0, -1).map((b) => this._rt(b.width, b.height));
  }

  _makeMaterials() {
    const Q = this.Q;
    this.mCopy = mat(`uniform sampler2D tMap; void main() { gl_FragColor = texture2D(tMap, vUv); }`, { tMap: { value: null } });
    this.mDepthCopy = mat(DEPTH + `void main() {
        float d = -viewPos(vUv, texture2D(tDepth, vUv).x).z;
      #ifdef PACKED
        float v = clamp(d / ${DEPTH_PACK_RANGE.toFixed(1)}, 0.0, 0.99999);
        vec3 e = fract(v * vec3(1.0, 255.0, 65025.0));
        e -= e.yzz * vec3(1.0 / 255.0, 1.0 / 255.0, 0.0);
        gl_FragColor = vec4(e, 1.0);
      #else
        gl_FragColor = vec4(d, 0.0, 0.0, 1.0);
      #endif
      }`, { tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() } }, this.depthPacked ? { defines: { PACKED: 1 } } : {});

    // Motion blur from the camera's own movement: where each pixel was on screen a frame ago
    // (its depth, put back into the world, seen by last frame's camera), then a few samples
    // along that path. Only the camera's motion counts, not that of moving things, and nothing
    // closer than 0.35 m (what the player holds moves with the camera). uAmount is the shutter:
    // 0.5 blurs over half a frame's movement, like a film camera. The path is capped so a
    // sudden turn smears, it does not wipe the picture.
    this.mMotion = mat(DEPTH + /* glsl */ `
      uniform sampler2D tMap; uniform mat4 uCamWorld, uPrevVP; uniform float uAmount, uMax, uFrame; uniform vec2 uRes;
      void main() {
        float d = texture2D(tDepth, vUv).x;
        vec3 vp = viewPos(vUv, min(d, 0.99999));
        vec4 prev = uPrevVP * (uCamWorld * vec4(vp, 1.0));
        vec2 vel = (vUv - (prev.xy / prev.w * 0.5 + 0.5)) * uAmount;
        float len = length(vel * uRes);
        if (-vp.z < 0.35 || prev.w <= 0.0 || len < 0.75) { gl_FragColor = texture2D(tMap, vUv); return; }
        vel *= min(1.0, uMax / len);
        float j = ign(gl_FragCoord.xy + uFrame * 5.588) - 0.5;
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 8; i++) acc += texture2D(tMap, vUv - vel * ((float(i) + 0.5 + j) / 8.0 - 0.5)).rgb;
        gl_FragColor = vec4(acc / 8.0, 1.0);
      }`, { tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, tMap: { value: null }, uCamWorld: { value: new THREE.Matrix4() },
      uPrevVP: { value: new THREE.Matrix4() }, uAmount: { value: 0.5 }, uMax: { value: 40 }, uFrame: { value: 0 }, uRes: { value: new THREE.Vector2() } });
    // Temporal smoothing (TAA). Every frame the scene is drawn shifted by a fraction of a pixel
    // (JITTER), so over 8 frames each pixel has looked at 8 spots inside itself. This pass keeps
    // a running average of the frames (the history): finished edges, thin wires and railings
    // that no longer crawl, and the light shafts' and the shading's noise smoothed too.
    // When the camera moves, each pixel finds where it was a frame ago (its depth, put back into
    // the world, seen by last frame's camera) and takes the average from there. Things that move
    // by themselves are not followed: for them, and wherever the old place shows something else
    // (an edge uncovered), the history is pulled into the range of colours around the pixel
    // now (the 3 x 3 neighbourhood), so it cannot leave trails. Averaging happens on
    // compressed brightness (x / (1 + x)), or one bright speck would outweigh 15 dark frames.
    this.mTaa = mat(DEPTH + /* glsl */ `
      uniform sampler2D tMap, tHist; uniform mat4 uCamWorld, uPrevVP; uniform vec2 uPx; uniform float uKeep;
      vec3 tm(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
      vec3 itm(vec3 c) { return c / max(1e-4, 1.0 - max(c.r, max(c.g, c.b))); }
      vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
      vec3 fromY(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
      // the history between pixels, sharp (Catmull-Rom from 5 bilinear reads), so the
      // picture does not soften each frame it is carried along
      vec3 hist(vec2 uv) {
        vec2 sp = uv / uPx, t1 = floor(sp - 0.5) + 0.5, f = sp - t1;
        vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
        vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
        vec2 a = (t1 - 1.0) * uPx, b = (t1 + w2 / w12) * uPx, c = (t1 + 2.0) * uPx;
        vec3 r = texture2D(tHist, vec2(b.x, a.y)).rgb * (w12.x * w0.y) + texture2D(tHist, vec2(a.x, b.y)).rgb * (w0.x * w12.y)
          + texture2D(tHist, b).rgb * (w12.x * w12.y) + texture2D(tHist, vec2(c.x, b.y)).rgb * (w3.x * w12.y)
          + texture2D(tHist, vec2(b.x, c.y)).rgb * (w12.x * w3.y);
        return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0);
      }
      void main() {
        vec3 cur = toY(tm(texture2D(tMap, vUv).rgb));
        vec3 m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(1e9), hi = vec3(-1e9);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec3 s = toY(tm(texture2D(tMap, vUv + vec2(float(x), float(y)) * uPx).rgb));
          m1 += s; m2 += s * s; lo = min(lo, s); hi = max(hi, s);
        }
        m1 /= 9.0; vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
        lo = max(lo, m1 - 1.25 * sd); hi = min(hi, m1 + 1.25 * sd);
        // where this pixel was a frame ago; what the player holds moves with the camera: stays
        vec2 puv = vUv;
        vec3 vp = viewPos(vUv, min(texture2D(tDepth, vUv).x, 0.99999));
        if (-vp.z > 0.35) { vec4 p = uPrevVP * (uCamWorld * vec4(vp, 1.0)); puv = p.w > 0.0 ? p.xy / p.w * 0.5 + 0.5 : vec2(-1.0); }
        vec3 h = toY(tm(hist(puv)));
        bool off = uKeep <= 0.0 || any(lessThan(puv, vec2(0.0))) || any(greaterThan(puv, vec2(1.0))) || any(isnan(h));
        // pull the history toward the middle of the neighbourhood's range until it lies inside
        vec3 ctr = 0.5 * (hi + lo), ext = 0.5 * (hi - lo) + 1e-4, v = h - ctr, q = abs(v / ext);
        float m = max(q.x, max(q.y, q.z));
        if (m > 1.0) h = ctr + v / m;
        // moving: a little less history (less smearing), still enough to keep edges smooth
        float speed = length((vUv - puv) / uPx);
        float keep = off ? 0.0 : uKeep * mix(1.0, 0.8, clamp(speed / 16.0, 0.0, 1.0));
        gl_FragColor = vec4(itm(fromY(mix(cur, h, keep))), 1.0);
      }`, { tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, tMap: { value: null }, tHist: { value: null }, uCamWorld: { value: new THREE.Matrix4() },
      uPrevVP: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() }, uKeep: { value: 0.9 } });
    this.projSave = new THREE.Matrix4(); this.projInvSave = new THREE.Matrix4();

    this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.prevCamPos = new THREE.Vector3(); this.camPos = new THREE.Vector3(); this.hasPrev = false;

    this.mAO = mat(DEPTH + /* glsl */ `
      uniform mat4 uProj; uniform vec2 uRes; uniform float uRadius;
      void main() {
        float d = texture2D(tDepth, vUv).x;
        if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
        vec3 P = viewPos(vUv, d);
        vec2 px = 1.0 / uRes;
        vec3 Pr = viewPos(vUv + vec2(px.x, 0.0), texture2D(tDepth, vUv + vec2(px.x, 0.0)).x);
        vec3 Pl = viewPos(vUv - vec2(px.x, 0.0), texture2D(tDepth, vUv - vec2(px.x, 0.0)).x);
        vec3 Pu = viewPos(vUv + vec2(0.0, px.y), texture2D(tDepth, vUv + vec2(0.0, px.y)).x);
        vec3 Pd = viewPos(vUv - vec2(0.0, px.y), texture2D(tDepth, vUv - vec2(0.0, px.y)).x);
        vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
        vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
        vec3 N = normalize(cross(dx, dy));
        vec3 T = normalize(abs(N.z) < 0.9 ? cross(N, vec3(0.0, 0.0, 1.0)) : cross(N, vec3(1.0, 0.0, 0.0)));
        vec3 B = cross(N, T);
        float rot = ign(gl_FragCoord.xy) * 6.2831853, occ = 0.0;
        float radius = uRadius * clamp(-P.z * 0.35, 0.35, 1.0);
        for (int i = 0; i < AO_SAMPLES; i++) {
          float fi = (float(i) + 0.5) / float(AO_SAMPLES);
          float a = float(i) * 2.399963 + rot, rr = sqrt(fi);
          vec3 dir = T * (cos(a) * rr) + B * (sin(a) * rr) + N * sqrt(1.0 - fi * 0.9);
          vec3 S = P + dir * radius * mix(0.15, 1.0, fi * fi);
          vec4 c = uProj * vec4(S, 1.0);
          vec2 suv = c.xy / c.w * 0.5 + 0.5;
          float sz = viewPos(suv, texture2D(tDepth, suv).x).z;
          occ += step(S.z + 0.025, sz) * smoothstep(0.0, 1.0, radius / max(abs(P.z - sz), 1e-4));
        }
        gl_FragColor = vec4(1.0 - occ / float(AO_SAMPLES));
      }`, { tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uRadius: { value: 0.9 } },
      { defines: { AO_SAMPLES: Math.max(1, Q.ao) } });

    this.mOverlay = mat(`uniform sampler2D tMap; uniform float uMix; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, uMix); }`,
      { tMap: { value: null }, uMix: { value: 0 } }, { transparent: true, blending: THREE.NormalBlending });

    // A 4 x 4 box blur (16 taps between texels: weights 1, 2, 2, 2, 1 over five texels, which is
    // one of each place in a 4-wide pattern). The light shafts rely on that (see mVol).
    this.mBlur = mat(/* glsl */ `uniform sampler2D tMap; uniform vec2 uPx;
      void main() { vec4 s = vec4(0.0);
        for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) s += texture2D(tMap, vUv + (vec2(float(x), float(y)) - 0.5) * uPx);
        gl_FragColor = s / 16.0; }`, { tMap: { value: null }, uPx: { value: new THREE.Vector2() } });

    this.mVol = mat(DEPTH + STAIN_GLSL + /* glsl */ `
      uniform highp sampler2DShadow tShadow; uniform mat4 uShadowMatrix, uCamWorld;
      uniform vec3 uCamPos, uSunDir, uSunColor, uSpotPos, uSpotDir, uSpotColor;
      uniform float uDensity, uG, uMaxDist, uFrame, uSpotCos;
      // the air in a sunbeam glows in the color of the window the beam came through (the same
      // function as the window and the floor patches: STAIN_GLSL in materials.js)
      vec3 sunTint(vec3 w) {
        #ifdef VOL_TINT
        return hsStainTint(w, uSunDir);
        #else
        return vec3(1.0);
        #endif
      }
      // Where along its step each pixel looks. A few steps over tens of metres are far apart, and
      // the sun often comes in as thin blades (through gaps in boards, broken panes): with a random
      // start per pixel, one pixel in ten hits a blade and glows while its neighbours miss it, and
      // the blur turns those lone hits into bright blots and checks hanging in the air. Instead the
      // 16 pixels of every 4 x 4 block start at the 16 sixteenths of a step (a Bayer pattern), and
      // the blur after this pass weighs exactly one of each: every blurred pixel has looked at the
      // air sixteen times as finely as its own steps, so a blade reads as a soft, even beam.
      const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
      void main() {
        float d = texture2D(tDepth, vUv).x;
        vec3 wp = (uCamWorld * vec4(viewPos(vUv, d), 1.0)).xyz;
        vec3 ray = wp - uCamPos; float len = min(length(ray), uMaxDist); vec3 dir = normalize(ray);
        float stepLen = len / float(VOL_STEPS);
        int cell = int(mod(gl_FragCoord.x, 4.0)) + 4 * int(mod(gl_FragCoord.y, 4.0));
        float dither = fract((BAYER[cell] + 0.5) / 16.0 + uFrame * 0.618034);
        float cosT = dot(dir, uSunDir), g = uG;
        float phase = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * cosT, 1.5)) + 0.03;
        vec3 sun = vec3(0.0); float spot = 0.0;
        for (int i = 0; i < VOL_STEPS; i++) {
          vec3 p = uCamPos + dir * (float(i) + dither) * stepLen;
          vec4 sc = uShadowMatrix * vec4(p, 1.0); sc.xyz /= sc.w;
          if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
            // Almost no bias: these points are air, not a surface, so there is no shadow acne to
            // hide. (A surface's bias, 0.0015 of the map's 220 m depth, lit a third of a metre of
            // air behind every wall facing the sun: indoors that sheet glowed as white blocks.)
            float vis = texture(tShadow, vec3(sc.xy, sc.z - 0.00005));
            if (vis > 0.0) sun += vis * sunTint(p);
          }
          vec3 L = p - uSpotPos; float dl = length(L);
          float cone = smoothstep(uSpotCos, mix(uSpotCos, 1.0, 0.5), dot(L / max(dl, 1e-3), uSpotDir));
          spot += cone / (1.0 + dl * dl * 0.35);
        }
        gl_FragColor = vec4((uSunColor * sun * phase + uSpotColor * spot * 0.02) * stepLen * uDensity, 1.0);
      }`, {
        tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, tShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
        uSpotPos: { value: new THREE.Vector3() }, uSpotDir: { value: new THREE.Vector3(0, 0, -1) }, uSpotColor: { value: new THREE.Color(0, 0, 0) }, uSpotCos: { value: 0.9 },
        uDensity: { value: 0.02 }, uG: { value: 0.55 }, uMaxDist: { value: 46 }, uFrame: { value: 0 },
        uStainP: { value: null }, uStainU: { value: null }, uStainV: { value: null }, uStainS: { value: null }, tStain: { value: null }, uStainRegion: { value: null },
      }, { defines: Object.assign({ VOL_STEPS: Math.max(1, Q.vol) }, Q.volTint ? { VOL_TINT: 1 } : {}) });

    this.mComp = mat(DEPTH + /* glsl */ `
      uniform sampler2D tScene, tAO, tVol; uniform float uAo, uVol, uUnder, uFogDensity, uWaterLevel, uFogBase, uFogLift, uRays, uSil, uSilK, uTime; uniform vec3 uFogColor; uniform mat4 uCamWorld;
      // Shafts of light from the surface, seen from below: vertical beams look like rays fanning
      // out from the point straight overhead, so they are stripes around it (by the angle round
      // the vertical), drifting slowly, strongest looking up and fading toward the horizon.
      float hsRays(vec3 d) {
        float a = atan(d.z, d.x), t = uTime;
        float s = 0.55 * sin(a * 7.0 + t * 0.05) + 0.3 * sin(a * 13.0 - t * 0.07 + 1.7) + 0.25 * sin(a * 23.0 + t * 0.11 + 4.1);
        return pow(max(s, 0.0), 2.2) * smoothstep(0.15, 0.85, d.y) + 0.35 * pow(max(d.y, 0.0), 6.0);
      }
      void main() {
        vec3 c = texture2D(tScene, vUv).rgb;
        c *= mix(1.0, texture2D(tAO, vUv).r, uAo);
        vec3 vol = texture2D(tVol, vUv).rgb * uVol;
        if (uUnder > 0.0) {
          // Is this pixel looking out from under the water? Ask where its line of sight starts
          // (on the camera's near plane): below the water level means under water. With the
          // camera bobbing at the surface this splits the picture along the waterline.
          float wy = (uCamWorld * vec4(viewPos(vUv, 0.0), 1.0)).y - uWaterLevel;
          float under = (1.0 - smoothstep(-0.002, 0.002, wy)) * uUnder;
          vec3 vp = viewPos(vUv, texture2D(tDepth, vUv).x);
          float dist = length(vp);
          float trans = exp(-dist * uFogDensity);
          // Under water the light comes from above: the haze is brighter looking up, darker down.
          vec3 wd = normalize(mat3(uCamWorld) * vp);
          float up = wd.y;
          vec3 fog = uFogColor * (uFogBase + uFogLift * smoothstep(-0.4, 1.0, up));
          if (uRays > 0.0) fog += uFogColor * uRays * hsRays(wd);
          // A solid thing hides the lit water behind it: it stays darker than the open water
          // for longer than its own colour lasts (open water, at the far plane, keeps it all).
          fog *= 1.0 - uSil * exp(-dist * uSilK);
          vec3 tint = mix(vec3(1.0), uFogColor / max(max(uFogColor.r, max(uFogColor.g, uFogColor.b)), 1e-4), 0.45);
          c = mix(c, mix(c * tint, fog, 1.0 - trans), under);
          c *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.005, abs(wy))) * uUnder;   // the waterline itself: a thin dark meniscus
          // The light-shaft pass measured AIR all along the line of sight. In the water those
          // shafts would hang as pale grey sheets, so there they take the water's color and
          // fade with the same haze as everything else.
          vol = mix(vol, vol * tint * tint * (0.35 + 0.65 * trans), under);
        }
        c += vol;
        gl_FragColor = vec4(max(c, 0.0), 1.0);
      }`, { tScene: { value: null }, tAO: { value: null }, tVol: { value: null }, tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() },
        uAo: { value: 0 }, uVol: { value: 0 }, uUnder: { value: 0 }, uFogDensity: { value: 0.1 }, uFogColor: { value: new THREE.Color() },
        uFogBase: { value: 0.5 }, uFogLift: { value: 1.1 }, uRays: { value: 0 }, uSil: { value: 0 }, uSilK: { value: 0.01 }, uTime: { value: 0 },
        uWaterLevel: { value: 0 }, uCamWorld: { value: new THREE.Matrix4() } });

    // Measures the average brightness of the picture (center counts more) and eases toward it.
    this.mAdapt = mat(/* glsl */ `uniform sampler2D tMap, tPrev; uniform float uLod, uRate;
      void main() { float s = 0.0, ws = 0.0;
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
          vec2 uv = (vec2(float(x), float(y)) + 0.5) / 4.0;
          float w = 1.3 - length(uv - 0.5);
          s += w * log(max(dot(textureLod(tMap, uv, uLod).rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4)); ws += w; }
        float cur = s / ws, prev = texture2D(tPrev, vec2(0.5)).r;
        gl_FragColor = vec4(mix(prev, cur, uRate), 0.0, 0.0, 1.0); }`, { tMap: { value: null }, tPrev: { value: null }, uLod: { value: 6 }, uRate: { value: 1 } });

    this.mBright = mat(/* glsl */ `uniform sampler2D tMap; uniform float uThreshold;
      void main() { vec3 c = min(texture2D(tMap, vUv).rgb, vec3(40.0));
        float l = max(c.r, max(c.g, c.b)); float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
        gl_FragColor = vec4(c * k, 1.0); }`, { tMap: { value: null }, uThreshold: { value: 1 } });
    this.mDown = mat(/* glsl */ `uniform sampler2D tMap; uniform vec2 uPx;
      void main() { vec4 s = texture2D(tMap, vUv + uPx * vec2(-1.0, -1.0)) + texture2D(tMap, vUv + uPx * vec2(1.0, -1.0))
        + texture2D(tMap, vUv + uPx * vec2(-1.0, 1.0)) + texture2D(tMap, vUv + uPx * vec2(1.0, 1.0));
        gl_FragColor = s * 0.25; }`, { tMap: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.mUp = mat(/* glsl */ `uniform sampler2D tMap, tAdd; uniform vec2 uPx;
      void main() { vec4 s = texture2D(tMap, vUv) * 4.0;
        s += (texture2D(tMap, vUv + uPx * vec2(1.0, 0.0)) + texture2D(tMap, vUv - uPx * vec2(1.0, 0.0)) + texture2D(tMap, vUv + uPx * vec2(0.0, 1.0)) + texture2D(tMap, vUv - uPx * vec2(0.0, 1.0))) * 2.0;
        s += texture2D(tMap, vUv + uPx) + texture2D(tMap, vUv - uPx) + texture2D(tMap, vUv + uPx * vec2(1.0, -1.0)) + texture2D(tMap, vUv + uPx * vec2(-1.0, 1.0));
        gl_FragColor = s / 16.0 + texture2D(tAdd, vUv); }`, { tMap: { value: null }, tAdd: { value: null }, uPx: { value: new THREE.Vector2() } });

    this.mFinal = mat(/* glsl */ `
      #include <tonemapping_pars_fragment>
      uniform sampler2D tMap, tBloom, tAdapt; uniform float uKey, uAdapt, uEvMin, uEvMax; uniform float uBloom, uVignette, uGrain, uDistort, uChroma, uSat, uContrast, uFade, uTime, uAspect, uWobble, uHdrPeak;
      // Film grain: random specks about 1.3 pixels across, softly joined, new every frame. (It was
      // a fixed screen pattern before, which only looked like grain while FXAA blurred it; with
      // temporal smoothing it showed as a fine mesh.)
      float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float grain(vec2 fc, float t) {
        vec2 p = fc / 1.3 + fract(vec2(t * 17.13, t * 29.71)) * 512.0;   // (a new place in the noise each frame)
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
        return (mix(mix(a, b, f.x), mix(c, d, f.x), f.y) - 0.5) * 0.8;   // (no stronger than the old pattern looked: plain noise shows more than a pattern)
      }
      uniform vec3 uTint, uFadeColor, uShadowTint, uHighTint;
      void main() {
        vec2 uv = vUv + uWobble * 0.004 * vec2(sin(vUv.y * 28.0 + uTime * 2.1), cos(vUv.x * 24.0 + uTime * 1.7));
        vec2 c = uv - 0.5; float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0)) / (uAspect * uAspect * 0.25 + 0.25);
        vec2 uvd = 0.5 + c * (1.0 + uDistort * r2) / (1.0 + uDistort);
        vec2 ca = c * uChroma * r2 * 3.0;
        vec3 col = vec3(texture2D(tMap, uvd + ca).r, texture2D(tMap, uvd).g, texture2D(tMap, uvd - ca).b);
        col += texture2D(tBloom, uvd).rgb * uBloom;
        float ev = clamp(pow(uKey / max(exp(texture2D(tAdapt, vec2(0.5)).r), 1e-4), uAdapt), uEvMin, uEvMax);
        vec3 xs = col * uTint * ev;               // the scene's real brightness after exposure (kept for HDR screens)
        col = AgXToneMapping(xs);   // multiplies by the exposure, then squeezes bright values into range
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, uSat);
        col = (col - 0.5) * uContrast + 0.5;
        col *= mix(uShadowTint, uHighTint, smoothstep(0.04, 0.75, l));
        col *= 1.0 - uVignette * smoothstep(0.25, 1.0, r2);
        // (strongest in the middle tones, like film's: near black it would read as noise, not grain)
        col += grain(gl_FragCoord.xy, uTime) * uGrain * (0.3 + 0.7 * smoothstep(0.02, 0.3, l)) * (1.0 - 0.6 * l);
        col = mix(max(col, 0.0), uFadeColor, uFade);
        // HDR screens (hdr.js): the picture above stays exactly as it is, but things that are truly
        // bright in the scene (the sun, a bulb, a glint, a sunbeam on stone) and already near white
        // are lifted above white, up to uHdrPeak times white. Then everything is divided by the
        // peak so it fits the 8-bit canvas; hdr.js multiplies it back on the HDR canvas.
        if (uHdrPeak > 1.0) {
          float ls = dot(xs, vec3(0.2126, 0.7152, 0.0722)), ld = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col *= 1.0 + (uHdrPeak - 1.0) * smoothstep(0.5, 0.98, ld) * smoothstep(0.8, 12.0, ls);
          col /= uHdrPeak;
        }
        col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
        gl_FragColor = vec4(col, 1.0);
      }`, { tMap: { value: null }, tBloom: { value: null }, tAdapt: { value: null }, uKey: { value: 0.2 }, uAdapt: { value: 0.8 }, uEvMin: { value: 0.1 }, uEvMax: { value: 50 }, toneMappingExposure: { value: 1 }, uBloom: { value: 0.1 }, uVignette: { value: 0.4 }, uGrain: { value: 0.03 },
        uDistort: { value: 0.07 }, uChroma: { value: 0.002 }, uSat: { value: 1 }, uContrast: { value: 1 }, uFade: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1.6 }, uWobble: { value: 0 }, uHdrPeak: { value: 1 },
        uTint: { value: new THREE.Color(1, 1, 1) }, uFadeColor: { value: new THREE.Color(0, 0, 0) }, uShadowTint: { value: new THREE.Color(1, 1, 1) }, uHighTint: { value: new THREE.Color(1, 1, 1) } });

    // The last pass: edge smoothing (FXAA) and, if the player wants it, sharpening. The sharpening
    // pushes each pixel away from the average of its four neighbours, then clamps it to their
    // range, so edges get crisper without bright or dark halos around them.
    this.mFxaa = mat(/* glsl */ `uniform sampler2D tMap; uniform vec2 uPx; uniform float uAA, uSharp;
      float L(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
      vec3 S(vec2 o) { return texture2D(tMap, vUv + o).rgb; }
      void main() {
        vec3 cM = S(vec2(0.0)), cN = S(vec2(0.0, uPx.y)), cS = S(vec2(0.0, -uPx.y)), cE = S(vec2(uPx.x, 0.0)), cW = S(vec2(-uPx.x, 0.0));
        float lM = L(cM), lN = L(cN), lS = L(cS), lE = L(cE), lW = L(cW);
        float lMin = min(lM, min(min(lN, lS), min(lE, lW))), lMax = max(lM, max(max(lN, lS), max(lE, lW)));
        vec3 res = cM;
        if (uAA > 0.5 && lMax - lMin >= max(0.0312, lMax * 0.125)) {
          float lNW = L(S(vec2(-uPx.x, uPx.y))), lNE = L(S(uPx));
          float lSW = L(S(-uPx)), lSE = L(S(vec2(uPx.x, -uPx.y)));
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
          float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uPx;
          vec3 A = 0.5 * (texture2D(tMap, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tMap, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 B = A * 0.5 + 0.25 * (texture2D(tMap, vUv - dir * 0.5).rgb + texture2D(tMap, vUv + dir * 0.5).rgb);
          float lB = L(B);
          res = (lB < lMin || lB > lMax) ? A : B;
        }
        if (uSharp > 0.001) {
          vec3 avg = 0.25 * (cN + cS + cE + cW);
          vec3 mn = min(cM, min(min(cN, cS), min(cE, cW))), mx = max(cM, max(max(cN, cS), max(cE, cW)));
          // only where there is a real edge or detail: film grain and noise stay as they are
          float w = smoothstep(0.08, 0.24, lMax - lMin);
          res = clamp(res + (res - avg) * uSharp * w, mn, mx);
        }
        gl_FragColor = vec4(res, 1.0);
      }`, { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uAA: { value: 1 }, uSharp: { value: 0 } });
  }

  _pass(material, target) {
    this.quad.material = material;
    this.r.setRenderTarget(target);
    this.r.render(this.scn, this.cam);
  }

  // Draws one frame. `env` supplies the sun and its shadow map; `spot` the flashlight.
  render(scene, camera, { env, spot = null, time = 0, dt = 1 / 60, hasWater = true } = {}) {
    const r = this.r, T = this.targets, fx = this.fx, Q = this.Q;
    this.frame++;
    // The scene is drawn up to four times a frame (the mirror, the world, water, see-through) and
    // three.js works out every object's place again before each. Once is enough: nothing moves
    // between them. (In the town that was 4 x 1600 objects, the biggest single JavaScript cost.)
    scene.updateMatrixWorld();
    const autoPlace = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false;
    const ov = this.overlay, ovMix = ov && ov.texture ? Math.min(1, Math.max(0, ov.mix)) : 0;
    // edge smoothing: 'taa' (over time), 'fxaa' (within the picture), 'both' (over time, then
    // within the picture for what is left: softest, steadiest) or false; null: the preset's
    const aa = fx.aa == null ? (Q.taa ? 'taa' : Q.fxaa ? 'fxaa' : false) : fx.aa === true ? 'fxaa' : fx.aa;
    // (a traced picture averages its own frames: no shifting under it)
    const taa = (aa === 'taa' || aa === 'both') && ovMix <= 0;
    if (taa) {
      // shift the whole picture by a fraction of a pixel (see mTaa); undone after the scene
      const j = JITTER[this.frame % JITTER.length], e = camera.projectionMatrix.elements;
      this.projSave.copy(camera.projectionMatrix); this.projInvSave.copy(camera.projectionMatrixInverse);
      e[8] += (j[0] * 2) / this.w; e[9] += (j[1] * 2) / this.h;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    try {
      if (hasWater && this.beforeScene) this.beforeScene(scene, camera);
      r.autoClear = true;
      camera.layers.set(0); camera.layers.enable(3);   // 0 = the world, 3 = small things left out of probes
      // onAllLayers: every light is on every layer, so the water (1) and see-through (2) passes
      // below see the same lights as this one. With no lights in those passes three.js counted a
      // change of lights twice a frame and looked up the shader of every lit material again in the
      // next frame (about 8% of the JavaScript time in the town). Their materials ignore lights;
      // the shadow map is drawn once a frame anyway (main.js asks for one update).
      r.setRenderTarget(T.scene); r.render(scene, camera);
      r.autoClear = false;
      if (hasWater) {
        this.mCopy.uniforms.tMap.value = T.scene.texture; this._pass(this.mCopy, T.copy);
        this.mDepthCopy.uniforms.tDepth.value = T.scene.depthTexture; this.mDepthCopy.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
        this._pass(this.mDepthCopy, T.depth);
        camera.layers.set(1); r.setRenderTarget(T.scene); r.render(scene, camera);   // 1 = water surfaces
      }
      if (ovMix > 0) { this.mOverlay.uniforms.tMap.value = ov.texture; this.mOverlay.uniforms.uMix.value = ovMix; this._pass(this.mOverlay, T.scene); }
      camera.layers.set(2); r.setRenderTarget(T.scene); r.render(scene, camera);
    } finally {
      scene.matrixWorldAutoUpdate = autoPlace;
      if (taa) { camera.projectionMatrix.copy(this.projSave); camera.projectionMatrixInverse.copy(this.projInvSave); }
    }
    camera.layers.set(0);
    r.autoClear = true;

    const depth = T.scene.depthTexture;
    const projInv = camera.projectionMatrixInverse;

    // light shafts
    let volOn = fx.shafts !== false && Q.vol > 0 && env && env.sun.shadow.map && env.sun.shadow.map.depthTexture && fx.volDensity > 0;
    if (volOn) {
      const u = this.mVol.uniforms;
      u.tDepth.value = depth; u.uProjInv.value.copy(projInv); u.uCamWorld.value.copy(camera.matrixWorld);
      u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      u.tShadow.value = env.sun.shadow.map.depthTexture; u.uShadowMatrix.value.copy(env.sun.shadow.matrix);
      u.uSunDir.value.copy(env.sunDir); u.uSunColor.value.copy(env.sun.color).multiplyScalar(env.sun.intensity);
      u.uDensity.value = fx.volDensity; u.uG.value = fx.volG; u.uMaxDist.value = fx.volMax; u.uFrame.value = this.frame % 64;
      u.uStainP.value = env.GU.uStainP.value; u.uStainU.value = env.GU.uStainU.value; u.uStainV.value = env.GU.uStainV.value; u.uStainS.value = env.GU.uStainS.value;
      u.tStain.value = env.GU.tStain.value; u.uStainRegion.value = env.GU.uStainRegion.value;
      if (spot && spot.intensity > 0.01) {
        spot.getWorldPosition(u.uSpotPos.value); spot.target.getWorldPosition(u.uSpotDir.value).sub(u.uSpotPos.value).normalize();
        // The flashlight may say how much of it lights the air, and that only its core does
        // (userData.haze, userData.hazeAngle; see player/flashlight.js). Otherwise: the whole cone.
        const hz = spot.userData.haze ?? 1, ha = spot.userData.hazeAngle ?? spot.angle;
        u.uSpotColor.value.copy(spot.color).multiplyScalar(spot.intensity * hz); u.uSpotCos.value = Math.cos(Math.min(ha, spot.angle));
      } else u.uSpotColor.value.setRGB(0, 0, 0);
      this._pass(this.mVol, T.vol);
      this.mBlur.uniforms.tMap.value = T.vol.texture; this.mBlur.uniforms.uPx.value.set(1 / T.vol.width, 1 / T.vol.height);
      this._pass(this.mBlur, T.volB);
    }

    // ambient occlusion
    const aoOn = Q.ao > 0 && fx.aoStrength > 0;
    if (aoOn) {
      const u = this.mAO.uniforms;
      u.tDepth.value = depth; u.uProjInv.value.copy(projInv); u.uProj.value.copy(camera.projectionMatrix);
      u.uRes.value.set(T.ao.width, T.ao.height); u.uRadius.value = fx.aoRadius;
      this._pass(this.mAO, T.ao);
      this.mBlur.uniforms.tMap.value = T.ao.texture; this.mBlur.uniforms.uPx.value.set(1 / T.ao.width, 1 / T.ao.height);
      this._pass(this.mBlur, T.aoB);
    }

    // combine
    {
      const u = this.mComp.uniforms;
      u.tScene.value = T.scene.texture; u.tAO.value = T.aoB.texture; u.tVol.value = T.volB.texture; u.tDepth.value = depth; u.uProjInv.value.copy(projInv);
      // (a traced picture has its own, real darkening of corners: no extra on top of it)
      u.uAo.value = aoOn ? fx.aoStrength * (1 - ovMix) : 0; u.uVol.value = volOn ? 1 : 0;
      u.uUnder.value = fx.underwater; u.uFogDensity.value = fx.waterFogDensity; u.uFogColor.value.copy(fx.waterFogColor);
      u.uWaterLevel.value = fx.waterLevel; u.uCamWorld.value.copy(camera.matrixWorld);
      u.uFogBase.value = fx.waterFogBase; u.uFogLift.value = fx.waterFogLift; u.uRays.value = fx.waterRays; u.uSil.value = fx.waterSil; u.uSilK.value = fx.waterSilK; u.uTime.value = time;
      this._pass(this.mComp, T.comp);
      if (this.afterComp) { this.afterComp(r, T.comp, depth, camera); r.setRenderTarget(null); }
    }

    // Where the camera is now and was a frame ago (temporal smoothing and motion blur use it).
    // A jump (a bookmark, a checkpoint, a resize) starts both afresh: a path across the whole
    // screen is not a movement.
    let C = T.comp;   // the picture so far (the passes below may replace it)
    camera.updateMatrixWorld();
    this.curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    const jumped = !this.hasPrev || this.snapAdapt || this.camPos.distanceToSquared(this.prevCamPos) > 4;
    let moved = false;
    if (!jumped) { const a = this.curVP.elements, b = this.prevVP.elements; for (let i = 0; i < 16 && !moved; i++) moved = Math.abs(a[i] - b[i]) > 1e-5; }

    // temporal smoothing (see mTaa)
    if (taa) {
      if (!T.taaA) { T.taaA = this._rt(this.w, this.h); T.taaB = this._rt(this.w, this.h); this.taaFresh = false; }
      const u = this.mTaa.uniforms;
      u.tMap.value = C.texture; u.tHist.value = T.taaA.texture; u.tDepth.value = depth; u.uProjInv.value.copy(projInv);
      u.uCamWorld.value.copy(camera.matrixWorld); u.uPrevVP.value.copy(this.prevVP); u.uPx.value.set(1 / this.w, 1 / this.h);
      // (only a real cut starts the history afresh; snapping the exposure is not one)
      const cut = !this.hasPrev || this.camPos.distanceToSquared(this.prevCamPos) > 4 || !this.taaFresh;
      u.uKeep.value = cut ? 0 : 0.9; this.taaAge = cut ? 0 : this.taaAge + 1;
      this._pass(this.mTaa, T.taaB);
      const t = T.taaA; T.taaA = T.taaB; T.taaB = t;   // this frame's result is the next one's history
      C = T.taaA; this.taaFresh = true;
    } else this.taaFresh = false;

    // motion blur (see mMotion). Skipped when the camera has not moved, and for one frame after a jump.
    if (fx.motionBlur > 0.001 && moved && ovMix < 1) {
      if (!T.mb) T.mb = this._rt(this.w, this.h);
      const u = this.mMotion.uniforms;
      u.tMap.value = C.texture; u.tDepth.value = depth; u.uProjInv.value.copy(projInv); u.uCamWorld.value.copy(camera.matrixWorld);
      u.uPrevVP.value.copy(this.prevVP); u.uAmount.value = fx.motionBlur; u.uMax.value = 0.03 * Math.max(this.w, this.h); u.uFrame.value = this.frame % 64;
      u.uRes.value.set(this.w, this.h);
      this._pass(this.mMotion, T.mb);
      C = T.mb;
    }
    this.prevVP.copy(this.curVP); this.prevCamPos.copy(this.camPos); this.hasPrev = true;

    // automatic exposure
    {
      const u = this.mAdapt.uniforms;
      // (the average brightness, from the picture before smoothing: only that one has small copies)
      u.tMap.value = T.comp.texture; u.tPrev.value = T.adaptA.texture; u.uLod.value = this.adaptLod;
      u.uRate.value = this.snapAdapt ? 1 : 1 - Math.exp(-dt * fx.adaptRate); this.snapAdapt = false;
      this._pass(this.mAdapt, T.adaptB);
      const t = T.adaptA; T.adaptA = T.adaptB; T.adaptB = t;
    }

    // bloom: shrink the bright parts step by step, then add the blurry copies back together
    const B = T.bloom;
    this.mBright.uniforms.tMap.value = C.texture; this.mBright.uniforms.uThreshold.value = fx.bloomThreshold;
    this._pass(this.mBright, B[0]);
    for (let i = 1; i < B.length; i++) {
      this.mDown.uniforms.tMap.value = B[i - 1].texture; this.mDown.uniforms.uPx.value.set(0.5 / B[i - 1].width, 0.5 / B[i - 1].height);
      this._pass(this.mDown, B[i]);
    }
    let up = B[B.length - 1];
    for (let i = B.length - 2; i >= 0; i--) {
      this.mUp.uniforms.tMap.value = up.texture; this.mUp.uniforms.tAdd.value = B[i].texture; this.mUp.uniforms.uPx.value.set(1 / up.width, 1 / up.height);
      this._pass(this.mUp, T.bloomUp[i]); up = T.bloomUp[i];
    }

    // lens, film, tone mapping; then edge smoothing and sharpening, when either is on
    // (a history only a few frames old has not smoothed the edges yet: FXAA does, meanwhile)
    const fxaa = aa === 'fxaa' || aa === 'both' || (taa && this.taaAge < 3), edge = fxaa || fx.sharp > 0.001;
    {
      const u = this.mFinal.uniforms;
      u.tMap.value = C.texture; u.tBloom.value = up.texture; u.toneMappingExposure.value = fx.exposure;
      u.tAdapt.value = T.adaptA.texture; u.uKey.value = fx.key; u.uAdapt.value = fx.adapt; u.uEvMin.value = fx.evMin; u.uEvMax.value = fx.evMax;
      u.uBloom.value = fx.bloom; u.uVignette.value = fx.vignette; u.uGrain.value = fx.grain; u.uDistort.value = fx.distort; u.uChroma.value = fx.chroma;
      u.uSat.value = fx.saturation; u.uContrast.value = fx.contrast; u.uFade.value = fx.fade; u.uFadeColor.value.copy(fx.fadeColor);
      u.uTint.value.copy(fx.tint); u.uShadowTint.value.copy(fx.shadowTint); u.uHighTint.value.copy(fx.highTint); u.uTime.value = time; u.uAspect.value = this.w / this.h; u.uWobble.value = fx.wobble; u.uHdrPeak.value = fx.hdrPeak;
      this._pass(this.mFinal, edge ? T.ldr : null);
    }
    if (edge) {
      const v = this.mFxaa.uniforms;
      v.tMap.value = T.ldr.texture; v.uPx.value.set(1 / this.w, 1 / this.h); v.uAA.value = fxaa ? 1 : 0; v.uSharp.value = fx.sharp;
      this._pass(this.mFxaa, null);
    }
  }
}
