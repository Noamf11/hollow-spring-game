// Materials: how each surface reacts to light. All of them are standard physically based
// materials from three.js, plus a few small additions of our own that are spliced into
// their shader code (see patchStandard below):
//   1. caustics: the dancing light patterns water throws onto pool floors, walls and ceilings
//      (they reshape the light that already arrives, direct and bounced, and add none of their
//      own: so they take the color of whatever light falls there)
//   2. stained glass: sunlight that passes through a colored window arrives colored
//   3. a switch that lets the light-probe grid, not the reflection image, supply bounce light
//   4. baked light: surfaces with a place in the zone's lightmap pages take the light arriving
//      on them from the pictures that Blender ray-traced (see lightmaps.js)
//   5. wear that needs no geometry (off until a zone turns it on, see src/world/kit/wear.js):
//      dust on every face that looks up, the marks old floods left on everything they reached,
//      and a film of algae where the water meets walls
import * as THREE from 'three';
import { SWAY_GLSL } from '../physics/cloth.js';
import { RGBM_GLSL } from './rgbm.js';

// Uniforms shared by every material. Changing a value here changes it everywhere at once.
// An array of vectors shared by every material is kept as ONE flat Float32Array (the uniform's
// `value`), with a vector in `v[i]` that reads and writes its own slice of it. three.js hands a
// flat array to WebGL as it is; an array of Vector3s it copied number by number into a new flat
// array each time a material was drawn after a different one (12% of the JavaScript in the town).
const flat = (size) => class extends (size === 3 ? THREE.Vector3 : THREE.Vector4) {
  constructor(buf, at) { super(); this._b = buf; this._o = at; }
  get x() { return this._b ? this._b[this._o] : 0; } set x(a) { if (this._b) this._b[this._o] = a; }
  get y() { return this._b ? this._b[this._o + 1] : 0; } set y(a) { if (this._b) this._b[this._o + 1] = a; }
  get z() { return this._b ? this._b[this._o + 2] : 0; } set z(a) { if (this._b) this._b[this._o + 2] = a; }
  get w() { return this._b && size === 4 ? this._b[this._o + 3] : 0; } set w(a) { if (this._b && size === 4) this._b[this._o + 3] = a; }
};
const Flat3 = flat(3), Flat4 = flat(4);
const vecs = (n, size) => { const value = new Float32Array(n * size), C = size === 3 ? Flat3 : Flat4; return { value, v: Array.from({ length: n }, (_, i) => new C(value, i * size)) }; };
const v4s = (n) => vecs(n, 4), v3s = (n) => vecs(n, 3);
export const GU = {
  uTime: { value: 0 },
  uPoolA: v4s(4),           // per pool: minX, minZ, maxX, maxZ
  uPoolB: v4s(4),           // per pool: water level, floor height, caustic strength, wall-glow strength
  uSunDirW: { value: new THREE.Vector3(0, 1, 0) },   // direction toward the sun
  uStainP: v3s(3),          // stained windows: center,
  uStainU: v3s(3),          //   half-width vector,
  uStainV: v3s(3),          //   half-height vector,
  uStainS: { value: [0, 0, 0] },       //   style number (0 = unused)
  tStain: { value: null },             // the windows' pictures (one atlas, see textures/library.js)
  uStainRegion: v4s(2),     //   where style 1 and style 2 sit in it: u0, v0, u1, v1
  tHsNoise: { value: null },           // slow noise that varies big surfaces (see withMacro)
  uEnvDiffuse: { value: 1 },
  uEnvPos: { value: new THREE.Vector3() },   // where the room's reflection photo was taken
  uEnvMin: { value: new THREE.Vector3(-1e4, -1e4, -1e4) },   // the room's box, for box-projected reflections
  uEnvMax: { value: new THREE.Vector3(1e4, 1e4, 1e4) },
  tEnvCube: { value: null },                 // the sharp reflection photo (used by water)
  // baked light (filled by lightmaps.js): the pages of every loaded zone, layer by layer, how
  // much each layer counts (per zone slot, up to 5 layers each), where each zone's pages start
  // (in texture layers), how many layers each zone's pages have (3, or 5 with the dusk pair), on/off
  tHsLm: { value: null },
  // (8 zone slots: LM_MAX_ZONES in lightmaps.js; the shader's arrays below are the same size)
  uLmW: v3s(40),
  uLmBase: { value: [0, 0, 0, 0, 0, 0, 0, 0] },
  uLmN: { value: [3, 3, 3, 3, 3, 3, 3, 3] },
  uLmOn: { value: 0 },
  // Wear (see WEAR below and src/world/kit/wear.js). All zero: no wear, and the shader skips it.
  uWear: { value: new THREE.Vector4(0, 0, 0, 0) },        // dust, algae at the water line, how much darker the silt is, growth (the Deep)
  uDustTint: { value: new THREE.Color(0.62, 0.58, 0.52) },  // the colour of settled dust (linear)
  uTideA: v4s(4),          // per old flood line: minX, minZ, maxX, maxZ of where it is
  uTideB: v4s(4),          //   its height, how far below it the stain reaches, strength (0 = none), salt
};

