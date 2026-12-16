// kursaal.hall.js: the Kursaal from the foyer wall northward: the flooded horseshoe auditorium,
// the stage, the fly tower and the corridors and stairs round them (docs/kursaal.md, sections 3
// to 6). The front of house (portico, vestibule, foyer) is built by kursaal.front.js; the two
// meet at the wall z -87..-86, which is built here, with its doors (kursaal.layout.js K.WALL).
//
// The parts live in their own files, each building one area:
//   kursaal.hall.house.js  walls, stalls floor, orchestra pit, circles, boxes, ceiling, arch
//   kursaal.hall.seats.js  the seats (instanced), stalls and circles
//   kursaal.hall.stage.js  stage, wings, stage manager's box, organ, fire curtain
//   kursaal.hall.fly.js    fly tower: galleries, catwalk, stairs, grid, ropes, counterweights
//   kursaal.hall.back.js   side corridors, the back stair, the projection booth
// and the shared numbers in kursaal.hall.plan.js.
//
// Each area is built as its own "region" (see ZoneBuilder.region): its meshes are separate, so
// the parts of this big zone that are out of view are not drawn.
import { K, doorRect } from './kursaal.layout.js';
import { H } from './kursaal.hall.plan.js';
import { wallFace, PROFILES } from '../kit/ornament.js';
import { buildHouse } from './kursaal.hall.house.js';
import { buildSeats } from './kursaal.hall.seats.js';
import { buildStage } from './kursaal.hall.stage.js';
import { buildFly } from './kursaal.hall.fly.js';
import { buildBack } from './kursaal.hall.back.js';

export function buildHall(b) {
  // Until the front of house exists, lay a plain floor from the street to the wall, so a new game
  // (which starts on the portico) can walk in. The front builder's floors replace it.
  if (b.col.length === 0 && b.buckets.size === 0) scaffold(b);
  b.parts = b.parts || {};

  b.region = 'wall';         // seen from the foyer as well as from the hall
  foyerWall(b);
  b.region = 'house';
  buildHouse(b);
  b.region = 'seats';
  buildSeats(b);
  b.region = 'stage';
  buildStage(b);
  b.region = 'fly';
  buildFly(b);
  b.region = 'corridors';     // (its outer walls and the booth are parts of their own: buildBack)
  buildBack(b);
  b.region = null;

  // The flooded stalls: one sheet of water from the back wall to the stage, over the raked floor
  // and the orchestra pit (2 m deeper). Murky, with leaves: the roof has let the weather in.
  b.water({ id: 'stalls', x0: H.rect[0], z0: H.rect[1], x1: H.rect[2], z1: H.rect[3] - 0.02,
    floorY: H.stalls.y1, level: H.water, fullLevel: H.water, emptyLevel: H.pit.floor - 0.1, caustics: 0.28,
    slope: { axis: 'z', y0: H.stalls.y1, y1: H.stalls.y0, from: H.pit.z1, to: H.stalls.z0 },
    pits: [{ x0: H.pit.x0, z0: H.pit.z0, x1: H.pit.x1, z1: H.pit.z1, floorY: H.pit.floor }],
    murk: 0.5, leaves: 46 });

  // Bounced light: one probe grid over the auditorium and the stage house (and the foyer the front
  // builds). About 2.5 m between probes across, 3 m up, 3 m along.
  b.gi = { min: [-15, -4.5, -128.5], max: [15, 24, -60], res: [12, 9, 24] };
  // The reflection photo is taken in the middle of the auditorium, above the water.
  b.env = { pos: [0, 4, -100], min: [H.rect[0], H.pit.floor, H.rect[1]], max: [H.rect[2], H.ceiling, H.rect[3]] };
  b.spawns.start = { pos: K.start.pos.slice(), yaw: K.start.yaw };

  // Camera bookmarks (docs/kursaal.md). Eye level of a swimmer is just above the water.
  Object.assign(b.marks, {
    // in the middle aisle, clear of the backs of the rows (which stand just out of the water and,
    // a hand's width from the eye, would fill the view's foot with a black bar)
    stalls: { pos: [0.0, H.water + 0.12, -97.0], look: [0.5, 3.2, -118] },
    fromStage: { pos: [-2.5, 0.6 + 1.62, -113.5], look: [1.5, 4.5, -90] },
    dressCircle: { pos: [-6.2, 5.5 + 1.62, -89.0], look: [1.0, 3.2, -114] },
    laylight: { pos: [0.4, H.water + 0.3, -100.5], look: [0, 17, -99.2] },
    pit: { pos: [1.2, -2.7, -109.6], look: [-5.6, -2.4, -112.4] },
    // on the grid, looking down along the slats (the gaps line up) onto the stage and the water
    flyGrid: { pos: [-3.9, 22 + 1.62, -118.6], look: [-3.0, 0.6, -110.5] },
    organ: { pos: [3.5, 0.6 + 1.62, -116.0], look: [-1.0, 5.5, -127.5] },
    smBox: { pos: [-13.05, 0.6 + 1.62, -115.55], look: [-10.6, 1.3, -114.0] },
    // more views, for checking the rest of the hall
    stallsBack: { pos: [-8.0, -0.27 + 1.62, -87.45], look: [-1.0, 1.0, -112] },
    upperCircle: { pos: [7.5, 10 + 1.62, -88.6], look: [-2.0, 5.0, -113] },
    // from the stage between two masking legs into the west wing: the ladder, the flats
    wings: { pos: [-4.0, 0.6 + 1.62, -119.7], look: [-13.5, 3.8, -123.0] },
    booth: { pos: [1.6, 12.6 + 1.62, -87.6], look: [-1.0, 13.5, -89.4] },
  });
}

