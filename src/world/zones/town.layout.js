// town.layout.js: where the town quarter stands, part by part, in WORLD coordinates (metres).
//
// The town (docs/town.md, P2) is built by several people (or agents) at once: the square, the
// shops round it, the baths seen from outside with the rooftop route, the street and the hotel.
// They meet at walls, doors, roof edges and steps. This file is the one place those meeting points
// are written down, so every part lines up to the centimetre. Read docs/town.md for what each
// place is; this file only says WHERE. It imports K, so the square meets the Kursaal exactly.
//
// Axes as everywhere in the game: +x east, +z south, +y up. Street level is y = -0.9; the 1910-12
// public buildings stand on five steps, so their ground floors are at y = 0.
//
// Who builds what (files in src/world/zones/):
//   town.js / town.square.js / town.play.js   zone `town`: the square, its paving, bandstand,
//                     fountain, tram, scaffold, trees, lamps, the buvette, the Kursaal's side of the
//                     square; zone wiring (area boxes, cells), the Great Hall's north door.
//   town.shops.js     the buildings round the square: colonnade, café, Pianos Bressolier and its
//                     back room, Pâtisserie Lamourette (yard, stair, flat), Rue du Parc with the
//                     garage and the pump, the kiosk. Exports buildShops(b), called by town.js.
//   baths.js, bathsEntrance.js   the baths' outside and roofs, the entrance hall.
//   street.js, hotel.js           Rue Tiède with the bridge and the pharmacy; the Hôtel des Cures.
//
// "rel" positions (the story's data files) are offsets from the town's origin O:
//   rel = world - O.
import { K } from './kursaal.layout.js';

const STEP = 0.18;
export const O = [0, K.street.y, -41];                 // the middle of the square, under the bandstand
export const rel = (p) => [p[0] - O[0], p[1] - O[1], p[2] - O[2]];
export const world = (r) => [r[0] + O[0], r[1] + O[1], r[2] + O[2]];