// GLSL shared with the window glass, the colored sunlight on every surface (hsSunTint below)
// and the light-shaft pass (post.js), so the colored patches on the floor and in the air match
// the window exactly. The design is a picture (assets/textures/stained_*.webp).
export const STAIN_GLSL = /* glsl */ `
uniform vec3 uStainP[3];
uniform vec3 uStainU[3];
uniform vec3 uStainV[3];
uniform float uStainS[3];
uniform sampler2D tStain;
uniform vec4 uStainRegion[2];
// p runs from -1 to 1 across the window's box (x to the right as seen from inside, y up).
// Returns where that point of the window is in the atlas.
vec2 hsStainUV(vec2 p, float style) {
  vec4 R = style < 1.5 ? uStainRegion[0] : uStainRegion[1];
  return mix(R.xy, R.zw, clamp(p * 0.5 + 0.5, 0.0, 1.0));
}
// The window's glass at p: rgb = its color, a = 1 on glass, 0 outside the arch.
vec4 hsStain(vec2 p, float style, float lod) {
  return textureLod(tStain, hsStainUV(p, style), lod);
}
// If the straight line from point w toward the sun passes through a stained window, the light
// arriving at w has that window's color at the crossing point; otherwise it is white.
// The sun is not a point but a small disk, so the farther w is from the window, the softer the
// colored patch: we read the picture blurrier (a coarser mipmap level) with distance.
vec3 hsStainTint(vec3 w, vec3 sunDir) {
  vec3 tint = vec3(1.0);
  for (int i = 0; i < 3; i++) {
    if (uStainS[i] <= 0.0) continue;
    vec3 n = cross(uStainU[i], uStainV[i]);
    float dn = dot(sunDir, n);
    if (abs(dn) < 1e-5) continue;
    float t = dot(uStainP[i] - w, n) / dn;
    if (t <= 0.0) continue;
    vec3 rel = w + sunDir * t - uStainP[i];
    vec2 ab = vec2(dot(rel, uStainU[i]) / dot(uStainU[i], uStainU[i]), dot(rel, uStainV[i]) / dot(uStainV[i], uStainV[i]));
    if (abs(ab.x) < 1.0 && abs(ab.y) < 1.0) {
      vec4 R = uStainS[i] < 1.5 ? uStainRegion[0] : uStainRegion[1];
      float texel = 2.0 * length(uStainU[i]) / (float(textureSize(tStain, 0).x) * (R.z - R.x));
      float lod = clamp(log2(max(1.0, t * 0.005 / texel)), 0.0, 5.0);
      vec4 c = hsStain(ab, uStainS[i], lod);
      // where the picture is see-through (outside the arch) the wall's own shadow decides.
      // The atlas is painted a little dark (it is also what the eye sees against the bright
      // sky), so the light is brightened by half, but never past white: glass only takes light
      // away, so a pale pane must not throw a patch brighter than the plain sun. Scaling the
      // whole color down keeps its hue.
      vec3 g = c.rgb * 1.5;
      g /= max(1.0, max(g.r, max(g.g, g.b)));
      tint = mix(vec3(1.0), g, c.a);
    }
  }
  return tint;
}`;

// Box projection (see envprobe.js): turn a reflected direction into the direction from the
// photo's position to the point of the room's box that the reflected ray hits.
export const BOX_GLSL = /* glsl */ `
vec3 hsBoxDir(vec3 dir, vec3 wp) {
  wp = clamp(wp, uEnvMin + 0.02, uEnvMax - 0.02);
  vec3 d = dir + vec3(equal(dir, vec3(0.0))) * 1e-5;
  vec3 tm = max((uEnvMax - wp) / d, (uEnvMin - wp) / d);
  float t = min(tm.x, min(tm.y, tm.z));
  return normalize(wp + d * t - uEnvPos);
}`;

const PARS = /* glsl */ `
varying vec3 vHsWorld;
uniform float uTime;
uniform vec4 uPoolA[4];
uniform vec4 uPoolB[4];
uniform vec3 uSunDirW;
uniform float uEnvDiffuse;
uniform vec3 uEnvPos;
uniform vec3 uEnvMin;
uniform vec3 uEnvMax;
${STAIN_GLSL}
${BOX_GLSL}
// A web of bright lines that drifts and folds, like light focused by ripples.
float hsCaustic(vec2 p, float t) {
  vec2 w = p + 0.35 * vec2(sin(p.y * 1.7 + t * 0.9), cos(p.x * 1.9 - t * 0.8));
  w += 0.2 * vec2(sin(w.y * 3.1 - t * 1.3), cos(w.x * 2.7 + t * 1.1));
  float a = abs(sin(w.x * 2.3 + sin(w.y * 1.3 + t * 0.5) * 1.5));
  float b = abs(sin(w.y * 2.1 + sin(w.x * 1.7 - t * 0.6) * 1.5));
  float c = abs(sin((w.x + w.y) * 1.6 + t * 0.4));
  float web = min(min(a, b), c);
  return pow(1.0 - web, 7.0) * 2.2;
}
// Sunlight arriving at this point, colored if it came through a stained window.
vec3 hsSunTint(vec3 w) { return hsStainTint(w, uSunDirW); }
// Baked light. vHsLm = (page + u, v, 4096 + zone slot) on a surface whose zone's baked light is
// loaded; anything else (props, moving things, a zone without a bake) has a small z there.
uniform highp sampler2DArray tHsLm;
uniform vec3 uLmW[ 40 ];
uniform float uLmBase[ 8 ];
uniform float uLmN[ 8 ];
uniform float uLmOn;
varying vec3 vHsLm;
${RGBM_GLSL}
// Weights of the cubic B-spline for the four pixels around a point a share f past the second.
vec4 hsCubicW( float f ) {
  vec4 n = vec4( 1.0, 2.0, 3.0, 4.0 ) - f, s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4( x, y, z, 6.0 - x - y - z ) / 6.0;
}
// The light arriving here from the baked layers (sun bounce, sky, lamps, and in zones baked at
// dusk too the dusk sun and sky), each times its weight.
vec3 hsBakedLight() {
  int zi = int( vHsLm.z - 4095.5 );
  float page = floor( vHsLm.x );
  vec2 uv = vec2( vHsLm.x - page, vHsLm.y );
  float slot = uLmBase[ zi ] + page * uLmN[ zi ];
  int n = int( uLmN[ zi ] + 0.5 );
  // Smooth (cubic B-spline) filtering, from four ordinary bilinear reads per layer: plain
  // bilinear shows the 10 cm pixels of the bake as stair steps along every sharp edge of light
  // (sky through a hole in the roof, a patch of sun). Reads stay within the charts' 2-pixel margin.
  vec2 lmSize = vec2( textureSize( tHsLm, 0 ).xy );
  vec2 p = uv * lmSize - 0.5, f = fract( p ); p -= f;
  vec4 xc = hsCubicW( f.x ), yc = hsCubicW( f.y );
  vec4 c = p.xxyy + vec2( -0.5, 1.5 ).xyxy;
  vec4 sw = vec4( xc.xz + xc.yw, yc.xz + yc.yw );
  vec4 o = ( c + vec4( xc.yw, yc.yw ) / sw ) / lmSize.xxyy;
  float sx = sw.x / ( sw.x + sw.y ), sy = sw.z / ( sw.z + sw.w );
  vec3 e = vec3( 0.0 );
  // A layer that counts nothing right now is not read at all: the lamps by day, the golden-hour
  // pair once dusk has fully come, the dusk pair before it starts (four reads saved per layer).
  for ( int l = 0; l < 5; l ++ ) {
    if ( l >= n ) break;
    vec3 w = uLmW[ zi * 5 + l ];
    if ( w.x + w.y + w.z <= 0.0 ) continue;
    float z = slot + float( l );
    vec3 a = hsRgbmDecode( texture( tHsLm, vec3( o.xz, z ) ) ), b = hsRgbmDecode( texture( tHsLm, vec3( o.yz, z ) ) );
    vec3 cc = hsRgbmDecode( texture( tHsLm, vec3( o.xw, z ) ) ), d = hsRgbmDecode( texture( tHsLm, vec3( o.yw, z ) ) );
    e += mix( mix( d, cc, sx ), mix( b, a, sx ), sy ) * w;
  }
  return e;
}
uniform sampler2D tHsNoise;
uniform vec4 uWear;
uniform vec3 uDustTint;
uniform vec4 uTideA[4];
uniform vec4 uTideB[4];
uniform float uHsWearK;`;

