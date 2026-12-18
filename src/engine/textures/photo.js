// Photographed surfaces and HDR skies (CC0, from Poly Haven and ambientCG; every file is listed in
// assets/SOURCES.md and fetched by tools/cc0/fetch.py while building, never at run time).
//
// Why photographs: the painted textures in library.js are good up close in a few places, but a
// photo of real plaster, velvet or marble carries the thousand small accidents (stains, wear,
// grain) that make the eye believe it. These load from our own files like any other.
import * as THREE from 'three';
import { patchStandard, withMacro } from '../materials.js';

// Resolved from this file, so a test page in another folder finds them too.
const SURF = new URL('../../../assets/surfaces/', import.meta.url).href;
const SKY = new URL('../../../assets/skies/', import.meta.url).href;
let indexPromise = null, skyIndexPromise = null;

const json = (url) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
});
export const surfaceIndex = () => (indexPromise ??= json(SURF + 'index.json'));
export const skyIndex = () => (skyIndexPromise ??= json(SKY + 'index.json'));

// One surface: { map, normalMap, ormMap, scale } — the same shape as a painted texture set, so the
// builder's world-space UVs (metres / scale) put it on walls at its real size. ormMap holds ambient
// occlusion (red), roughness (green) and metalness (blue), the channels three.js reads.
// The size the photographed surfaces load at (quality.js `photo`, set once at start by main.js):
// the most pixels a side of the bumps and roughness may have; the colour gets twice that, at most
// the files' 1024 (the eye misses the bumps' detail first). Smaller sizes are scaled down while
// decoding: less video memory on an ordinary laptop, and the browser downsamples cleanly.
let PHOTO_SIZE = 0;
export function setPhotoSize(n) { PHOTO_SIZE = n || 0; }

// One surface's three pictures, made once and shared by every zone that uses the surface (the
// cobbles of the square, the forecourt and the baths' yard are one set in video memory, not three):
// { map, normalMap, ormMap, ready }. The textures exist at once, empty; `ready` resolves when the
// pictures are in, to false if one could not be found (the material then stays plain).
const sets = new Map();
export function surfaceTextures(name, anisotropy = 4) {
  if (sets.has(name)) return sets.get(name);
  const px = PHOTO_SIZE && PHOTO_SIZE < 1024 && typeof createImageBitmap === 'function' ? PHOTO_SIZE : 0;
  const one = (file, srgb, size) => {
    const url = `${SURF}${name}/${file}.webp`;
    let t, ready;
    if (size && size < 1024) {
      t = new THREE.Texture();
      ready = fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
        // flipped while decoding, the way TextureLoader's images are flipped on upload: both ways
        // the picture lands on the surfaces the same way round
        .then((b) => createImageBitmap(b, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high', imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
        .then((bmp) => { t.image = bmp; t.flipY = false; t.needsUpdate = true; return true; });
    } else {
      let done;
      ready = new Promise((r) => { done = r; });
      t = new THREE.TextureLoader().load(url, () => done(true), undefined, () => done(false));
    }
    ready = ready.catch(() => false).then((ok) => { if (!ok) console.warn('Hollow Spring: missing surface ' + name + '/' + file); return ok; });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = anisotropy;
    return { t, ready };
  };
  const a = one('albedo', true, px && Math.min(1024, px * 2)), n = one('normal', false, px), o = one('arm', false, px);
  const e = { map: a.t, normalMap: n.t, ormMap: o.t, ready: Promise.all([a.ready, n.ready, o.ready]).then((r) => r.every(Boolean)) };
  sets.set(name, e);
  return e;
}

// One surface: { map, normalMap, ormMap, scale }, once its pictures are in (an error if one is
// missing).
export async function loadSurface(name, { anisotropy = 4 } = {}) {
  const idx = await surfaceIndex();
  const e = idx[name];
  if (!e) throw new Error('no photo surface called ' + name);
  const t = surfaceTextures(name, anisotropy);
  if (!(await t.ready)) throw new Error('could not load surface ' + name);
  return { map: t.map, normalMap: t.normalMap, ormMap: t.ormMap, scale: e.size[0] || 1, decal: !!e.decal };
}

export async function loadSurfaces(names, opts) {
  const sets = await Promise.all(names.map((n) => loadSurface(n, opts)));
  return Object.fromEntries(names.map((n, i) => [n, sets[i]]));
}

// A standard material on a photo surface, through patchStandard like every other.
// o: color (tint), roughness/metalness (multipliers of the map), metal (use the blue channel),
// normalScale, ao (strength of the small-scale occlusion), macro (slow large-scale variation so a
// 30 m wall does not show its 1.5 m tile), wet, env.
export function photoMaterial(name, t, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap,
    roughnessMap: t.ormMap, metalnessMap: o.metal ? t.ormMap : null,
    aoMap: o.ao === 0 ? null : t.ormMap, aoMapIntensity: o.ao ?? 0.8,
    roughness: o.roughness ?? 1, metalness: o.metal ? (o.metalness ?? 1) : 0,
    color: o.color ?? 0xffffff, envMapIntensity: o.env ?? 1, vertexColors: !!o.vertexColors,
    transparent: !!t.decal, depthWrite: !t.decal,
  });
  // The photo's own occlusion is tiled with the colour (uv channel 0), not with the lightmap.
  if (m.aoMap) m.aoMap.channel = 0;
  if (o.normalScale) m.normalScale.setScalar(o.normalScale);
  m.name = name;
  m.userData.texScale = t.scale;
  patchStandard(m);
  if (o.macro) withMacro(m, o.macro, { wet: !!o.wet });
  return m;
}

