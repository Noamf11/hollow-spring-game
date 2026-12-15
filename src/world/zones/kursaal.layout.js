// kursaal.layout.js: where the Kursaal stands, room by room, in WORLD coordinates (metres).
//
// The Kursaal is built by more than one person (or agent) at once: one builds the front of house
// (portico, vestibule, foyer, stairs, cloakroom, bar, the balcony gallery round the foyer), another
// the auditorium, stage and fly tower. They meet at walls and doors. This file is the one place
// those meeting points are written down, so both halves line up to the centimetre. Read
// docs/kursaal.md for what each room is; this file only says WHERE.
//
// Axes as everywhere in the game: +x east, +z south, +y up; y = 0 is the foyer floor.
// The Kursaal faces south. Its portico steps come down to the town square (built later, P2),
// which lies between the Kursaal and the great hall (the great hall covers x -16..16, z -22..22).
//
// Who builds what (files in src/world/zones/):
//   kursaal.front.js  everything south of the foyer's north wall face (z > K.WALL.z1 = -86),
//                     including the foyer side of that wall: door architraves, pilasters and
//                     ornament standing on the face z = -86, within 0.3 m of it (z -86..-85.7).
//                     Exports buildFront(b).
//   kursaal.hall.js   the foyer/auditorium wall itself (z from WALL.z1 to WALL.z0) with its door
//                     openings, and everything north of it. Exports buildHall(b).
//   kursaal.js        assembles the zone (ZoneBuilder 'kursaal', calls buildFront then buildHall),
//                     water, world wiring and the start position. Owned by the hall builder; the
//                     front builder only adds its marks and lamps inside buildFront.
// Anything else shared (lamp groups, ids) uses the names in docs/kursaal.md.

export const K = {
  wall: 0.6,                        // ordinary masonry wall thickness

  // The street in front (the square, P2) and the portico.
  street: { y: -0.9, z: -60 },      // the street level and where the first step starts
  steps: { n: 5, rise: 0.18, going: 0.35, x0: -7, x1: 7, z0: -61.75, z1: -60 },   // up to y = 0
  portico: { x0: -7, x1: 7, z0: -66, z1: -61.75, y: 0, h: 7.5, columns: [-5.25, -1.75, 1.75, 5.25] },

  // Vestibule: 14 x 6 m, ceiling 5 m. Its south wall (the facade) has three pairs of doors.
  vestibule: { x0: -7, x1: 7, z0: -72, z1: -66, y: 0, h: 5,
    doors: [{ x: -4.2, w: 2.0, h: 3.2 }, { x: 0, w: 2.2, h: 3.4, ajar: true }, { x: 4.2, w: 2.0, h: 3.2 }] },

  // Grand foyer: 24 x 14 m, 11 m high. Balcony gallery round it at y = 5.5 (east, west, north).
  foyer: { x0: -12, x1: 12, z0: -86, z1: -72, y: 0, h: 11, balconyY: 5.5, balconyDepth: 3,
    stairLanding: 2.6 },              // the imperial stair: up the middle to 2.6, then two flights to 5.5

  // The wall between foyer and auditorium (built by the hall builder), with its doors.
  WALL: { z0: -87, z1: -86, x0: -15, x1: 15, top: 17.5,
    stallsDoors: [{ x: -8, w: 2.4, h: 3.0, sill: 0 }, { x: 8, w: 2.4, h: 3.0, sill: 0 }],     // 3 steps down inside to -0.4
    circleDoors: [{ x: -8, w: 2.2, h: 2.8, sill: 5.5 }, { x: 8, w: 2.2, h: 2.8, sill: 5.5 }] },

  // Auditorium: inner width 24 m (x -12..12), 26 m from the back wall to the proscenium line.
  // Side corridors and stair towers fill x -15..-12 and 12..15.
  auditorium: { x0: -12, x1: 12, z0: -113, z1: -87, outerX: 15,
    stallsBack: -0.4, stallsFront: -2.2, water: -0.25,
    pit: { x0: -7, x1: 7, z0: -113, z1: -109, floor: -4.2 },
    dressCircle: 5.5, upperCircle: 10, ceiling: 17,
    laylight: { cx: 0, cz: -99, rx: 5, rz: 3.5 } },

  // Proscenium on the line z = -113; the stage behind it, then the fly tower over the stage.
  proscenium: { z: -113, w: 13, h: 10 },
  stage: { x0: -10, x1: 10, z0: -127, z1: -113, y: 0.6, wings: 14 },   // wings run out to x = +-14
  flyTower: { x0: -14, x1: 14, z0: -128, z1: -113, h: 24, galleries: [8, 14], grid: 22 },
  stageManager: { side: 'west', x0: -13.5, x1: -10.5, z0: -116, z1: -113.6 },     // stage right

  // Where a new game starts: on the portico, facing the doors (north = yaw 0).
  start: { pos: [0, 0.05, -63.0], yaw: 0 },
};

// Small helpers both halves use, so a door cut in one half matches the frame in the other.
export const doorRect = (d, z) => ({ x0: d.x - d.w / 2, x1: d.x + d.w / 2, y0: d.sill ?? 0, y1: (d.sill ?? 0) + d.h, z });