// Wear painted by the shader itself, in world space, so it costs no geometry and no draw call:
//   dust   every face that looks up gathers a grey-beige film that hides the shine and the fine
//          bumps of what is under it (thicker in drifts, read from slow noise)
//   tide   an old flood line: a crisp dark mark where the water stood longest, the stain fading
//          down below it with fainter marks where it paused on the way down, a crust of salt just
//          above it and damp that soaked higher into porous stuff (plaster, stone, wood; not metal
//          or glaze); silt settled on whatever faced up under it
//   algae  a slimy green-brown film just under and just above the water line of a pool
// uHsWearK is the material's own share (userData.wear, default 1): glass and lamp globes take less.
// It goes after the normal map is read: it changes the colour, the roughness and the normal
// before any light is computed.
const WEAR = /* glsl */ `
if (uHsWearK > 0.0 && uWear.x + uWear.y + uTideB[0].z + uTideB[1].z + uTideB[2].z + uTideB[3].z > 0.0) {
  vec3 hsNW = normalize(inverseTransformDirection(nonPerturbedNormal, viewMatrix));
  vec3 hsP = vHsWorld;
  // how porous: matt stuff drinks water, polished stone, glaze and metal do not
  float hsPor = clamp(roughnessFactor * 1.25 - 0.1, 0.0, 1.0) * (1.0 - metalnessFactor);
  // noise read on the plane the face looks along, so walls and floors both get it unstretched
  vec2 hsQ = abs(hsNW.y) > 0.7 ? hsP.xz : (abs(hsNW.x) > abs(hsNW.z) ? hsP.zy : hsP.xy);
  vec4 hsF = texture2D(tHsNoise, hsQ * 0.83);
  vec4 hsC = texture2D(tHsNoise, hsQ * 0.11 + vec2(0.37, 0.61));
  float hsUp = smoothstep(0.4, 0.92, hsNW.y);
  vec3 hsSilt = vec3(0.27, 0.235, 0.17) * (1.0 - uWear.z);   // (uWear.z: darker silt, in the Deep)
  float hsDry = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 A = uTideA[i], B = uTideB[i];
    if (B.z <= 0.0) continue;
    vec2 o2 = max(max(A.xy - hsP.xz, hsP.xz - A.zw), 0.0);
    float k = B.z * uHsWearK * (1.0 - smoothstep(0.0, 0.4, length(o2)));
    if (k <= 0.0) continue;
    // the line wanders by a centimetre or two: the water was never perfectly still
    float h = hsP.y - B.x - (hsF.r - 0.5) * 0.04 - (hsF.b - 0.5) * 0.012;
    float aa = max(fwidth(h), 0.0015);
    float below = 1.0 - smoothstep(-aa, aa, h);
    float depth = clamp(-h / max(B.y, 0.05), 0.0, 1.0);
    float mark = 1.0 - smoothstep(0.004, 0.014 + aa, abs(h + 0.006));
    float marks = 0.0;
    for (int j = 1; j <= 3; j++) {
      float hj = h + B.y * (0.21 * float(j) + 0.05 * hsC.g) + (hsF.g - 0.5) * 0.025 * float(j);
      marks = max(marks, (1.0 - smoothstep(0.002, 0.008 + aa, abs(hj))) * (0.5 - 0.11 * float(j)));
    }
    // the salt crust: in patches, feathering out upwards, only a little paler than the wall
    float salt = B.w * smoothstep(-aa, aa, h) * (1.0 - smoothstep(0.0, 0.02 + 0.06 * hsF.g, h)) * smoothstep(0.5, 0.75, hsF.b * 0.7 + hsF.a * 0.5);
    float wick = (1.0 - smoothstep(0.0, 0.12 + 0.45 * hsC.g * hsC.g, h)) * step(0.0, h) * hsPor;
    vec3 stained = diffuseColor.rgb * mix(vec3(0.62, 0.6, 0.53), vec3(0.84, 0.82, 0.76), depth) * (0.85 + 0.3 * hsF.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, stained, below * k * (0.45 + 0.55 * hsPor));
    diffuseColor.rgb = mix(diffuseColor.rgb, hsSilt * (0.55 + 0.5 * hsF.b), clamp(mark * 0.9 + marks, 0.0, 1.0) * k);
    diffuseColor.rgb *= 1.0 - wick * k * 0.3;
    diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb * 1.12, vec3(0.6, 0.58, 0.53)), salt * k * 0.7);
    roughnessFactor = mix(roughnessFactor, 1.0, max(salt, below * hsUp * 0.6) * k);
    // silt on whatever faces up under the line: a muddy film, thicker in hollows
    float silt = below * hsUp * k * (0.45 + 0.55 * smoothstep(0.3, 0.7, hsC.r));
    diffuseColor.rgb = mix(diffuseColor.rgb, hsSilt * (0.75 + 0.5 * hsF.g), silt * 0.8);
    normal = normalize(mix(normal, nonPerturbedNormal, silt * 0.6));
    // the Deep (uWear.w): a hundred years under water. Everything below the line loses its
    // painted colour under a dark film, with patches of growth thickest in hollows and low down.
    if (uWear.w > 0.0) {
      float gw = below * k * uWear.w;
      float g = gw * smoothstep(0.2, 0.75, hsC.r * 0.6 + hsF.g * 0.4 + depth * 0.15);
      diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35 * gw), vec3(0.06, 0.07, 0.04) * (0.6 + 0.9 * hsF.b), g * 0.7);
      roughnessFactor = mix(roughnessFactor, 0.95, g);
    }
    hsDry = min(hsDry, 1.0 - below * 0.6);
  }
  if (uWear.y > 0.0) for (int i = 0; i < 4; i++) {
    vec4 A = uPoolA[i]; vec4 B = uPoolB[i];
    if (B.x <= B.y) continue;                 // an unused or empty pool
    vec2 o2 = max(max(A.xy - hsP.xz, hsP.xz - A.zw), 0.0);
    if (length(o2) > 0.25) continue;
    float h = hsP.y - B.x;
    float film = (1.0 - smoothstep(0.0, 0.05 + 0.12 * hsF.g, h)) * smoothstep(-0.7 - 0.4 * hsF.r, -0.06, h);
    float slime = film * uWear.y * uHsWearK * smoothstep(0.25, 0.6, hsF.g * 0.8 + hsC.r * 0.4) * (0.5 + 0.5 * hsPor);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.11, 0.05) * (0.7 + 0.7 * hsF.b), slime * 0.85);
    roughnessFactor = mix(roughnessFactor, 0.3, slime * (1.0 - step(0.0, h)) * 0.8);
    hsDry = min(hsDry, 1.0 - step(h, 0.0));
  }
  // dust: never under water or on the silt, thick in drifts, thin where something was moved
  float hsDust = clamp(uWear.x * uHsWearK * hsUp * hsDry * (0.5 + 0.75 * hsC.r) * (0.7 + 0.6 * hsF.g), 0.0, 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDustTint * (0.88 + 0.24 * hsF.b), hsDust);
  roughnessFactor = mix(roughnessFactor, 0.97, hsDust);
  metalnessFactor *= 1.0 - hsDust * 0.85;
  normal = normalize(mix(normal, nonPerturbedNormal, hsDust * 0.75));
}`;