// ---------------------------------------------------------------- the wall to the foyer
// z -87..-86, x -15..15, from below the stalls floor up to 17.5. Two doors into the stalls (3 steps
// down inside: the stalls are lower than the foyer) and above them two doors onto the dress circle.
function foyerWall(b) {
  const W = K.WALL, zc = (W.z0 + W.z1) / 2, t = W.z1 - W.z0;
  const doors = [...W.stallsDoors, ...W.circleDoors].map((d) => ({ c: d.x, w: d.w, h: d.h, sill: d.sill || 0 }));
  // a marble plinth under the whole wall: its top is the threshold of the stalls doors
  b.box(W.x0, -2.6, W.z0, W.x1, 0, W.z1, 'marbleWhite', { bevel: 0 });
  b.wallX({ z: zc, x0: W.x0, x1: W.x1, y0: 0, y1: W.top, t, mat: 'plasterPainted', openings: doors });
  // the door reveals (the wall's thickness inside each opening) and their thresholds
  for (const d of [...W.stallsDoors, ...W.circleDoors]) {
    const r = doorRect(d, W.z0);
    b.box(r.x0 - 0.01, r.y1 - 0.02, W.z0, r.x1 + 0.01, r.y1, W.z1, 'stucco', { collide: false, bevel: 0 });
    if (d.sill) b.box(r.x0, r.y0 - 0.06, W.z0 - 0.02, r.x1, r.y0, W.z1 + 0.02, 'marbleWhite', { collide: false, bevel: 0.01 });
  }
  // three steps down from each stalls door to the floor of the stalls (-0.4): two treads, then the floor
  const y0 = H.stalls.y0;
  for (const d of W.stallsDoors) {
    for (let i = 1; i <= 2; i++) {
      const top = (y0 * i) / 3, za = W.z0 - 0.3 * i, zb = W.z0 - 0.3 * (i - 1);
      b.box(d.x - 1.5, y0 - 0.02, za, d.x + 1.5, top, zb, 'marbleWhite', { bevel: 0.012 });
    }
  }
  // The auditorium face (z = -87) of the wall: gilt architraves round the doors, a damask field
  // in gilt frames between them, a dado of dark panelling below. (The circles cover the rest.)
  const F = wallFace(b, 'x', W.z0, -1);
  for (const d of W.stallsDoors) {
    const r = doorRect(d, W.z0);
    F.frame(PROFILES.architrave, r.x0 - 0.24, 0, r.x1 + 0.24, r.y1 + 0.24, 'goldWorn', { d: 0 });
    F.box(r.x0 - 0.5, r.y1 + 0.24, r.x1 + 0.5, r.y1 + 0.5, 0, 0.12, 'stucco');
    F.moulding(PROFILES.crown, r.x0 - 0.55, r.x1 + 0.55, r.y1 + 0.5, 'goldWorn');
  }
  for (const d of W.circleDoors) {
    const r = doorRect(d, W.z0);
    F.frame(PROFILES.architrave, r.x0 - 0.24, r.y0, r.x1 + 0.24, r.y1 + 0.24, 'goldWorn', { d: 0 });
  }
}

// ---------------------------------------------------------------- scaffold (front not built yet)
function scaffold(b) {
  const f = K.foyer, s = K.steps;
  b.box(-12, -0.4, f.z0, 12, 0, s.z0, 'concreteOld', { bevel: 0 });
  for (let i = 0; i < s.n; i++) {
    const top = -s.rise * i, z0 = s.z0 + s.going * i;
    b.box(s.x0, K.street.y - 0.3, z0, s.x1, top, z0 + s.going, 'concreteOld', { bevel: 0.01 });
  }
  b.box(-20, K.street.y - 0.4, s.z1, 20, K.street.y, s.z1 + 12, 'cobbles', { bevel: 0 });
}
