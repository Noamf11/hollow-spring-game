// surface.js: how a water surface looks. One shader does everything, in this order:
//
//   1. Which way does the surface face here? Three layers of small drifting waves (a painted
//      tile, see textures.js) plus the rings of the ripple simulation (ripples.js), whose height
//      also brightens the light seen through a crest and dims it through a trough.
//   2. How much is mirror and how much is window? Water reflects little when you look straight
//      down (2 %) and almost everything at a grazing angle (the Fresnel effect, n = 1.33). That
//      is why a pool is see-through at your feet and a mirror at the far end.
//   3. The mirror part: the room's reflection photo (box projected, so windows sit in the right
//      place) or, on better presets, a real mirror image of the room (mirror.js).
//   4. The window part: the picture of what lies behind the surface (post.js copies it before
//      water is drawn), nudged sideways by the waves (refraction), and dimmed and tinted by the
//      amount of water the light passed through (Beer-Lambert: every metre lets through the
//      same fraction, so the deep end turns dark green while the shallow end stays clear).
//      Cloudy (murky) water also scatters light aside: the floor fades out sooner, greys out
//      and blurs, and the deep end becomes an opaque dark green. Where the water is only a
//      film (at walls and at the shallow edge) the window part fades out softly.
//   5. The waterline: the mirror part runs right up to every wall, and a thin bright line marks
//      where the water touches it (the meniscus), so a wall never just "melts" into the pool.
//   6. Dust film: on murky water, blotches of dust and pollen float on the surface, thicker
//      along the walls where the draft piles them up; they are matte and hide the mirror.
//   7. Sun glitter: tiny bright sparks where a wave tilts the sun straight into your eye, but
//      only where the sun really reaches the water (the sun's shadow map says so).
//   From below, the surface is a window only inside a cone above you (Snell's window); outside
//   it no light can leave the water (total internal reflection), so the surface is a perfect,
//   rippling mirror of the pool below.
//
// The room's reflection photo (tEnvCube) is taken once, at the light of that moment; uEnvScale
// (set by water.js) dims it when the room has grown darker since, e.g. at night.
import * as THREE from 'three';
import { GU, STAIN_GLSL, BOX_GLSL } from '../materials.js';
import { DEPTH_READ_GLSL } from '../post.js';