const CAUSTICS = /* glsl */ `
{
  // Water and light (the water system fills uPoolA/uPoolB every frame, see water.js).
  // UNDER the surface, the gently moving waves act like a sheet of weak lenses: they gather the
  // light that reaches the floor and walls into bright wavering lines with darker gaps between.
  // Light is not created, only moved around, so the pattern MULTIPLIES the light that already
  // arrives here: in a sun patch it becomes sharp, bright filaments; in the shade under the
  // bright glass vault it is a soft echo; in the dark it is nothing.
  // ABOVE the surface, light bouncing off the water wavers softly on nearby walls, columns and
  // the underside of the gallery.
  vec3 hsN = inverseTransformDirection(normal, viewMatrix);
  float hsDir = 1.0, hsInd = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 A = uPoolA[i]; vec4 B = uPoolB[i];
    if (B.z + B.w <= 0.0) continue;
    vec2 dxz = max(max(A.xy - vHsWorld.xz, vHsWorld.xz - A.zw), 0.0);
    float away = length(dxz);
    float depth = B.x - vHsWorld.y;
    if (away < 0.06 && depth > 0.0) {
      // Follow the sunlight back up to where it entered the water, so the pattern sits under
      // its own patch of waves; on walls the pattern also changes with height.
      vec2 p = vHsWorld.xz - uSunDirW.xz / max(uSunDirW.y, 0.3) * depth * 0.75 + vHsWorld.yy * vec2(0.8, 0.6) * (1.0 - abs(hsN.y));
      float t = uTime * 0.55;
      float c = hsCaustic(p * 2.2, t) + hsCaustic(p * 2.9 + vec2(3.1, 1.7), t * 1.21 + 4.0);   // two webs crossing, average about 0.92
      // A film of water focuses nothing; the lines are sharpest a metre or two down, then blur.
      float k = B.z * smoothstep(0.0, 0.12, depth);
      c = mix(c, 0.92, smoothstep(1.8, 5.0, depth));
      hsDir *= mix(1.0, 0.3 + 0.76 * c, k);
      hsInd *= mix(1.0, 0.64 + 0.39 * c, k);
    } else if (B.w > 0.0) {
      float fall = B.w * exp(-away * 0.35) * exp(-max(-depth, 0.0) * 0.14) * saturate(0.6 - 0.75 * hsN.y);
      if (fall > 0.004) {
        float g = hsCaustic(vHsWorld.xz * 0.6 + vHsWorld.yy * vec2(0.9, 0.7), uTime * 0.4);
        hsInd *= 1.0 + fall * (g * 0.9 - 0.12);
        hsDir *= 1.0 + fall * 0.5 * (g - 0.46);
      }
    }
  }
  reflectedLight.directDiffuse *= hsDir;
  reflectedLight.indirectDiffuse *= hsInd;
}`;

// The shader wear of the zone the player is in (world.js calls this when the zone changes; the
// zone's settings come from src/world/kit/wear.js). null: no wear.
export function setWear(w) {
  const tides = (w && w.tides) || [];
  GU.uWear.value.set(w ? w.dust || 0 : 0, w ? w.algae || 0 : 0, w ? w.siltDark || 0 : 0, w ? w.growth || 0 : 0);
  if (w && w.dustTint) GU.uDustTint.value.setRGB(w.dustTint[0], w.dustTint[1], w.dustTint[2]);
  else GU.uDustTint.value.setRGB(0.62, 0.58, 0.52);
  for (let i = 0; i < 4; i++) {
    const t = tides[i];
    if (!t) { GU.uTideA.v[i].set(0, 0, 0, 0); GU.uTideB.v[i].set(0, 0, 0, 0); continue; }
    GU.uTideA.v[i].set(t.box[0], t.box[1], t.box[2], t.box[3]);
    GU.uTideB.v[i].set(t.y, t.reach, t.strength, t.salt);
  }
}

let LIGHTS_BEGIN = null, LIGHTS_MAPS = null, ENV_PARS = null;
// The material cache key: change it whenever the shader additions change.
const KEY = 'hs-std-7';   // change it whenever the spliced shader code changes