export const T = {
  O,
  // ---------------------------------------------------------------- levels
  y: {
    street: K.street.y,           // -0.9: the square, Rue du Parc, Rue Tiède's sidewalks
    floor: 0,                     // ground floors of the 1910-12 public buildings (5 steps of 0.18)
    dais: 0.45,                   // the Great Hall's north dais and its perron outside
    road: -1.05,                  // Rue Tiède's roadway (15 cm curbs)
    park: -2.9,                   // the spa park, 2 m below Rue du Parc
    lowCorner: -1.30,             // the deepest point of the square's sunken corner
    warmWater: -1.02,             // still warm water standing in the low corner
    coldWater: -1.35,             // the street's cold flood
    contactWire: 5.0,             // the square's tram wire (snapped)
    heightRule: 6.4,              // everything on the west side stays below this (sun on the square)
  },
  step: STEP,

  // ---------------------------------------------------------------- the parts, north to south
  plan: {
    kursaal: { x0: -16.6, x1: 16.6, z0: -128, z1: -50 },
    town: { x0: -58, x1: 52, z0: -50, z1: -22.6 },
    baths: { x0: -52, x1: 40, z0: -22.6, z1: 32.6 },
    street: { x0: -36, x1: 48, z0: 32.6, z1: 48.6 },
    southRow: { x0: -36, x1: 44, z0: 48.6, z1: 64 },
  },
  greatHall: { x0: -16.6, x1: 16.6, z0: -22.6, z1: 22.6 },   // its outer walls (inner x +-16, z +-22)

  // ---------------------------------------------------------------- zones: area boxes [x0, y0, z0, x1, y1, z1]
  // The zone the player is in is the first whose area boxes hold them (world.zoneAt). The baths'
  // outside wraps round the Great Hall and the entrance hall, so a single bounding box would lie.
  areas: {
    town: [
      [-38, -3, -50, 52, 8, -22.6],             // the square (with the colonnade)
      [-58, -3, -39.1, -38, 8, -33.5],          // Rue du Parc
      [-44, -1, -44.6, -38, 4, -39.0],          // Pianos Bressolier's back room
      [34, -1, -42, 50, 8.5, -35],              // the pâtisserie, its yard and the flat (in the square box too)
    ],
    baths: [
      [-38, 5, -22.6, -16.6, 9, 22.6],          // the steam wing roof
      [-38, 6.4, 22.6, -10.3, 10, 32.6],        // the boiler house roof
    ],
    street: [[-36, -3.5, 32.6, 52, 9.5, 48.6]],
    hotel: [[-30, -0.7, 48.6, -6, 9.5, 64]],
    bathsEntrance: [[-10.3, -0.1, 22.6, 10.3, 12, 32.6]],
    greatHall: [[-16.6, -3, -22.6, 16.6, 16, 22.6]],
    kursaal: [[-16.6, -5, -128.5, 16.6, 25, -50]],
  },
  // Which neighbours each zone draws (docs/town.md section 8, "drawn full from here").
  neighbors: {
    town: ['kursaal', 'baths', 'greatHall'],
    baths: ['town', 'street', 'kursaal'],
    street: ['baths', 'hotel', 'bathsEntrance'],
    hotel: ['street'],
    bathsEntrance: ['street', 'greatHall'],
    greatHall: ['town', 'bathsEntrance'],
    kursaal: ['town'],
  },
  // Outdoor zones split what they draw into two cells: `low` (everything below 4 m) and `high`
  // (facades above 4 m, roofs, tree crowns). The builders switch with b.region = 'low' | 'high'.
  cellSplitY: 4,

  // ---------------------------------------------------------------- doors and open edges between zones
  doors: {
    kursaalEdge: { between: ['kursaal', 'town'], z: -50, x0: -16, x1: 16, y: K.street.y },   // the curb: always open
    northDoor: { id: 'greatHall.northDoor', between: ['greatHall', 'town'], x: 0, z: -22.3, sill: 0.45, w: 3.0, h: 2.6, arch: true, flag: 'greatHall.northDoorOpen' },
    southDoor: { id: 'greatHall.southDoor', between: ['bathsEntrance', 'greatHall'], x: 0, z: 22.3, sill: 0, w: 3.0, h: 2.7 },
    roofEdge: { between: ['town', 'baths'], x0: -38, x1: -32, z: -22.6, from: 4.6, to: 6.0 },  // climb
    bridgeEdge: { between: ['baths', 'street'], x0: -21, x1: -18, z: 32.6, y: 6.8 },            // walk
    bridgeDoor: { id: 'hotel.bridgeDoor', between: ['street', 'hotel'], x: -19.5, z: 48.6, sill: 4.4, w: 1.4, h: 2.3 },
    balconyWindow: { id: 'hotel.balconyWindow', between: ['street', 'hotel'], x: -14, z: 48.6, sill: 4.4, w: 1.4, h: 2.6 },
    hotelFront: { id: 'hotel.frontDoor', between: ['street', 'hotel'], x: -18, z: 48.6, floor: -0.6, drum: 2.2, flag: 'hotel.frontDoorOpen' },
    streetDoor: { id: 'bathsEntrance.streetDoor', between: ['street', 'bathsEntrance'], x: 0, z: 32.3, sill: 0, w: 2.4, h: 3.4 },
    hatch: { id: 'town.hatch', between: ['town', 'underworks'], x: 13, y: -0.6, z: -48.3, w: 1.0, d: 1.0, flag: 'town.hatchOpen' },
  },

  // ---------------------------------------------------------------- the square (zone `town`)
  // The Kursaal's forecourt ends at z -50 with a 12 cm curb and bollards; the square begins there.
  forecourt: { z: K.street.z + 10, curb: [-50.32, -50.02], curbH: 0.12, bollardZ: -51.1, seam: 2 },
  // The Kursaal gardens' railings replace the forecourt's invisible walls: stone plinth, 1.9 m
  // spear-top railing, chained gates. Along x = +-16.6 (z -86..-50) and along z = -50 out to x -32 / 34.
  gardens: { x: 16.6, z0: -86, z1: -50, westTo: -32, eastTo: 34, h: 1.9 },
  paving: { x0: -32, x1: 52, z0: -50, z1: -22.6, y: K.street.y, stone: [0.10, 0.20] },
  lowCorner: { x0: 10, x1: 34, z0: -34, z1: -23, deep: [22, -27], y: -1.30, water: -1.02 },

  bandstand: { id: 'town.bandstand', c: [0, -41], r: 4.5, floor: 0.3, eaves: 3.9, finial: 6.2,
    steps: { n: 7, rise: 0.171, going: 0.30, x0: -1.2, x1: 1.2, z0: -36.5, z1: -34.4 },
    benches: { r: 8.5, n: 7 } },                 // none on the south, where the steps are

  buvette: { id: 'town.buvette', c: [13, -46], r: 3.5, floor: -0.6, dome: 5.6, lantern: 6.8,
    door: { id: 'town.buvetteDoor', pos: [13, -0.6, -42.5], w: 1.2, h: 2.4, flag: 'town.buvetteOpen' },
    frosted: 1.2,                                // glass frosted to 1.2 m above the floor
    counter: { c: [13, -46], r: 1.0, top: 0.45 },
    tap: { id: 'town.tap', pos: [13, 0.45, -46.8], flag: 'town.buvetteTap' },
    grating: { pos: [13.35, -0.4, -46.95], w: 0.45, h: 0.40 },
    void: { y0: -1.5, y1: -0.6 },                // the service void under the floor
    hatch: { id: 'town.hatch', pos: [13, -0.6, -48.3], w: 1.0, flag: 'town.hatchOpen' },
    bolt: { id: 'town.hatchBolt', pos: [13.6, -1.0, -48.3] },
    shaft: { depth: 3 },                         // P2 builds the first 3 m and a landing
    plaque: [14.3, -0.3, -42.6] },

  fountain: { id: 'town.fountain', c: [22, -36], r: 5.0, rim: 0.5, rimTop: -0.45, floor: -1.2, water: -0.47, lyreTop: 3.3,
    skirt: { from: 'south-east', length: 12, dams: [0.05, 0.15] } },

  tram: { id: 'town.tram', track: { z: -29.0, rails: [-29.5, -28.5], gauge: 1.0, buffer: -26 },
    car: { no: 12, x0: -25, x1: -12, z0: -30.1, z1: -27.9, floor: -0.05, roof: 2.25, doors: [-23.5, -13.5] },
    masts: { x: [-8, 10, 30, 48], z: -31.4, wire: 5.0, snapWestOf: -8 } },
  tramStop: { shelter: { x0: -24, x1: -18, z0: -32.8, z1: -31.2, roof: 1.7 }, clock: [-21, -33.4], trashCan: [-18.5, -33.4], trashTop: 0.0 },
  kiosk: { c: [-12, -36], door: [-12, -0.9, -34.7] },   // the newspaper kiosk (town.shops.js)

  colonnade: { x0: -38, x1: -32, z0: -50, z1: -22.6, front: -32.4, back: -37.6, colD: 0.55,
    // 10 bays of 2.74 m numbered from the north (bayZ(n) below gives a bay's z range)
    bays: 10, bay: 2.74, columnTop: 3.5, entablature: 4.3, roof: 4.6, balustrade: 5.5, walk: [-35, -32] },
  cafe: { id: 'town.cafe', x0: -38, x1: -35, z0: -50, z1: -44.52 },
  terrace: { x0: -30, x1: -14, z0: -49, z1: -43, chess: [-22, -0.9, -46] },
  pianoShop: { id: 'town.pianoShop', x0: -38, x1: -35, z0: -44.52, z1: -39.04, door: [-35, -0.9, -41.8] },
  backRoom: { id: 'town.backRoom', x0: -44, x1: -38, z0: -44.52, z1: -39.04, y: -0.9,
    bench: { id: 'town.pianoBench', pos: [-42.8, -0.9, -40.0], flag: 'town.score3' } },
  rueDuParc: { x0: -58, x1: -38, z0: -39.04, z1: -33.56, y: -0.9, sidewalk: 1.2, road: 3.0, gates: -58, parkRail: [-58, -44] },
  garage: { id: 'town.garage', x0: -52, x1: -38, z0: -33.56, z1: -24, roof: 4.5, door: { x: -45, w: 3.5 },
    pump: [-48.5, -0.9, -34.3] },
  eastRow: { x0: 34, x1: 48, eaves: 15, tobacconist: [-50, -46], florist: [-46, -42] },
  patisserie: { id: 'town.patisserie', x0: 34, x1: 42, z0: -42, z1: -35, shop: [34, 40], bakehouse: [40, 42],
    door: [34, -0.9, -38.5], flat: 3.6,
    yard: { x0: 42, x1: 50, z0: -42, z1: -35, gate: [46, -0.9, -35] },
    stair: { id: 'town.backStair', x0: 42.0, x1: 43.0, zFoot: -35.7, landing: { y: 3.6, z0: -42, z1: -41 }, risers: 25, rise: 0.18, going: 0.22, broken: [1, 2, 3], firstGood: 4 },
    backDoor: [42, 3.6, -41.5],
    framedPage: { id: 'town.framedPage', pos: [41.7, 5.2, -38.0], flag: 'town.score4' } },
  eastRoad: { x0: 34, x1: 52, z0: -35, z1: -22.6, viaduct: 52 },
  perron: { x0: -4, x1: 4, z0: -25.0, z1: -22.6, y: 0.45, steps: { n: 8, rise: 0.169, going: 0.30, z0: -27.1, z1: -25.0 } },

  trees: [[-24, -48.5], [-17, -48.5], [30, -47], [30, -41.5], [42, -33.5], [50, -33.5]],   // six plane trees
  advertisingColumn: { c: [-8, -48.5], d: 1.2, h: 3.4 },
  transformer: { c: [30, -25] },
  // The salvage company's van (docs/dive.md), parked west of the perron, nose west, its back doors
  // open toward the north door; the first air station's spot by its open doors.
  van: { id: 'town.van', x0: -11.8, x1: -7.0, z0: -26.95, z1: -25.05,
    station1: { id: 'town.station1', pos: [-5.7, -0.9, -23.9] } },
  scaffold: { id: 'town.scaffold', x0: -32.0, x1: -30.2, z0: -50, z1: -46.5, lifts: [0.9, 2.7], foot: [-31.1, -48] },

  lamps: {
    posts: { r: 11, n: 8, perron: [[-5, -26.5], [5, -26.5]], h: 4.5 },
    colonnade: { n: 10 },
    shops: ['town.pianoShop', 'town.patisserie'],
    garage: 1,
  },

  // ---------------------------------------------------------------- the people (docs/town.md section 7)
  people: {
    ines: { pos: [0.6, 0.3, -40.6], facing: 'south' },
    lucienne: { pos: [-34.4, -0.9, -41.8], facing: 'east' },
    backRoom: { pos: [-41.0, -0.9, -41.8] },
    theo: { pos: [33.6, -0.9, -38.5], facing: 'west' },
    kitchen: { pos: [40.5, 3.6, -38.0] },
    odette: { pos: [-46.5, -0.9, -35.0], facing: 'north' },
    buvette: { pos: [13, -0.6, -46] },
    gaston: { pos: [3.5, 0, -62.3], facing: 'south', zone: 'kursaal' },
  },
  echoes: {
    dusk: { id: 'town.echo.dusk', at: [0, -0.9, -41], r: 10, figures: [[4.0, -0.9, -38.0], [4.6, -0.9, -37.6], [-5.0, -0.9, -37.0]] },
    hatch: { id: 'town.echo.hatch', at: [13, -0.6, -46.6], r: 4.5, figures: [[12.2, -0.6, -47.4], [14.0, -0.6, -47.0]] },
  },
  // Marcel's dusk round on the square, walked in a loop; his benches and the hiding spots.
  attendant: {
    route: [
      { id: 'town.route.perron', pos: [0, -0.9, -28.0], wait: 3 },
      { id: 'town.route.lowCorner', pos: [12, -1.1, -31] },
      { id: 'town.route.fountainS', pos: [22, -0.9, -30.0], wait: 4 },
      { id: 'town.route.fountainE', pos: [28.5, -0.9, -37] },
      { id: 'town.route.buvette', pos: [13, -0.9, -41.0], wait: 2 },
      { id: 'town.route.bandstandW', pos: [-7, -0.9, -41] },
    ],
    benches: { 'town.benchSE': [6.0, -0.9, -35.0], 'town.benchSW': [-6.0, -0.9, -35.0] },
    hides: {
      'town.hideKiosk': { pos: [-12, -0.9, -34.7], facing: 'south' },
      'town.hideTram': { pos: [-24.2, -0.05, -29.0], facing: 'east' },
      'town.hideCafe': { pos: [-37.4, -0.9, -46.5], facing: 'east' },
    },
  },

  // ---------------------------------------------------------------- the rooftop route (square to street)
  // Every climb 2.0 m or less, every gap 1.2 m or less (src/physics/ledge.js, src/tuning.js).
  roofRoute: [
    { n: 1, from: 'square paving at the scaffold', at: [-31.1, -0.9, -48], to: 'scaffold lift 1', y: 0.9, move: 'mantle' },
    { n: 2, from: 'lift 1', to: 'lift 2', y: 2.7, move: 'mantle' },
    { n: 3, from: 'lift 2', to: 'colonnade roof walk (balustrade down over bays 1-2)', y: 4.6, move: 'mantle' },
    { n: 4, from: 'roof walk', to: 'its south end over Rue du Parc', y: 4.6, move: 'walk 27 m' },
    { n: 5, from: 'roof walk', to: 'steam wing parapet coping (0.45 wide)', at: [-35, 6.0, -22.6], y: 6.0, move: 'mantle' },
    { n: 6, from: 'coping', to: 'steam wing roof', y: 5.4, move: 'step down' },
    { n: 7, from: 'collapsed bay z 4..8.5', to: 'west coping y 6.0 or the flashing ledge y 5.6 (x -17.0..-16.6)', y: 6.0, move: 'balance 4.5 m' },
    { n: 8, from: 'steam wing roof at z 22.6', to: 'boiler house parapet coping', y: 7.4, move: 'mantle' },
    { n: 9, from: 'coping', to: 'boiler house roof', y: 6.8, move: 'step down' },
    { n: 10, from: 'boiler house roof', to: 'bridge roof through the open parapet gate (x -21..-18)', y: 6.8, move: 'walk' },
    { n: 11, from: 'bridge roof z 38..43 (collapsed)', to: 'girder top flanges (0.30 wide) at x -20.85 / -18.15', y: 6.8, move: 'balance 5 m' },
    { n: 12, from: 'bridge roof hatch z 46.2 (0.8 x 0.8)', to: 'bridge floor', y: 4.4, move: 'drop through' },
    { n: 13, from: 'bridge floor', to: 'hotel upper gallery through the bridge door', y: 4.4, move: 'walk' },
  ],
  roofs: {
    colonnadeWalk: { x0: -38, x1: -32, z0: -50, z1: -22.6, y: 4.6, balustradeGap: [-50, -44.52] },
    steamWing: { x0: -38, x1: -16.6, z0: -22.6, z1: 22.6, y: 5.4, coping: 6.0, copingW: 0.45, domes: { x: -27.3, z: [-12, 0, 12], r: 3.0, crown: 7.6 },
      collapsed: { z0: 4, z1: 8.5, depth: 1.5 }, ledge: { x0: -17.0, x1: -16.6, y: 5.6 }, tank: { pos: [-34, 14], lid: 7.4 }, chimneys: [[-36, -6], [-36, 18]] },
    boilerHouse: { x0: -38, x1: -10.3, z0: 22.6, z1: 32.6, y: 6.8, coping: 7.4, gate: [-21, -18], chimney: { pos: [-28, 27.6], base: 3.2, top: 30 } },
    bridge: { x0: -21, x1: -18, z0: 32.6, z1: 48.6, floor: 4.4, roof: 6.8, collapsed: [38, 43], girders: [-20.85, -18.15], flange: 0.30, hatch: { z: 46.2, w: 0.8 } },
  },

  // ---------------------------------------------------------------- tokens town.t1..t8 (one set, "town")
  tokens: {
    't1': { zone: 'town', pos: [-14.5, 2.3, -29.0], where: 'tram roof by the trolley base' },
    't2': { zone: 'town', pos: [23.5, -1.15, -37], where: "among the fountain's coins" },
    't3': { zone: 'town', pos: [13.6, 0.5, -45.4], where: "in spa cup no. 23 on the buvette's counter" },
    't4': { zone: 'baths', pos: [-24.2, 6.1, 0], where: 'on the rim of the broken dome' },
    't5': { zone: 'baths', pos: [-34, 7.45, 14], where: "on the water tank's lid" },
    't6': { zone: 'street', pos: [-20.85, 6.85, 40.5], where: "on the bridge's west girder" },
    't7': { zone: 'hotel', pos: [-7.8, 0.25, 61.9], where: 'inside the stuck elevator car' },
    't8': { zone: 'street', pos: [40.0, -2.4, 48.2], where: "in the flooded souvenir shop's doorway" },
  },

  // ---------------------------------------------------------------- the helper's job at the buvette
  hatchVent: {
    id: 'town.hatchVent', kind: 'vent', label: 'the grating under the counter',
    pos: [13.35, -0.4, -46.95], approach: [13.6, -0.2, -47.6],
    passage: [[13.35, -0.4, -46.9], [13.2, -1.0, -46.4], [13.2, -1.2, -47.6], [13.6, -1.2, -48.3]],
    gap: { w: 0.45, h: 0.40 }, press: 'town.hatchBolt',
  },

  // ---------------------------------------------------------------- the street block (zone `street`, `hotel`, `bathsEntrance`)
  street: { x0: -36, x1: 48, z0: 32.6, z1: 48.6, sidewalkN: [32.6, 35.6], sidewalkS: [45.6, 48.6], road: [35.6, 45.6], roadY: -1.05,
    slopeFrom: 12, bottom: { x: 48, y: -3.0 }, fence: -36, sideLane: [16, 20] },
  bathsFront: { x0: -10.3, x1: 10.3, z: 32.6, cornice: 12.0, landing: [32.6, 33.6], steps: { n: 5, rise: STEP, going: 0.35, z1: 35.0, x0: -5, x1: 5 }, towelHatch: { x0: 6.0, x1: 6.42 } },
  entranceHall: { x0: -10.3, x1: 10.3, z0: 22.6, z1: 32.6, room: [-9.7, 9.7, 22.6, 32.0], booth: [0, 27.3], turnstiles: [-2.6, 2.6] },
  hotel: { x0: -30, x1: -6, z0: 48.6, z1: 64, wall: 0.6, lobby: -0.6, gallery: 4.4, glass: 9.0,
    revolvingDoor: { x: -18, d: 2.2, y: -0.6 }, marquee: { x0: -22, x1: -14, z0: 45.8, z1: 48.6, y: 2.9 },
    balcony: { x0: -16, x1: -12, z0: 47.6, z1: 48.6, y: 4.4 }, phoneKiosk: { x0: -23.2, x1: -22.2, z0: 45.9, z1: 46.9, roof: 1.7 },
    elevator: { x0: -9, x1: -6.6, z0: 60.4, z1: 63.4, floor: 0.2, roof: 2.5 } },
  pharmacy: { x0: 6, x1: 16, z0: 48.6, z1: 55, y: -0.75, door: 7.6, cross: [11, 3.2, 47.8] },
};