const VERT = /* glsl */ `
  uniform mat4 uMirrorMatrix;
  uniform samplerCube tEnvCube;
  uniform float uEnvScale;
  varying vec3 vWorld; varying float vViewZ; varying vec4 vMirror; varying vec3 vAmb;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vViewZ = -mv.z;
    vMirror = uMirrorMatrix * wp;
    // Light that fills the room (blurriest level of the reflection photo): what lights the water
    // itself, so murky water glows dimly in a bright room and goes dark at night.
    vAmb = (textureLod(tEnvCube, vec3(0.0, 1.0, 0.0), 7.0).rgb * 0.45 + textureLod(tEnvCube, vec3(1.0, 0.1, 0.0), 7.0).rgb * 0.275
         + textureLod(tEnvCube, vec3(-1.0, 0.1, 0.0), 7.0).rgb * 0.275) * uEnvScale;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  varying vec3 vWorld; varying float vViewZ; varying vec4 vMirror; varying vec3 vAmb;
  uniform sampler2D tCopy, tSlopes, tRipple, tMirror;
  uniform samplerCube tEnvCube;
  uniform highp sampler2DShadow tShadow;
  uniform mat4 uShadowMatrix;
  uniform vec2 uRes, uRippleTexel, uRippleCell, uFocal;
  uniform vec4 uRect;
  uniform vec3 uSunDir, uSunColor, uAbsorb, uScatter, uDeep;
  uniform float uTime, uLevel, uRippleOn, uMirrorOn, uShadowOn, uWaves, uEdge, uRefract, uMurk, uFogDensity, uEnvScale;
  uniform vec3 uEnvPos, uEnvMin, uEnvMax;
  ${STAIN_GLSL}
  ${BOX_GLSL}
  ${DEPTH_READ_GLSL}

  // Sunlight that passed through a stained window is colored: the same rule as every other
  // surface (hsStainTint in materials.js), so the patches on the water match those on the floor.
  vec3 sunTint(vec3 w) { return hsStainTint(w, uSunDir); }

  // Slope of the water (rise per metre in x and in z) at a point.
  // calm: how much of the small drifting waves survive here (the dust film smooths them; the
  // rings of the ripple grid are strong enough to pass through it).
  vec2 waveSlope(vec2 p, float calm) {
    vec2 s = (texture2D(tSlopes, p * 0.083 + uTime * vec2(0.0047, 0.0031)).rg * 2.0 - 1.0) * 0.55
           + (texture2D(tSlopes, p * 0.21 + vec2(0.37, 0.71) + uTime * vec2(-0.0071, 0.0049)).rg * 2.0 - 1.0) * 0.32
           + (texture2D(tSlopes, p * 0.53 + vec2(0.13, 0.29) + uTime * vec2(0.0029, -0.0093)).rg * 2.0 - 1.0) * 0.2;
    s *= uWaves * calm;
    if (uRippleOn > 0.5) {
      vec2 ruv = (p - uRect.xy) / (uRect.zw - uRect.xy);
      float hl = texture2D(tRipple, ruv - vec2(uRippleTexel.x, 0.0)).r, hr = texture2D(tRipple, ruv + vec2(uRippleTexel.x, 0.0)).r;
      float hd = texture2D(tRipple, ruv - vec2(0.0, uRippleTexel.y)).r, hu = texture2D(tRipple, ruv + vec2(0.0, uRippleTexel.y)).r;
      // The grid is too coarse for the steep little wavelets real rings carry, so its slopes are
      // drawn three times steeper than they are: that is what the eye expects from a ring.
      s += clamp(vec2(hr - hl, hu - hd) / (2.0 * uRippleCell) * 3.0, -0.8, 0.8);
    }
    return s;
  }
  // Height of the ripple grid's rings at a point (m; 0 off the grid). A crest is a tiny lens: it
  // gathers the light coming up through it, a trough spreads it, so rings show as bright and
  // dark bands on the floor's picture as well as by their slope.
  float rippleHeight(vec2 p) {
    if (uRippleOn < 0.5) return 0.0;
    return texture2D(tRipple, (p - uRect.xy) / (uRect.zw - uRect.xy)).r;
  }

  void main() {
    vec3 cam = cameraPosition;
    vec3 toCam = cam - vWorld;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    // Dust film on murky water: soft blotches drifting very slowly, plus a band along the walls
    // where the draft has piled it up. A skin like that also calms the tiniest waves under it.
    // (A coarse noise gives the blotches, a fine one frays their edges into streaks.)
    float fn = texture2D(tSlopes, vWorld.xz * 0.055 + uTime * vec2(0.0009, 0.0006)).b
             + (texture2D(tSlopes, vWorld.xz * 0.31 + vec2(0.5, 0.21) + uTime * vec2(-0.0012, 0.0015)).b - 0.5) * 0.45;
    float edgeD = min(min(vWorld.x - uRect.x, uRect.z - vWorld.x), min(vWorld.z - uRect.y, uRect.w - vWorld.z));
    // Kept faint: the spring still feeds the pool, so it is dusty, not scummy.
    float film = smoothstep(0.2, 0.9, uMurk) * clamp(smoothstep(0.6, 0.72, fn) * 0.6 + (1.0 - smoothstep(0.05, 0.7, edgeD)) * smoothstep(0.5, 0.64, fn) * 0.8, 0.0, 1.0);
    // Far away, the small waves are smaller than a pixel: they average into a smooth sheen.
    vec2 s = waveSlope(vWorld.xz, 1.0 - 0.6 * film) * mix(1.0, 0.3, smoothstep(5.0, 28.0, dist));
    vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
    vec2 suv = gl_FragCoord.xy / uRes;
    bool below = cam.y < uLevel;
    vec3 col;

    if (!below) {
      // ---------------------------------------------------------------- seen from above
      float dW = vViewZ;
      float dB = hsDepthCopy(suv);
      float h0 = (cam.y - uLevel) * max(dB / dW - 1.0, 0.0);   // depth of what we see, below the surface
      // refraction: the picture behind shifts with the waves, more where the water is deeper
      vec3 dn = mat3(viewMatrix) * (N - vec3(0.0, 1.0, 0.0));
      vec2 ruv = suv + dn.xy * uRefract * min(h0, 2.5) / max(dW, 0.5);
      float dR = hsDepthCopy(ruv);
      if (dR < dW || ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) { ruv = suv; dR = dB; }   // that spot is in front of the water: don't use it
      float h = (cam.y - uLevel) * max(dR / dW - 1.0, 0.0);
      // light goes down to the floor and back up to the eye, the way up bent by refraction
      float cosI = clamp(V.y, 0.05, 1.0), sinT = sqrt(1.0 - cosI * cosI) / 1.33, cosT = sqrt(1.0 - sinT * sinT);
      float path = h * (1.0 + 1.0 / cosT);
      // Murky water: besides soaking up light (uAbsorb) its particles knock light aside, so
      // less of the floor's own picture gets through, and what does arrives a little blurred.
      // The light they knock toward the eye is the water's own murky color (uScatter, lit by
      // the room): with enough water in between, that is all you see, a dark green body.
      vec3 T = exp(-(uAbsorb + uMurk * vec3(0.35, 0.3, 0.35)) * path);
      vec3 behind = texture2D(tCopy, ruv).rgb;
      float br = min(uMurk * path * 0.006, 0.014);
      if (br > 0.0008) {
        vec2 o = vec2(br, br * uRes.x / uRes.y);
        behind = behind * 0.36 + (texture2D(tCopy, ruv + o * vec2(1.0, 0.3)).rgb + texture2D(tCopy, ruv + o * vec2(-0.3, 1.0)).rgb
               + texture2D(tCopy, ruv - o * vec2(1.0, 0.3)).rgb + texture2D(tCopy, ruv - o * vec2(-0.3, 1.0)).rgb) * 0.16;
      }
      vec3 refr = behind * T + uScatter * vAmb * (1.0 - T);
      refr *= 1.0 + clamp(rippleHeight(vWorld.xz) * 70.0, -0.14, 0.14);
      // Where the water is a mere film it barely shows: fade the window part into the plain
      // picture behind. (Only the window part: the mirror part runs right up to the wall.)
      refr = mix(texture2D(tCopy, suv).rgb, refr, smoothstep(0.0, uEdge, h0));

      // reflection (a dusty skin reflects only a blur of the room)
      vec3 R = reflect(-V, N); R.y = abs(R.y);
      vec3 refl = textureLod(tEnvCube, hsBoxDir(R, vWorld), 0.6 + smoothstep(4.0, 30.0, dist) * 0.8 + film * 2.5).rgb * uEnvScale;
      if (uMirrorOn > 0.5) {
        vec2 muv = vMirror.xy / vMirror.w + s * vec2(0.045, -0.045) * min(dist * 0.25, 1.0);
        vec2 e = smoothstep(vec2(0.0), vec2(0.03), muv) * (1.0 - smoothstep(vec2(0.97), vec2(1.0), muv));
        refl = mix(refl, texture2D(tMirror, muv).rgb, e.x * e.y * (1.0 - film));
      }
      float NV = max(dot(N, V), 0.0);
      float F = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
      col = mix(refr, refl, F);

      // The waterline. Where the water touches a wall (or the floor rising out of it) it creeps
      // up a millimetre in a curved lip, and that lip faces up and toward the wall, so it shows
      // the bright room above: a fine light line along every wall. npx is roughly how many
      // pixels this spot is from that line, so the line stays about a pixel wide at any distance.
      // (Something standing in FRONT of the water, like a ladder, is much nearer than the
      // surface; its outline is not a waterline, so it gets no line.)
      float pxAngle = 2.0 / (uFocal.y * uRes.y);
      float npx = h0 * max(length(V.xz), 0.25) / (dist * pxAngle);
      // That guess assumes a wall. Where the floor rises out of the water slowly (a flooded dip
      // in the paving, a beach), h0 stays tiny across many pixels and the line would swell into a
      // bright white band: so also measure how fast h0 really grows from pixel to pixel.
      npx = max(npx, h0 / max(fwidth(h0), 1e-4));
      float lip = (1.0 - smoothstep(0.5, 1.6, npx)) * smoothstep(0.95, 0.99, dB / dW);
      vec3 lipCol = textureLod(tEnvCube, hsBoxDir(normalize(vec3(R.x, R.y + 0.9, R.z)), vWorld), 2.0).rgb * uEnvScale;
      col = mix(col, max(col, lipCol), lip * 0.5);

      // sun glitter
      if (uShadowOn > 0.5) {
        vec3 L = uSunDir; vec3 H = normalize(L + V);
        float NL = dot(N, L);
        if (NL > 0.0) {
          vec4 sc = uShadowMatrix * vec4(vWorld, 1.0); sc.xyz /= sc.w;
          float vis = 1.0;
          if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) vis = texture(tShadow, vec3(sc.xy, sc.z - 0.0015));
          if (vis > 0.0) {
            float nh = max(dot(N, H), 0.0);
            float D = pow(nh, 1600.0) * (1602.0 / 6.2832);
            float Fs = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
            col += uSunColor * sunTint(vWorld) * vis * D * Fs * NL / (4.0 * max(NV, 0.15) * max(NL, 0.15)) * (1.0 - film);
          }
        }
      }
      // The dust itself: a thin matte skin, lit by the room, that half hides what is under it.
      col = mix(col, vAmb * vec3(0.22, 0.2, 0.135), film * 0.42);
    } else {
      // ---------------------------------------------------------------- seen from below
      vec3 Nb = -N;
      float cosI = clamp(dot(Nb, V), 0.0, 1.0);
      float sinT2 = 1.7689 * (1.0 - cosI * cosI);   // 1.33 squared: past 1.0 the light cannot get out
      float F = 1.0;
      vec3 through = vec3(0.0);
      if (sinT2 < 1.0) {
        float cosT = sqrt(1.0 - sinT2);
        F = mix(0.02 + 0.98 * pow(1.0 - cosT, 5.0), 1.0, smoothstep(0.9, 1.0, sinT2));
        vec3 Tdir = refract(-V, Nb, 1.33);
        through = textureLod(tEnvCube, hsBoxDir(Tdir, vWorld), 1.0).rgb * uEnvScale;
        through = mix(through, texture2D(tCopy, suv + s * 0.03).rgb, 0.35);
      }
      // Outside the window the surface is a perfect mirror: it shows the pool below, upside
      // down and rippling. That picture is already on screen (the copy), so look it up in the
      // mirrored direction. (Strictly it should be seen from the surface, not from the eye, but
      // the reflected walls and floor are metres away, so the difference does not show.) The
      // longer way that light took through the water adds its haze; where the mirrored
      // direction leaves the screen the haze stands in for it.
      vec3 Rd = reflect(-V, Nb);
      vec3 rv = mat3(viewMatrix) * Rd;
      vec3 mir = uDeep;
      if (rv.z < -0.02) {
        vec2 muv = uFocal * rv.xy / -rv.z * 0.5 + 0.5;
        vec2 e = smoothstep(vec2(0.0), vec2(0.08), muv) * (1.0 - smoothstep(vec2(0.92), vec2(1.0), muv));
        vec2 cuv = clamp(muv, 0.0, 1.0);
        float dQ = hsDepthCopy(cuv) / -rv.z;
        vec3 img = mix(texture2D(tCopy, cuv).rgb, uDeep, 1.0 - exp(-dQ * uFogDensity));
        mir = mix(uDeep, img, e.x * e.y);
      }
      col = mix(through, mir, F);
    }
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }`;

