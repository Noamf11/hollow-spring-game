// skydome.js: the sky as a photograph in HDR (high dynamic range), instead of a formula.
//
// The formula sky (three's Sky) gets the colour of clear air right, but it has no clouds worth
// the name and no texture: a real evening sky has bright cloud edges, grey bellies, haze bands.
// Here the sky is a photograph that kept the real brightness of every point (assets/skies/,
// CC0 from Poly Haven), drawn on the same big box around the player. Reflections in the water and
// glass, and the light the room photographs into its reflection probe, then come from real clouds.
//
// Three things make a photo fit our world:
//   1. Turning. A photo's sun is wherever the photographer stood; we turn the photo so its bright
//      side lies where our sun is (`sunU`, measured once by tools/cc0/fetch.py's index).
//   2. Brightness. Each time-of-day key in env.js says which photo to use and how bright (`gain`),
//      matched by measurement to the formula sky the rest of the lighting was tuned on.
//   3. Blending. Between two keys that use different photos, both are drawn and cross-faded, so
//      the clock can move smoothly from golden hour into dusk.
// The sun disc itself is drawn by formula on top: the photos' suns were clipped when they were
// packed into 8 bits, and our sun must sit exactly where the directional light comes from.
import * as THREE from 'three';
import { loadSky } from './textures/photo.js';

const VS = /* glsl */ `
varying vec3 vWorldPosition;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPosition = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w;   // always at the far plane, behind everything
}`;

const FS = /* glsl */ `
uniform sampler2D tSkyA, tSkyB;
uniform float uMix, uRotA, uRotB, uSkyGain, uGainA, uGainB, showSunDisc, uSunSize;
uniform vec3 sunPosition, uSunColor, uGround;
varying vec3 vWorldPosition;
const float PI = 3.141592653589793;
vec3 look(sampler2D t, vec3 d, float rot) {
  float phi = atan(d.z, d.x) + rot;
  vec2 uv = vec2(phi / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5);
  return texture2D(t, uv).rgb;
}
void main() {
  vec3 d = normalize(vWorldPosition - cameraPosition);
  vec3 a = look(tSkyA, d, uRotA) * uGainA;
  vec3 col = uMix > 0.001 ? mix(a, look(tSkyB, d, uRotB) * uGainB, uMix) : a;
  // Below the horizon the photos hold a blurred mirror of the sky (they were shot over open
  // ground). Fade that into a dim haze the colour of the land, so the world seems to stand on
  // something wherever buildings do not hide the horizon.
  float below = smoothstep(0.0, -0.12, d.y);
  col = mix(col, uGround * (0.35 + 0.65 * col), below * 0.85);
  // the sun disc, with a soft rim so it does not shimmer
  float c = dot(d, normalize(sunPosition));
  float disc = smoothstep(cos(uSunSize * 1.25), cos(uSunSize * 0.8), c);
  col += uSunColor * disc * showSunDisc * (1.0 - below);
  gl_FragColor = vec4(col * uSkyGain, 1.0);
}`;

export class SkyDome {
  constructor() {
    this.skies = {};     // name -> { equirect, info, target }
    this.material = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        tSkyA: { value: null }, tSkyB: { value: null }, uMix: { value: 0 },
        uRotA: { value: 0 }, uRotB: { value: 0 }, uGainA: { value: 1 }, uGainB: { value: 1 },
        uSkyGain: { value: 1 }, showSunDisc: { value: 1 }, uSunSize: { value: 0.0093 },
        sunPosition: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(1, 0.85, 0.6).multiplyScalar(600) },
        uGround: { value: new THREE.Color(0.32, 0.27, 0.22) },
        // Unused here, but the formula sky had them and env.js / gi.js / envprobe.js still set
        // them; keeping the names means those files work with either sky.
        turbidity: { value: 0 }, rayleigh: { value: 0 }, mieCoefficient: { value: 0 }, mieDirectionalG: { value: 0 },
        time: { value: 0 }, cloudCoverage: { value: 0 }, cloudDensity: { value: 0 },
      },
    });
    this.material.name = 'skyDome';
    this.ready = false;
  }

  // Loads the named skies (decoded on the GPU into half-float pictures). Call once at start.
  async load(renderer, names) {
    for (const n of names) this.skies[n] = await loadSky(renderer, n, { pmrem: false });
    this.ready = true;
  }

  // a, b: { sky, gain } of the two keyframes around the current time; k: 0..1 between them.
  // sunDir: where our sun is. sunColor: its colour (the disc is drawn in it).
  set(a, b, k, sunDir, sunColor) {
    const u = this.material.uniforms;
    const A = this.skies[a.sky] || Object.values(this.skies)[0];
    const B = this.skies[b.sky] || A;
    u.tSkyA.value = A.equirect; u.tSkyB.value = B.equirect;
    u.uGainA.value = a.gain; u.uGainB.value = b.gain;
    // Same photo on both sides: draw it once, with the gain blended.
    if (A === B) { u.uMix.value = 0; u.uGainA.value = a.gain + (b.gain - a.gain) * k; } else u.uMix.value = k;
    u.uRotA.value = turnFor(A.info, sunDir); u.uRotB.value = turnFor(B.info, sunDir);
    u.sunPosition.value.copy(sunDir);
    u.uSunColor.value.setRGB(sunColor[0], sunColor[1], sunColor[2]).multiplyScalar(600);
  }
}

// How far to turn a photo so its sun's side faces our sun. The sky shader looks a direction up at
// u = atan(z, x) / 2pi + 0.5 (three.js's equirectangular layout), so our sun sits at uOurs; the
// photo's sun was found at column sunU. Turning by the difference lines them up.
export function turnFor(info, sunDir) {
  if (!info || info.sunU == null) return 0;
  const uOurs = Math.atan2(sunDir.z, sunDir.x) / (2 * Math.PI) + 0.5;
  return (info.sunU - uOurs) * 2 * Math.PI;
}