// ---------------------------------------------------------------- HDR skies
//
// A sky photographed in HDR (high dynamic range): its pixels keep the real brightness of the
// sky, from the dim blue overhead to the glow around the sun, instead of clipping at white. Lit
// with it, water and glass reflect a real sky, and the light the ambient (image based) lighting
// gives each surface comes from that sky's actual colours.
//
// The files are RGBM WebP (see tools/cc0/fetch.py, encode_rgbm): colour = rgb * alpha * range.
// Decoding happens on the GPU, into a half-float picture, because a 2D canvas would multiply the
// colour by alpha first and throw away the precision of the dark pixels.
const DECODE_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DECODE_FS = `
uniform sampler2D tRGBM; uniform float uRange; uniform float uExposure; varying vec2 vUv;
void main(){ vec4 c = texture2D(tRGBM, vUv); gl_FragColor = vec4(c.rgb * c.a * uRange * uExposure, 1.0); }`;

// Returns { equirect: Texture (half float, for a background or a sky dome), env: Texture (PMREM,
// for scene.environment / envMap), info } and frees the temporary pictures.
export async function loadSky(renderer, name, { exposure = 1, pmrem = true } = {}) {
  const idx = await skyIndex();
  const info = idx[name];
  if (!info) throw new Error('no sky called ' + name);
  const src = await new Promise((resolve, reject) => new THREE.TextureLoader().load(SKY + name + '.webp',
    resolve, undefined, () => reject(new Error('could not load sky ' + name))));
  src.colorSpace = THREE.NoColorSpace;
  src.premultiplyAlpha = false;   // keep rgb as stored: alpha here is a multiplier, not coverage
  src.generateMipmaps = false;
  src.minFilter = src.magFilter = THREE.NearestFilter;   // filtering RGBM before decoding smears colour at edges
  const [w, h] = info.size;
  // wrapS repeat: the sky dome turns the picture (skydome.js, turnFor), so its lookups run past the
  // left or right edge and must come back in on the other side, as all the way round the sky does
  // (clamped, a wedge of the sky showed the edge column smeared out, and the bake could not match it)
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
  const mat = new THREE.ShaderMaterial({ vertexShader: DECODE_VS, fragmentShader: DECODE_FS,
    uniforms: { tRGBM: { value: src }, uRange: { value: info.range }, uExposure: { value: exposure } }, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const cam = new THREE.Camera();
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(quad, cam);
  renderer.setRenderTarget(prev);
  quad.geometry.dispose(); mat.dispose(); src.dispose();
  const equirect = rt.texture;
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.LinearSRGBColorSpace;
  let env = null;
  if (pmrem) {
    const gen = new THREE.PMREMGenerator(renderer);
    env = gen.fromEquirectangular(equirect).texture;
    gen.dispose();
  }
  return { equirect, env, info, target: rt };
}