// Splices our additions into a standard material's shader.
export function patchStandard(mat) {
  if (!LIGHTS_BEGIN) {
    const a = 'getDirectionalLightInfo( directionalLight, directLight );';
    const b = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
    const lb = THREE.ShaderChunk.lights_fragment_begin, lm = THREE.ShaderChunk.lights_fragment_maps;
    // baked light: where the point lights end (the lamps), and where the bounce light is summed up
    const sp = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', ir = '#if defined( RE_IndirectSpecular )\n\tvec3 radiance = vec3( 0.0 );';
    if (!lb.includes(a) || !lm.includes(b) || !lb.includes(sp) || !lb.includes(ir)) console.warn('Hollow Spring: three.js shader layout changed, lighting extras are off');
    // On a baked surface the baked picture already holds the lamps' light (with soft shadows and
    // bounces) and all of the bounce light, so: the lamps' live light keeps only its shine (the
    // highlight, which depends on where you stand and cannot be baked), and the bounce light of
    // probes, sky fill and reflections is replaced by the baked light. The direct sun stays live.
    const BAKED_BEGIN = 'float hsBakedK = 0.0;\nvec3 hsBaked = vec3( 0.0 );\nif ( uLmOn > 0.5 && vHsLm.z > 4000.0 ) { hsBaked = hsBakedLight(); hsBakedK = 1.0; }\n';
    LIGHTS_BEGIN = BAKED_BEGIN + lb.replace(a, a + '\n\t\tdirectLight.color *= hsSunTint( vHsWorld );')
      .replace(sp, 'reflectedLight.directDiffuse *= 1.0 - hsBakedK;\n' + sp)
      .replace(ir, '#if defined( RE_IndirectDiffuse )\n\tirradiance = mix( irradiance, hsBaked, hsBakedK );\n#endif\n' + ir);
    LIGHTS_MAPS = lm.replace(b, 'iblIrradiance += getIBLIrradiance( geometryNormal ) * uEnvDiffuse * ( 1.0 - hsBakedK );');
    const c = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', ep = THREE.ShaderChunk.envmap_physical_pars_fragment;
    if (!ep.includes(c)) console.warn('Hollow Spring: three.js reflection code changed, box projection is off');
    ENV_PARS = ep.replace(c, c + '\n\t\t\treflectVec = hsBoxDir( reflectVec, vHsWorld );');
  }
  mat.onBeforeCompile = (shader) => {
    for (const k in GU) shader.uniforms[k] = GU[k];
    // read when drawing, so a zone can change a material's share of wear after it is built
    shader.uniforms.uHsWearK = { get value() { return mat.userData.wear ?? 1; } };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHsWorld;\nattribute vec3 hsLm;\nvarying vec3 vHsLm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vHsLm = hsLm;
      { vec4 hsWp = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        hsWp = instanceMatrix * hsWp;
      #endif
        vHsWorld = ( modelMatrix * hsWp ).xyz; }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN)
      .replace('#include <lights_fragment_maps>', LIGHTS_MAPS)
      .replace('#include <envmap_physical_pars_fragment>', ENV_PARS)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WEAR)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + CAUSTICS);
  };
  mat.customProgramCacheKey = () => KEY;
  return mat;
}

// Big surfaces (a 40 m floor, a long wall) would show their texture repeating every metre or
// two. This adds a second, slow variation in world space on top of patchStandard: patches a
// little lighter or darker, warmer or greyer, duller or shinier, over 2 to 30 metres, read from a
// small noise texture. `amount` 0..1 says how strong. Chained after patchStandard's own changes,
// with its own program key (the shader differs).
//
// wet: true also reads a per-corner number `hsWet` (0 dry .. 1 soaked) that the builder writes
// (see builder.js `wet`): near a pool's edge or in a puddle, stone is darker (water fills its
// pores) and nearly a mirror (a film of water is smooth). The noise breaks the wet edge up into
// drying patches, so it never ends in a straight line.
const MACRO = /* glsl */ `
{
  vec3 hsP = vHsWorld;
  float hsA = texture2D(tHsNoise, hsP.xz * 0.031 + hsP.y * vec2(0.021, 0.017)).r;
  float hsB = texture2D(tHsNoise, (hsP.xz + hsP.yy) * 0.11 + vec2(0.37, 0.61)).g;
  float hsC = texture2D(tHsNoise, (hsP.zx - hsP.yy) * 0.23 + vec2(0.13, 0.71)).b;
  float hsM = (hsA - 0.5) * 0.9 + (hsB - 0.5) * 0.7 + (hsC - 0.5) * 0.35;
  hsMacro = hsM * uMacro;
  diffuseColor.rgb *= 1.0 + hsMacro * vec3(0.42, 0.45, 0.52);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), clamp(-hsMacro, 0.0, 0.3));
#ifdef HS_WET
  // Soaked stone loses well over half its brightness and its color deepens (water in the pores
  // stops the light scattering back out). Where vHsWet is 1 the noise cannot dry it out, so the
  // first stretch at the pool's edge is wet all along, and only the far side of the band breaks up.
  hsWetK = clamp(vHsWet * 1.8 - 0.45 + (hsB - 0.5) * 1.1 + (hsC - 0.5) * 0.6, 0.0, 1.0) * step(0.001, vHsWet);
  {
    vec3 hsD = diffuseColor.rgb * (1.0 - 0.7 * hsWetK);
    float hsL = dot(hsD, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = max(mix(vec3(hsL), hsD, 1.0 + 0.3 * hsWetK), 0.0);
  }
#endif
}`;
export function withMacro(mat, amount = 1, { wet = false } = {}) {
  const base = mat.onBeforeCompile;
  mat.userData.wet = wet;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.tHsNoise = GU.tHsNoise;
    shader.uniforms.uMacro = { value: amount };
    if (wet) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float hsWet; varying float vHsWet;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHsWet = hsWet;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uMacro; float hsMacro = 0.0; float hsWetK = 0.0;' + (wet ? '\n#define HS_WET\nvarying float vHsWet;' : ''))
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + MACRO)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.0 - hsMacro * 0.9), 0.03, 1.0);\nroughnessFactor = mix(roughnessFactor, 0.05, 0.92 * hsWetK);');
  };
  mat.customProgramCacheKey = () => KEY + '-macro' + (wet ? '-wet' : '');
  return mat;
}