// The bookmarks (b.marks) the brief asks for in each zone, by name: tests and tools/shots.js use them.
export const MARKS = {
  town: ['kursaalSteps', 'bandstand', 'buvette', 'buvetteInside', 'fountain', 'lowCorner', 'tram', 'tramInside',
    'colonnade', 'cafe', 'pianoShop', 'backRoom', 'rueDuParc', 'garage', 'patisserie', 'backStair', 'upstairs',
    'northDoor', 'colonnadeRoof'],
  baths: ['steamRoof', 'dome', 'ledge', 'chimney'],
  street: ['street', 'bridge', 'bridgeDown', 'bathFront', 'hotelFront', 'pharmacy', 'flood'],
  hotel: ['lobby', 'lodge', 'gallery', 'elevator', 'bridgeDoor'],
  bathsEntrance: ['ticketHall', 'cloakroom'],
};

// Colonnade bay n (1 = the northernmost): its z range.
export const bayZ = (n) => [T.colonnade.z0 + (n - 1) * T.colonnade.bay, T.colonnade.z0 + n * T.colonnade.bay];
// Is point [x, y, z] inside box [x0, y0, z0, x1, y1, z1]?
export const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[3] && p[1] >= b[1] && p[1] <= b[4] && p[2] >= b[2] && p[2] <= b[5];