// Uniforms that every water surface shares (one object, so setting it once sets it for all).
// envScale is the { value } object water.js updates (shared with steam and fountains).
export function sharedUniforms(slopes, envScale = { value: 1 }) {
  return {
    tCopy: { value: null }, tDepthCopy: { value: null }, uDepthPacked: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uFocal: { value: new THREE.Vector2(1, 1) },     // the camera's projection scale in x and y (to find screen spots)
    tSlopes: { value: slopes }, uTime: { value: 0 },
    tEnvCube: GU.tEnvCube, uEnvPos: GU.uEnvPos, uEnvMin: GU.uEnvMin, uEnvMax: GU.uEnvMax, uEnvScale: envScale,
    uStainP: GU.uStainP, uStainU: GU.uStainU, uStainV: GU.uStainV, uStainS: GU.uStainS, tStain: GU.tStain, uStainRegion: GU.uStainRegion,
    uSunDir: GU.uSunDirW, uSunColor: { value: new THREE.Color(0, 0, 0) },
    tShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 },
    tMirror: { value: null }, uMirrorMatrix: { value: new THREE.Matrix4() },
    tRipple: { value: null }, uRippleTexel: { value: new THREE.Vector2(1 / 256, 1 / 256) },
  };
}

export function surfaceMaterial(shared) {
  const own = {
    uLevel: { value: 0 }, uRect: { value: new THREE.Vector4() }, uRippleOn: { value: 0 }, uRippleCell: { value: new THREE.Vector2(0.05, 0.05) },
    uMirrorOn: { value: 0 }, uAbsorb: { value: new THREE.Vector3(0.4, 0.08, 0.06) }, uScatter: { value: new THREE.Vector3(0.03, 0.15, 0.17) },
    uDeep: { value: new THREE.Vector3(0.02, 0.08, 0.08) }, uWaves: { value: 0.05 }, uEdge: { value: 0.07 }, uRefract: { value: 0.16 },
    uMurk: { value: 0 }, uFogDensity: { value: 0.1 },
  };
  const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: Object.assign({}, shared, own), side: THREE.DoubleSide, toneMapped: false });
  m.name = 'water';
  return m;
}