// The Deep's frozen people (src/world/zones/deep.sets.js, deep.crowd.js). Their pose is baked into
// the geometry; this moves them a little, in the vertex shader, for no work on the CPU:
//   - the water rocks each one, slowly, at its own phase (from where it sits);
//   - the head drifts, and now and then jerks a few degrees and back, as if something heard you;
//   - the head turns by hsInst.w (the crowd turns watchers' heads toward you while you look away);
//   - the main cloth (hsPart.y) takes the figure's own colour, hsInst.rgb;
//   - the light they get is squeezed past a knee (E / (1 + E / FIGURE_KNEE)). The helmet lamp is
//     70 cd at your eye: a theatregoer one metre away gets thirty times the light of one six metres
//     off, and the view's exposure is set by the dark water around them. Unsqueezed, a black
//     tailcoat and a pale face both burned out to the same white, a shop mannequin. Squeezed, the
//     nearest keep their colours (dark cloth, grey skin, darker sockets) and the far ones are as
//     they were. Most of the lamp's direct shine is taken off too: it sits at your eye, so every
//     surface facing you is at the peak of its highlight. Waterlogged wool and silk are matte.
// Per corner: hsPivot (the neck's pivot), hsPart (x: belongs to the head, y: tinted cloth).
// Per figure: hsInst. One program for every figure; the numbers change, never the shader.
const FIGURE_KNEE = 0.6;   // received light (irradiance / pi) where the squeeze has halved it: the helmet lamp about 6 m away
const FIGURE_PARS = /* glsl */ `
attribute vec3 hsPivot; attribute vec2 hsPart; attribute vec4 hsInst;
uniform float uTime;
mat3 hsRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 hsRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }`;
const FIGURE_MOVE = /* glsl */ `
#ifdef USE_INSTANCING
  vec3 hsO = instanceMatrix[3].xyz;
#else
  vec3 hsO = vec3(0.0);
#endif
  float hsPh = fract(sin(dot(hsO.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float hsT = uTime + hsPh * 97.0;
  float hsK = fract(hsT * 0.019 + hsPh);
  float hsJerk = smoothstep(0.0, 0.004, hsK) * (1.0 - smoothstep(0.025, 0.06, hsK)) * (hsPh > 0.5 ? 1.0 : -1.0);
  mat3 hsHead = hsRotY(hsPart.x * (hsInst.w + 0.05 * sin(hsT * 0.13) + 0.1 * hsJerk)) * hsRotX(hsPart.x * 0.035 * sin(hsT * 0.09 + 1.3));
  float hsUp = smoothstep(hsPivot.y - 0.8, hsPivot.y - 0.1, position.y);
  mat3 hsLean = hsRotX(hsUp * 0.02 * sin(hsT * 0.21)) * hsRotY(hsUp * 0.015 * sin(hsT * 0.16 + 2.0));
  vec3 hsHip = vec3(hsPivot.x, hsPivot.y - 0.75, hsPivot.z);`;
export function withFigure(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + FIGURE_PARS)
      .replace('#include <color_vertex>', '#include <color_vertex>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n  vColor.rgb *= mix( vec3( 1.0 ), hsInst.rgb, hsPart.y );\n#endif')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + FIGURE_MOVE + '\n  objectNormal = hsLean * ( hsHead * objectNormal );')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = hsHead * ( transformed - hsPivot ) + hsPivot;\n  transformed = hsLean * ( transformed - hsHip ) + hsHip;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + KNEE_GLSL);
  };
  mat.customProgramCacheKey = () => KEY + '-figure';
  return mat;
}
// The lamp's near field squeezed (as on the Deep's figures, above), for a material that is not
// one of them: the Understudy's body, its mask and its rags. Up close the helmet lamp is far
// brighter than anything else down there; without this, even black velvet's thin shine in it
// turns a dark figure pale.
const KNEE_GLSL = `{
    vec3 hsE = reflectedLight.directDiffuse / max( diffuseColor.rgb, vec3( 0.004 ) );
    float hsK = 1.0 / ( 1.0 + max( hsE.r, max( hsE.g, hsE.b ) ) / ${FIGURE_KNEE.toFixed(2)} );
    reflectedLight.directDiffuse *= hsK;
    reflectedLight.directSpecular *= hsK * 0.45;
  }`;
export function withLampKnee(mat) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + KNEE_GLSL);
  };
  mat.customProgramCacheKey = () => key + '-knee';
  return mat;
}

// Cloth far from the player is not simulated: its vertex shader leans it in the wind and lets it
// flutter (SWAY_GLSL, the same formula as swayOffset() in src/physics/cloth.js, so the simulation
// can take over without a jump). Per cloth: uClothW, the wind at it (m/s), and uClothK = (lean per
// (m/s)², flutter, time, blend). blend 0 draws the positions the simulation wrote, 1 the sway, in
// between a mix (a cloth leaving the simulation eases into the sway). One program for every cloth
// of a material: waking or sleeping changes only numbers, never the shader.
export function withSway(mat) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.userData.uClothW = { value: new THREE.Vector3() };
  mat.userData.uClothK = { value: new THREE.Vector4(0, 0, 0, 1) };
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uClothW = mat.userData.uClothW; shader.uniforms.uClothK = mat.userData.uClothK;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uClothW; uniform vec4 uClothK; attribute vec4 hsRest; attribute vec3 hsRestN;\n' + SWAY_GLSL)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize( mix( objectNormal, hsRestN, uClothK.w ) );')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = mix( position, hsRest.xyz + hsSway( hsRest ), uClothK.w );');
  };
  mat.customProgramCacheKey = () => key + '-sway';
  return mat;
}

// The sky's brightness as seen through glass: the stained windows and the limewashed roof panes
// glow with it. One shared value (main.js writes it into the stained material every frame).
const GLOW = { value: new THREE.Color(1, 1, 1) };
// How brightly a limewashed pane glows with that daylight, at its thinnest wash. Above 1 because
// the roof faces the open sky while the stained window only sees the side of it; set by eye so the
// washed panes read as lit chalk next to the clear ones, not as grey slabs (a checkerboard).
const LIME_GLOW = { value: 1.6 };

