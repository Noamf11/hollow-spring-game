// kursaal.hall.plan.js: the hall's own measurements, worked out from the shared layout
// (kursaal.layout.js). The layout fixes where the rooms are; this file fixes how the auditorium,
// the stage and the fly tower are shaped inside them, so every part file uses the same numbers.
import { K } from './kursaal.layout.js';

const A = K.auditorium;

export const H = {
  // the auditorium's inner rectangle [x0, z0, x1, z1]: the horseshoe is drawn inside it
  rect: [A.x0, A.z0, A.x1, A.z1],
  back: K.WALL.z0,                    // -87: the auditorium face of the wall to the foyer
  outer: A.outerX,                    // 15: side corridors and stair towers between 12 and 15
  water: A.water,                     // -0.25
  // The stalls floor slopes from -0.4 under the back wall down to -2.2 at the pit rail.
  // The doors from the foyer come in at 0, with 3 steps down inside.
  stalls: { y0: A.stallsBack, y1: A.stallsFront, z0: K.WALL.z0 - 0.6, z1: A.pit.z1, steps: 3 },
  pit: A.pit,                         // 14 x 4 m, floor at -4.2
  // The balconies. hw: half-width between the side fronts; zC: where the curve round the back
  // starts; rz: how far it reaches toward the back wall; zEnd: where the sides stop at the first
  // stage box. yf: floor of the front row; each band (row) behind it is `rise` higher, up to `top`
  // (the walkway at the back, level with the doors). soffit: the underside below the front row.
  dress: { hw: 9.0, zC: -100, rz: 7.5, zEnd: -106.6, yf: 4.3, rise: 0.3, band: 0.9, top: A.dressCircle, soffit: 0.6, n: 40 },
  upper: { hw: 9.4, zC: -100, rz: 6.8, zEnd: -106.6, yf: 8.8, rise: 0.36, band: 0.9, top: A.upperCircle, soffit: 0.6, n: 40 },
  // Stage boxes: three a side on each level, between the circles and the proscenium.
  boxes: { z: [-106.6, -108.6, -110.6, -112.6], x: 9.0 },
  ceiling: A.ceiling,                 // 17
  cove: 15.2,                         // where the walls stop and the coved cornice begins
  laylight: A.laylight,               // oval, centre (0, -99), half-axes 5 and 3.5
  // The proscenium: the wall between hall and stage, its face on z = -113.
  prosc: { z: K.proscenium.z, t: 1.0, w: K.proscenium.w, h: K.proscenium.h, spring: 9.4 },
  stage: K.stage, fly: K.flyTower, sm: K.stageManager,
};

// Stalls floor height at z (the rake), and the same as a line on the ground for the water.
export const stallsY = (z) => {
  const s = H.stalls, t = Math.min(1, Math.max(0, (s.z0 - z) / (s.z0 - s.z1)));
  return s.y0 + (s.y1 - s.y0) * t;
};

// Floor of the row band k of a balcony (0 = the front row), capped at its walkway level.
export const bandY = (c, k) => Math.min(c.top, c.yf + c.rise * k);
// How many bands until the walkway is reached.
export const bandsToTop = (c) => Math.ceil((c.top - c.yf) / c.rise - 1e-6);
