// deep.layout.js: the plan of the Deep, the drowned city of performances under the Kursaal, in
// WORLD coordinates (metres). Read docs/dive.md for what the Deep is; this file only says WHERE.
//
// Several builders work on the Deep at once (the city's districts, its performers and audiences,
// the diving gear, the creatures, the finds). This file is the one place their meeting points are
// written down: where each district stands and how deep, which avenue joins which, where the air
// is, where the last find lies. Change a number here and every builder sees it. No three.js in
// here, so Node can test the plan (tests/unit/deep.layout.test.js).
//
// Axes as everywhere in the game: +x east, +z south, +y up. y = 0 is the Kursaal's foyer floor.
// The Kursaal stands at x -15..15, z -128..-60 (kursaal.layout.js), the town square and the Great
// Hall south of it (z -50..64). The Deep lies under all of them: y -12 down to about -90,
// x -300..300, z -420..120. Above y -12 is rock and the buildings' foundations.
//
// The idea of the plan: you come down a shaft from the orchestra pit and land in the oldest
// district, the opera palace of 1912, right under the Kursaal. Its street runs north into the dark
// and ends in a stage whose back wall is open: the city goes on behind it. From the Crossing (a
// round plaza where the avenues meet) avenues fan out to the later productions, each district
// lower than the last: the deeper you go, the later and stranger the show. The marionette quarter
// hangs off the south side, shallow, under the town. At the far north the painted backdrops rise
// like cliffs, and at their foot, deepest of all, lies the first stage, with the last find.
//
// Who builds what (src/world/zones/):
//   deep.shaft.js    the shaft from the pit's breach down to the Arrival (DEEP-1)
//   deep.opera.js    district 1, the opera palace of 1912: the Arrival, the Opera Street, its stage (DEEP-1)
//   deep.js          the Deep's streaming, water and light (DEEP-1); districts register there
//   the other districts' set kits (DEEP-2), performers and audiences (DEEP-2), air (DIVE),
//   creatures (HUNT), finds (STORY): they read their places from here.

// A box: x0 < x1, y0 < y1, z0 < z1.
const box = (x0, x1, y0, y1, z0, z1) => ({ x0, x1, y0, y1, z0, z1 });