// Builds the material set from the painted textures.
export function createMaterials(tex) {
  const M = {};
  const std = (name, t, o = {}) => {
    const m = new THREE.MeshStandardMaterial({
      map: t ? t.map : null, normalMap: t ? t.normalMap : null,
      roughnessMap: t ? t.ormMap : null, metalnessMap: t && o.metalMap ? t.ormMap : null,
      roughness: o.roughness ?? 1, metalness: o.metalness ?? (o.metalMap ? 1 : 0),
      color: o.color ?? 0xffffff, envMapIntensity: o.env ?? 1, vertexColors: !!o.vertexColors,
    });
    if (o.normalScale) m.normalScale.setScalar(o.normalScale);
    m.name = name;
    m.userData.texScale = t ? t.scale : 1;
    M[name] = patchStandard(m);
    if (o.macro) withMacro(m, o.macro, { wet: !!o.wet });
    return m;
  };
  // The color values tint the painted textures. Real old buildings are warmer and darker than
  // white: ochre plaster, honey marble, deep green stone. Dark-ish surfaces also keep bounced
  // light from washing every shadow out.
  std('tileCream', tex.tileCream, { color: 0xe4d8c0, macro: 0.6 });
  std('tileTeal', tex.tileTeal, { macro: 0.5 });
  std('mosaic', tex.mosaic, { metalMap: true });
  std('floorStone', tex.floorStone, { color: 0xe2d6c0, roughness: 0.85, macro: 0.8 });
  std('marble', tex.marble, { color: 0xe2cfae, macro: 0.5 });
  std('plaster', tex.plaster, { color: 0xe6c29a, macro: 0.6 });
  std('brass', tex.brass, { metalMap: true });
  std('iron', tex.iron, { metalMap: true });
  std('wood', tex.wood);
  std('concrete', tex.concrete, { macro: 0.8 });
  std('copper', tex.copper, { metalMap: true });
  // The architecture's own materials (painted in textures/ornate.js).
  std('stone', tex.stone, { color: 0xf2e4cc, macro: 0.7 });          // mouldings, cornices, pilasters, beams
  std('gilt', tex.gilt, { metalMap: true });                         // gold leaf on capitals and bosses
  std('eosin', tex.eosin, { metalMap: true, macro: 0.3 });           // glazed relief tiles
  std('terrazzo', tex.terrazzo, { vertexColors: true, macro: 1, wet: true });   // floors: each field tinted (see builder `tint`)
  std('waveBand', tex.waveBand, { metalMap: true, macro: 0.35, wet: true });     // the mosaic band round the pool
  std('tileGreen', tex.tileGreen, { macro: 0.35 });                              // glazed field tiles: dados
  std('tileOchre', tex.tileOchre, { macro: 0.35 });                              //   and frames of tile pictures
  std('coffer', tex.coffer, { metalMap: true, macro: 0.6 });         // painted coffer panels
  std('inlay', tex.inlay, { metalMap: true, macro: 0.3 });           // one-off mosaics and tile pictures
  for (const k of ['coffer', 'inlay', 'waveBand']) M[k].userData.texScale = 1;   // their uv are pictures (a band: one wave per unit), not metres
  // Plain materials without textures.
  std('porcelain', null, { color: 0xf2efe6, roughness: 0.18 });
  std('rubberRed', null, { color: 0xb5362a, roughness: 0.55 });
  std('rubberBlue', null, { color: 0x2a6ab5, roughness: 0.5 });
  std('rubberYellow', null, { color: 0xe0b020, roughness: 0.5 });
  std('black', null, { color: 0x2a2622, roughness: 0.6 });   // black paint or bakelite: dark, yet no real surface is pure black
  std('leaf', null, { color: 0x2f5a2a, roughness: 0.7 });
  std('leafDry', null, { color: 0x6a5a2c, roughness: 0.8 });
  M.leaf.side = M.leafDry.side = THREE.DoubleSide;   // palm fronds are thin cards seen from both sides
  // Baked light (see world/kit/lightmapUV.js): thin leaves seen from both sides cannot keep one
  // side's light in a lightmap; they are lit like moving things (probe grid and live lights).
  // The foundations are hidden under the floor: a few pixels are enough for them.
  M.leaf.userData.lightmap = M.leafDry.userData.lightmap = false;
  M.concrete.userData.lmScale = 0.15;
  std('soil', null, { color: 0x2a2018, roughness: 0.95 });
  std('fabric', null, { color: 0xc8b89a, roughness: 0.9 });

  // Clear window glass: mostly see-through, a little reflective.
  // Old window glass: see-through, but filmed with grime, streaks and moss (the map's alpha).
  // The Deep (src/world/zones/deep.*.js): rock and silt, drowned plush, painted canvas (tinted per
  // piece: each flat its own faded scene), the frozen people (coloured per part), and bulbs that
  // still glow with no real light of their own (the lamps' pool of lights does the lighting).
  std('silt', tex.concrete, { color: 0x4d4a3e, roughness: 1, macro: 0.9 });
  std('velvet', null, { color: 0x5c1218, roughness: 0.95 });
  std('canvas', tex.plaster, { color: 0xffffff, roughness: 0.95, vertexColors: true, macro: 0.5 });
  std('figure', null, { color: 0x9a9a9a, roughness: 0.85, vertexColors: true });   // (a little under white; the lamp's near field is squeezed in withFigure)
  withFigure(M.figure);   // (they drift, turn and wear their own colours: see withFigure)
  // A thin film only: under the Deep's full silt every one of them came out the same sandy cream,
  // a hall of plaster mannequins; with their own dark clothes and pale faces showing through they
  // read as people, which is what makes them frightening.
  M.figure.userData.wear = 0.3;
  M.bulb = patchStandard(new THREE.MeshStandardMaterial({ color: 0xfff1d0, roughness: 0.3, emissive: 0xffb45e, emissiveIntensity: 2.5 }));
  M.bulb.name = 'bulb'; M.bulb.userData.lightmap = false;

  M.glass = patchStandard(new THREE.MeshStandardMaterial({
    color: 0xffffff, map: tex.grime ? tex.grime.map : null, roughness: 0.12, metalness: 0, transparent: true, opacity: tex.grime ? 1 : 0.2,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.0,
  }));
  M.glass.name = 'glass'; M.glass.userData.texScale = tex.grime ? tex.grime.scale : 1;
  // Both faces in one draw: three.js otherwise draws a see-through two-sided material twice (its
  // back faces, then its front), and nearly all glass here is flat panes, where the order of two
  // faces a centimetre apart cannot be seen. In the square that was 14 draws a frame for nothing.
  M.glass.forceSinglePass = true;
  M.glass.userData.lightmap = false;   // see-through: lit by what it reflects, not by baked light
  // How the ray-traced view (engine/raytrace.js) should take it: the grime is a thin film that
  // light still passes through, tinted by it, not a coat of paint. (The drawn glass casts no
  // shadow at all; traced as plain see-through-where-clean, the roof would hold back half the day.)
  M.glass.userData.rt = { transmission: 0.6, thickness: 0 };
  M.glass.userData.wear = 0.35;   // (a pane shows dust, but its own grime map already carries most of it)
  // Glass panes someone limewashed long ago to keep the summer sun off the bathers. The sun's
  // shadow treats them as solid, so its light comes through the roof in patches and beams. But
  // limewash is not paint: it lets a share of the daylight through, scattered, so from inside a
  // washed pane glows milky against the sky, brightest where the wash is thin, a dull grey where
  // it is thick or sooty, and through a flake the sky shines straight in (how much passes is
  // painted into the texture, see `limewash` in textures/ornate.js). A pane with the low sun
  // standing behind it glows warmer and brighter. The zone tints each pane a little: freshly
  // patched, weathered thin, or dirty. uGlow is the sky's brightness, the same value the stained
  // windows glow with (set every frame, see main.js render()).
  // (dimmed: what you see of a washed pane from inside is mostly the daylight through it; the
  // light of the hall it reflects back is little, the room being darker than the sky)
  std('paintedGlass', tex.limewash || null, { color: 0x948f84, roughness: 1, vertexColors: true, normalScale: 0.6 });
  M.paintedGlass.side = THREE.DoubleSide;   // seen from inside, cast shadows from outside
  M.paintedGlass.userData.lightmap = false;   // its look is the daylight through it (it glows), not light falling on it
  {
    const base = M.paintedGlass.onBeforeCompile, lit = !!tex.limewash;
    M.paintedGlass.onBeforeCompile = (shader, renderer) => {
      base(shader, renderer);
      shader.uniforms.uGlow = GLOW; shader.uniforms.uLimeGlow = LIME_GLOW;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uGlow; uniform float uLimeGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float hsPass = ${lit ? 'texture2D( roughnessMap, vRoughnessMapUv ).r' : '0.35'};
          // (normal faces the viewer: from inside, minus normal points out at the sky)
          float hsSun = max( dot( -inverseTransformDirection( normal, viewMatrix ), uSunDirW ), 0.0 );
          // the light that comes through is the sky's and the low sun's, scattered and mixed in
          // the chalk: as bright as the sky, but a warm white rather than the sky's blue
          vec3 hsSky = vec3( dot( uGlow, vec3( 0.3, 0.59, 0.11 ) ) ) * vec3( 1.0, 0.95, 0.86 );
          totalEmissiveRadiance += hsSky * uLimeGlow * hsPass * ( 0.75 + 1.5 * hsSun ) * vColor.rgb;
        }`);
    };
    M.paintedGlass.customProgramCacheKey = () => KEY + '-lime';
  }

  // Lamp globes: one shared material for "off", one for "on" (glowing).
  M.lampOff = patchStandard(new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.25, transparent: true, opacity: 0.92 }));
  M.lampOn = new THREE.MeshStandardMaterial({ color: 0xfff1d0, roughness: 0.3, emissive: 0xffc36a, emissiveIntensity: 9 });
  M.lampOff.name = 'lampOff'; M.lampOn.name = 'lampOn';
  M.lampOff.userData.wear = 0.4;

  // Decals: thin see-through patches laid on surfaces (puddles, worn paths, moss, stains). They
  // draw after the surface below and never write depth, so they cannot hide or flicker against it.
  if (tex.decal) {
    M.decal = patchStandard(new THREE.MeshStandardMaterial({
      map: tex.decal.map, normalMap: tex.decal.normalMap, roughnessMap: tex.decal.ormMap, roughness: 1, metalness: 0,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }));
    M.decal.name = 'decal'; M.decal.userData.texScale = 1;
  }
  // Ivy: leaf pictures on cards; the see-through part is cut away (no sorting needed).
  if (tex.ivy) {
    M.ivy = patchStandard(new THREE.MeshStandardMaterial({
      map: tex.ivy.map, normalMap: tex.ivy.normalMap, roughnessMap: tex.ivy.ormMap, roughness: 1, metalness: 0,
      alphaTest: 0.5, side: THREE.DoubleSide,
    }));
    M.ivy.name = 'ivy'; M.ivy.userData.texScale = 1; M.ivy.userData.lightmap = false;   // (leaf cards, like the palms)
  }
  GU.tHsNoise.value = tex.noise || null;
  if (tex.stained) { GU.tStain.value = tex.stained.map; tex.stained.regions.forEach((r, i) => GU.uStainRegion.v[i].copy(r)); }

  // Stained glass, seen from inside: the picture, lit from behind by the sky (uGlow, set every
  // frame from the sky's brightness) and, when the sun stands on the outside of the window, by
  // the sun itself (uSun, uOut: set per window by the builder). Lead lines are dark in the
  // picture itself; outside the arch (alpha 0) we show the dark lead of the frame.
  M.stained = new THREE.ShaderMaterial({
    uniforms: {
      uGlow: GLOW, uStyle: { value: 1 },
      uSun: { value: new THREE.Color(0, 0, 0) }, uOut: { value: new THREE.Vector3(0, 0, 1) }, uSunDirW: GU.uSunDirW,
      tStain: GU.tStain, uStainRegion: GU.uStainRegion, uStainP: GU.uStainP, uStainU: GU.uStainU, uStainV: GU.uStainV, uStainS: GU.uStainS,
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vUv2; void main() { vUv2 = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv2; uniform vec3 uGlow, uSun, uOut, uSunDirW; uniform float uStyle; ${STAIN_GLSL}
      void main() {
        vec4 c = texture2D(tStain, hsStainUV(vUv2 * 2.0 - 1.0, uStyle));
        // textured "cathedral" glass scatters the light that comes through it, so the window
        // glows with the sun in it, brightest when the sun is straight behind it
        float sun = max(dot(uSunDirW, uOut), 0.0);
        vec3 light = uGlow + uSun * (0.08 + 0.5 * sun * sun);
        vec3 col = mix(vec3(0.012, 0.01, 0.008), c.rgb * light, smoothstep(0.3, 0.7, c.a));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  M.stained.name = 'stained';
  return M;
}
