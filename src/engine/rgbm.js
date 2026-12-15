// rgbm.js: how baked light fits into ordinary 8-bit pictures (the same rule as tools/bake/encode.py).
//
// Light can be far brighter than white: the wall next to a lamp, a floor in a sun patch. A WebP
// picture holds only 0..255 per channel. RGBM stores a colour scaled to fit, plus a multiplier M
// that says how much to scale it back up. Before that, the square root is taken, so dark corners
// keep as many steps as bright walls (the eye notices a step from 0.01 to 0.02 as much as one
// from 1 to 2). `range` is the brightest value a layer keeps; it is written in lightmap.json.
//
//   encode: v = sqrt(c / range), M = the biggest of v's three parts (rounded up to 1/255),
//           rgb = v / M
//   decode: v = rgb * M,  c = v * v * range
//
// Pure functions, no three.js: Node tests them (tests/unit/bakedlight.test.js).
export const RGBM_ENCODING = 'rgbm-sqrt-split';

// c: [r, g, b] linear light (>= 0). Returns { rgb: [0..255 x3], m: 0..255 }.
export function rgbmEncode(c, range) {
  const v = c.map((x) => Math.sqrt(Math.min(1, Math.max(0, x / range))));
  const m = Math.ceil(Math.min(1, Math.max(1 / 255, Math.max(v[0], v[1], v[2]))) * 255) / 255;
  return { rgb: v.map((x) => Math.min(255, Math.max(0, Math.round((x / m) * 255)))), m: Math.round(m * 255) };
}

export function rgbmDecode(rgb, m, range) {
  return rgb.map((x) => { const v = (x / 255) * (m / 255); return v * v * range; });
}

// The same decode on the graphics card: t = one texel (rgb = colour, a = M, all 0..1).
// The layer's range is folded into the layer's weight (see lightmaps.js), so it is not here.
export const RGBM_GLSL = /* glsl */ `
vec3 hsRgbmDecode( vec4 t ) { vec3 v = t.rgb * t.a; return v * v; }`;