export const DEEP = {
  // Everything below this is the Deep: under water, no daylight, the city's own dark.
  top: -12,
  bounds: box(-300, 300, -92, -4.2, -420, 120),

  // ---------------------------------------------------------------- the way in
  // The breach in the Kursaal's orchestra pit floor (pit: x -7..7, z -113..-109, floor -4.2; water
  // surface of the auditorium at -0.25). The floor boards and the slab under them have given way
  // in a ragged hole. Below it the shaft drops through the Kursaal's foundations, then through the
  // understage: level after level of timber under-stage floors (the "dessous" of a theatre, where
  // the trapdoor machines stand), far more of them than any theatre ever had, each with a trap
  // opening in the middle, all lined up. You sink through them one after another. The last opens
  // into the open water over the Arrival, the plaza at the foot of the shaft.
  shaft: {
    zone: 'deep.shaft',
    breach: { x: 0, z: -111, y: -4.2, w: 3.2, d: 2.4 },     // the hole in the pit floor (centre, size)
    throat: { y0: -12, y1: -4.2, r: 2.2 },                  // rough hole through the foundations
    understage: {
      x0: -7, x1: 7, z0: -118, z1: -104,                    // each under-stage level's floor
      levels: [-14.5, -19.5, -24.5, -29.5],                 // floor tops, one under another
      trap: { w: 4.2, d: 3.4 },                             // the trap opening each level has, centred under the breach
      t: 0.35,                                              // floor thickness (joists and boards)
    },
    mouth: { y: -31, r: 5.5 },                              // where the shaft opens over the Arrival
    area: box(-9, 9, -32, -4.2, -120, -102),
  },

  // ---------------------------------------------------------------- districts
  // One zone each (zone ids `deep.<name>`), streamed by distance (see deep.js). `floor`: the
  // height of its streets; `area`: what it covers (the zone loads when you come within its area
  // grown by DEEP.stream.load metres). `by` says who builds it; `built` is true once it exists.
  districts: {
    opera: {
      zone: 'deep.opera', year: 1912, title: 'The Opera Palace', by: 'DEEP-1', built: true,
      floor: -38, area: box(-42, 42, -46, -12, -240, -98),
      // The Arrival: the plaza under the shaft's mouth. Stalls seats, tilted into the silt.
      arrival: { x0: -14, x1: 14, z0: -122, z1: -100, floor: -38 },
      // The Opera Street: a canyon between the palace's facade (west) and its boxes stacked like
      // flats (east), 30 m tall, running north from the Arrival to the stage.
      street: { x0: -9, x1: 9, z0: -204, z1: -122, floorS: -38, floorN: -40.2, wallTop: -14 },
      facadeWest: { x: -9, depth: 14 },    // the palace front: its face at x -9, rooms behind it to x -23
      boxesEast: { x: 9, tiers: 8, tierH: 3.1, bayW: 2.6, depth: 2.4, y0: -37.2 },   // box tiers from the street's east edge
      chandelier: { x: 1.5, y: -38.6, z: -158, yaw: 0.62, r: 4.2, h: 9 },          // fallen across the street
      flats: { z0: -192, z1: -176 },        // painted flats as walls, prompter's boxes and trapdoors
      stage: { x0: -12, x1: 12, z0: -232, z1: -204, floor: -38.8, portal: { z: -204, w: 18, h: 15 } },
      // the back wall of the stage is open: the street goes on north into the next avenue
      exitNorth: { x: 0, z: -232, w: 10 },
    },
    cabaret: {
      zone: 'deep.cabaret', year: 1925, title: 'The Cabaret', by: 'DEEP-2', built: true,
      floor: -48, area: box(52, 150, -60, -20, -215, -115),
    },
    variety: {
      zone: 'deep.variety', year: 1955, title: 'The Variety Theatre', by: 'DEEP-2', built: true,
      floor: -55, area: box(-175, -45, -66, -24, -288, -200),
    },
    rock: {
      zone: 'deep.rock', year: 1974, title: 'The Rock Stage', by: 'DEEP-2', built: true,
      floor: -62, area: box(45, 215, -74, -26, -370, -290),
    },
    circus: {
      zone: 'deep.circus', year: 1931, title: 'The Big Top', by: 'DEEP-2', built: true,
      floor: -68, area: box(-235, -45, -80, -26, -370, -290),
    },
    marionette: {
      zone: 'deep.marionette', year: 1908, title: 'The Marionette Quarter', by: 'DEEP-2', built: true,
      floor: -35, area: box(-75, 75, -42, -14, -95, 115),
    },
    cliffs: {
      zone: 'deep.cliffs', year: null, title: 'The Backdrop Cliffs', by: 'DEEP-2', built: true,
      // painted backdrops as tall as cliffs: the city's north edge, the deepest place, and the
      // first stage at their foot. (The east and west edges are cliffs too, unbuilt for now.)
      floor: -88, area: box(-300, 300, -92, -12, -420, -372),
    },
    crossing: {
      zone: 'deep.crossing', year: null, title: 'The Crossing', by: 'DEEP-2', built: true,
      // where the avenues meet: a round plaza like an orchestra pit seen from above
      floor: -46, area: box(-44, 44, -92, -18, -372, -240), centre: { x: 0, z: -275, r: 30 },
    },
  },

  // ---------------------------------------------------------------- avenues
  // Polylines of [x, floor y, z] along the middle of each avenue, `w` wide. Each belongs to the zone
  // that builds it. Read them as the paths the player swims and the creatures hunt along.
  avenues: [
    { id: 'shaftDrop', zone: 'deep.shaft', w: 4, path: [[0, -4.2, -111], [0, -31, -111], [0, -38, -111]] },
    { id: 'operaStreet', zone: 'deep.opera', w: 18, path: [[0, -38, -112], [0, -38.6, -150], [0, -39.5, -180], [0, -40.2, -200], [0, -38.8, -218], [0, -41, -236]] },
    { id: 'cabaretLane', zone: 'deep.cabaret', w: 8, path: [[9, -38.5, -140], [30, -42, -145], [56, -47, -152]] },
    { id: 'toCrossing', zone: 'deep.crossing', w: 12, path: [[0, -41, -236], [0, -44, -250], [0, -46, -262]] },
    { id: 'varietyRow', zone: 'deep.variety', w: 10, path: [[-30, -46, -275], [-60, -50, -268], [-80, -55, -262]] },
    { id: 'rockRoad', zone: 'deep.rock', w: 12, path: [[24, -46, -292], [60, -54, -312], [95, -62, -330]] },
    { id: 'circusWay', zone: 'deep.circus', w: 10, path: [[-24, -46, -292], [-65, -58, -318], [-108, -68, -338]] },
    // the promenade from the cabaret's north end to the rock stage, and the way from the variety row to the big top
    { id: 'rockPromenade', zone: 'deep.rock', w: 12, path: [[110, -48, -214], [112, -52, -250], [118, -58, -285], [130, -62, -300]] },
    { id: 'vaudevilleWay', zone: 'deep.circus', w: 10, path: [[-150, -57, -288], [-162, -62, -302], [-185, -68, -312]] },
    { id: 'marionetteSteps', zone: 'deep.marionette', w: 6, path: [[0, -38, -100], [0, -37, -80], [0, -35, -40], [0, -35, 0]] },
    { id: 'theDescent', zone: 'deep.cliffs', w: 10, path: [[0, -46, -305], [0, -60, -340], [0, -78, -372], [0, -88, -395]] },
  ],

  // ---------------------------------------------------------------- music
  // Where each district's performance plays from (src/audio/deepmusic.js; `kind` is a key of its
  // SCORES). Fixed here, not in the districts' files, because the music is heard before a district
  // is built and after it is gone: from the dark beyond what you can see. The builders put their
  // stage under these points.
  stages: [
    { id: 'deep.opera.stage', kind: 'opera', pos: [0, -37.2, -209] },
    { id: 'deep.cabaret.stage', kind: 'cabaret', pos: [100, -45.4, -173.3] },
    { id: 'deep.variety.stage', kind: 'variety', pos: [-125, -53, -244] },
    { id: 'deep.rock.stage', kind: 'rock', pos: [152, -60, -330] },
    { id: 'deep.circus.stage', kind: 'circus', pos: [-170, -66, -330] },
    { id: 'deep.marionette.stage', kind: 'marionette', pos: [0, -32.2, 60] },
  ],

  // ---------------------------------------------------------------- air
  // A tank lasts a few minutes (TUNING.dive, docs/dive.md); these are where a diver breathes again.
  // Air pockets: air trapped under a dome, a balcony, a box's ceiling or the fly tower. `y` is the
  // pocket's water surface (the air is above it, up to the ceiling `top`). Built by DIVE as
  // b.airPocket({ id, x, y, z, r, top }) in the zone named.
  airPockets: [
    { id: 'deep.shaft.underFloor', zone: 'deep.shaft', x: 4.6, y: -20.2, z: -106.2, r: 1.6, top: -19.85 },
    { id: 'deep.opera.box', zone: 'deep.opera', x: 10.2, y: -28.15, z: -137.2, r: 1.1, top: -27.0 },
    { id: 'deep.opera.foyerDome', zone: 'deep.opera', x: -19, y: -22.5, z: -146, r: 4.2, top: -18.6 },
    { id: 'deep.opera.flyTower', zone: 'deep.opera', x: 0, y: -18.5, z: -218, r: 7, top: -14.6 },
    { id: 'deep.cabaret.glassDome', zone: 'deep.cabaret', x: 100, y: -32, z: -165, r: 5, top: -28 },
    { id: 'deep.variety.marquee', zone: 'deep.variety', x: -118, y: -46, z: -252, r: 3, top: -44.5 },
    { id: 'deep.rock.lightingRig', zone: 'deep.rock', x: 150, y: -44, z: -340, r: 4, top: -42 },
    { id: 'deep.circus.bigTop', zone: 'deep.circus', x: -170, y: -40, z: -345, r: 10, top: -33 },
    { id: 'deep.marionette.puppetRoof', zone: 'deep.marionette', x: -30, y: -30, z: 30, r: 2, top: -29 },
    { id: 'deep.cliffs.overhang', zone: 'deep.cliffs', x: 40, y: -66, z: -384, r: 3, top: -64.5 },
  ],
  // Air stations: the checkpoints. The diver sets each up (E on the marked spot) and wakes there
  // after a blackout or a death. Built by DIVE as b.airStation({ id, x, y, z, yaw }); y is the floor.
  airStations: [
    { id: 'deep.station.arrival', zone: 'deep.opera', x: 6.5, y: -38, z: -116, yaw: Math.PI },
    { id: 'deep.station.stage', zone: 'deep.opera', x: -7, y: -38.8, z: -214, yaw: -Math.PI / 2 },
    { id: 'deep.station.crossing', zone: 'deep.crossing', x: 6, y: -46, z: -268, yaw: 0 },
    { id: 'deep.station.cabaret', zone: 'deep.cabaret', x: 92, y: -48, z: -160, yaw: Math.PI / 2 },
    { id: 'deep.station.variety', zone: 'deep.variety', x: -112, y: -55, z: -248, yaw: -Math.PI / 2 },
    { id: 'deep.station.rock', zone: 'deep.rock', x: 140, y: -62, z: -332, yaw: 0 },
    { id: 'deep.station.circus', zone: 'deep.circus', x: -158, y: -68, z: -338, yaw: 0 },
    { id: 'deep.station.marionette', zone: 'deep.marionette', x: 4, y: -35, z: 36, yaw: Math.PI },
    { id: 'deep.station.descent', zone: 'deep.cliffs', x: 6, y: -78, z: -372, yaw: 0 },
  ],

  // ---------------------------------------------------------------- the last find
  // The first stage: the 1912 opening night's own stage, at the foot of the north cliffs, the
  // deepest place in the city. The last find lies on it (its id and value: STORY). Taking it wakes
  // the whole city; the way out is back up the Descent, through the Crossing and the Opera Street.
  lastFind: { id: 'find.deep.prompterBook', zone: 'deep.cliffs', x: 0, y: -87.2, z: -404, stage: box(-9, 9, -89, -86.6, -410, -396) },

  // ---------------------------------------------------------------- water and streaming
  // The water of the Deep: dark, cold, a little silty. You see 20-35 m; the darkness hides the
  // rest (docs/dive.md). density: how fast the view fades (post.js: exp(-distance x density));
  // at 0.1, a thing 30 m away keeps 5 % of its colour. colour: what the far water looks like when
  // lit (by the helmet lamp, a lamp): a deep blue-green, almost black.
  water: { surface: -0.25, density: 0.1, colour: [0.011, 0.024, 0.019], view: 30 },
  // Streaming (see src/world/stream.js): a zone loads within `load` m of its area, unloads beyond
  // `unload` m after `linger` seconds; cells (`cell` m squares, low and high) are drawn within
  // `draw` m, past where the fog has swallowed them. Building takes at most `sliceMs` per frame.
  stream: { load: 55, unload: 85, linger: 6, cell: 32, draw: 46, sliceMs: 4 },
};

