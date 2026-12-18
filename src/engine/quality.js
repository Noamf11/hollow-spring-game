// Quality presets. Each one trades picture quality for speed.
//   scale    fraction of the screen resolution that is actually rendered
//   shadow   size of the sun's shadow map in pixels
//   ao       samples for the corner-darkening effect (0 = off)
//   vol      steps for the light shafts (0 = off); volTint colors them through stained glass.
//            Thin shafts (a gap between boards, a lost pane) are missed between steps that are
//            too far apart and come out as blots and dashes; about 30 is the least that reads
//            as a smooth beam across a big hall
//   bloom    number of blur levels for glow
//   fxaa, taa  edge smoothing within the picture (FXAA), or over time (TAA, wins where both)
//   reflect  resolution factor of the pool's mirror reflection (0 = use the room image instead)
//   tex      size of the painted textures
//   photo    size of the photographed surfaces' bumps and roughness (their colour gets twice
//            that, at most the files' 1024); 1024 = as the files are
//   lamps    how many lamps can shine real light at the same time
//   gi       probes per axis factor for bounced light (0 = off)
//   giPerFrame, giMs  live bounce light being redone (after a lamp switch): at most this many probes
//            per frame, and only as many as fit in giMs milliseconds of the frame
//   hdrSky   the sky is an HDR photograph (skydome.js) instead of a formula
//   lm       size of the baked-light pages (1 = as baked; 0.75 a little over half the memory, since
//            seven zones are baked: 45 pages of 16 MB; 0.5 = half: a quarter of the memory)
//   detail   small repeated pieces (balusters, seats) in full (1) or with fewer facets (0)
export const PRESETS = {
  // for the weakest machines: fewer pixels, small shadows and textures, few live lamps
  lowest: { scale: 0.45, maxDpr: 1,   shadow: 512,  shadowHalf: 30, ao: 0,  vol: 0,  volTint: false, bloom: 3, fxaa: true,  reflect: 0,    tex: 256,  aniso: 1,  lamps: 3,  dust: 300,  gi: 0.5, giPerFrame: 2, giMs: 1, hdrSky: false, lm: 0.5, photo: 256, detail: 0 },
  low:    { scale: 0.6,  maxDpr: 1,   shadow: 1024, shadowHalf: 34, ao: 0,  vol: 0,  volTint: false, bloom: 4, fxaa: false, reflect: 0,    tex: 256,  aniso: 2,  lamps: 4,  dust: 1000, gi: 0.6, giPerFrame: 3, giMs: 1.5, hdrSky: false, lm: 0.5, photo: 256, detail: 0 },
  medium: { scale: 0.85, maxDpr: 1,   shadow: 2048, shadowHalf: 34, ao: 6,  vol: 10, volTint: false, bloom: 5, fxaa: true,  reflect: 0,    tex: 512,  aniso: 4,  lamps: 8,  dust: 2500, gi: 1.0, giPerFrame: 4, giMs: 2, hdrSky: true, lm: 0.75, photo: 512, detail: 0 },
  high:   { scale: 1.0,  maxDpr: 1.25, shadow: 4096, shadowHalf: 46, ao: 10, vol: 16, volTint: true,  bloom: 5, fxaa: true,  taa: true, reflect: 0.5,  tex: 512,  aniso: 8,  lamps: 10, dust: 4000, gi: 1.0, giPerFrame: 6, giMs: 3, hdrSky: true, lm: 1, photo: 1024, detail: 1 },
  ultra:  { scale: 1.0,  maxDpr: 2,   shadow: 4096, shadowHalf: 46, ao: 14, vol: 24, volTint: true,  bloom: 6, fxaa: true,  taa: true, reflect: 0.75, tex: 1024, aniso: 16, lamps: 12, dust: 6000, gi: 1.25, giPerFrame: 8, giMs: 4, hdrSky: true, lm: 1, photo: 1024, detail: 1 },
};
export const ORDER = ['lowest', 'low', 'medium', 'high', 'ultra'];

export function makeQuality(name, overrides = {}) {
  const base = PRESETS[name] || PRESETS.medium;
  return Object.assign({ name: PRESETS[name] ? name : 'medium' }, base, overrides);
}

// Which preset to start with on this computer, from the name of its graphics chip (what the
// browser reports, e.g. "ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)").
// Why: 'high' draws at most 1.25 pixels per screen point, so on a Retina screen the picture is
// stretched and looks soft; a strong chip can draw every pixel ('ultra'). A weak one gets a preset
// that keeps the game smooth. The player's own choice in Settings always wins over this guess,
// and the automatic resolution (dynres.js) still steps down if frames run long.
export function pickQuality(gpu) {
  const g = String(gpu || '');
  if (!g) return 'high';                                             // the browser would not say
  if (/swiftshader|llvmpipe|software|basic render/i.test(g)) return 'low';   // no graphics chip at all
  const m = /Apple M(\d+)( Pro| Max| Ultra)?/i.exec(g);
  if (m) return m[2] || Number(m[1]) >= 3 ? 'ultra' : 'high';        // M1/M2 without Pro: high
  if (/RTX|Radeon RX|Arc\(TM\) A[57]|Arc A[57]/i.test(g)) return 'ultra';   // a graphics card for games
  if (/GTX|Quadro|Radeon Pro/i.test(g)) return 'high';
  if (/Intel|UHD|Iris|HD Graphics|Mali|Adreno|PowerVR/i.test(g)) return 'medium';   // built into the processor, or a phone
  return 'high';
}