// ---------------------------------------------------------------- helpers (pure, tested)

// Distance from a point to a box (0 inside).
export function distToBox(b, x, y, z) {
  const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1), dz = Math.max(b.z0 - z, 0, z - b.z1);
  return Math.hypot(dx, dy, dz);
}
export const inBox = (b, x, y, z, m = 0) => x >= b.x0 - m && x <= b.x1 + m && y >= b.y0 - m && y <= b.y1 + m && z >= b.z0 - m && z <= b.z1 + m;

// Every zone of the Deep with the box it covers: { zone, area, built }.
export function deepZones(L = DEEP) {
  const out = [{ zone: L.shaft.zone, area: L.shaft.area, built: true }];
  for (const d of Object.values(L.districts)) out.push({ zone: d.zone, area: d.area, built: d.built });
  return out;
}

// The zone of the Deep that contains (x, y, z), or null (above the Deep, or outside every area).
// The shaft wins over the opera district where they overlap (it is the narrower space).
export function deepZoneAt(x, y, z, L = DEEP) {
  for (const e of deepZones(L)) if (inBox(e.area, x, y, z)) return e.zone;
  return null;
}

// Is (x, y, z) in the Deep's water? Under the breach and inside the shaft's or a district's area.
export function inDeep(x, y, z, L = DEEP) {
  return y < L.shaft.breach.y && deepZoneAt(x, y, z, L) !== null;
}

// Floor height of the Opera Street at z (it falls gently to the north).
export function operaFloorAt(z, L = DEEP) {
  const s = L.districts.opera.street;
  const k = Math.min(1, Math.max(0, (s.z1 - z) / (s.z1 - s.z0)));
  return s.floorS + (s.floorN - s.floorS) * k;
}
