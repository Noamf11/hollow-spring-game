// What each zone sounds like: its room echo, its quiet background sounds, and sounds that belong to
// a place in it (water pouring from a spout). Positions are in the zone's world coordinates (m).
//
// A zone file may also carry its own `zone.sound = { ... }` with the same fields; it wins over
// this table. A zone found nowhere still gets an echo worked out from its walls (zone.bounds) and
// a faint room tone, so a new room is never dead silent.

export const ZONE_SOUND = {
  greatHall: {
    // The hall: 32 m wide, 44 m long, side walls 10 m high and a glass barrel vault rising to 14 m
    // over the nave. Stone floor, plaster walls with tiled wainscot, a big pool, lots of glass.
    acoustics: {
      bounds: [-16, 0, -22, 16, 14, 22],
      volume: 16500,                     // m³: the box minus what the vault's curve leaves out
      listener: [-3, 1.6, 5],            // a typical place to stand, for the first echoes
      faces: { x0: 'plaster', x1: 'plaster', y0: 'stone', y1: 'glass', z0: 'plaster', z1: 'plaster' },
      // Areas in m², added up from greatHall.js: floors and gallery slabs, columns, wainscot,
      // walls and aisle ceilings, the vault and windows, the water. Empty, a stone hall this big
      // would ring for about 10 seconds: grand for a minute, tiring for an hour. The 'soft'
      // area stands for the palms, loungers, curtains, leaves and the deep gallery bays, and
      // brings the ring to the 3.5 s the hall was designed around (checked by a unit test).
      surfaces: { stone: 2300, marble: 600, tile: 410, plaster: 1810, glass: 1020, water: 312, open: 40, soft: 1100 },
      scatter: [{ d: 6, gain: 0.35, side: -1 }, { d: 12, gain: 0.3, side: 1 }],   // the two rows of arcade columns
      preDelay: 0.022,
    },
    ambience: {
      roomTone: 1,
      // Water drips from a few leaks in the roof into the pool, each leak at its own slow pace,
      // and now and then a stray drop somewhere else.
      drips: { water: 'greatPool', leaks: 3, every: [4.5, 9], stray: [12, 28] },
      lapping: { water: 'greatPool', every: [3.5, 9] },        // the water touching the pool's rim
      wind: [[-4.5, 12.9, -7], [5.5, 12.5, 9.5]],               // broken panes in the vault
      vault: { x: [-8, 8], y: [12.2, 13.6], z: [-21, 21], every: [7, 19] },   // iron and glass ticking as it cools
      swifts: { every: [30, 80], x: 24, y: [11, 17], z: [-26, 26] },          // outside, beyond the side walls
      pigeon: { every: [60, 160], x: [-8, 8], y: [10.5, 12.6], z: [-20, 20] }, // somewhere up in the vault
    },
    // Sounds that run as long as something in the game says so. `when(flag, water, game)` reads
    // the saved progress (game.play.state.flag), the water (water.fountain(id): is that pool's
    // fountain running) and, for anything else, the game itself.
    loops: [
      { id: 'pour', sound: 'pour', pos: [-3.2, -0.34, -12.98], water: 'greatPool', fadeOut: 3,
        when: (flag) => flag('greatHall.valveOpen') && !flag('greatHall.poolFull') },
      { id: 'fountain', sound: 'trickle', bus: 'ambience', pos: [0, 1.1, -18.95], fadeOut: 2,   // the warm spring's fountain, at the far end
        when: (flag, water) => water.fountain('hotBasin') },
    ],
  },
};

// The Kursaal (docs/kursaal.md, "Sound"). Places from kursaal.layout.js and kursaal.hall.*.js.
const KURSAAL_ORGAN_PIPE = [0, 4.8, -126.9];        // the pipe front's low middle (the organ stands at z -127.85)
ZONE_SOUND.kursaal = {
  // The auditorium and the stage house behind it, one big coupled space: 24 x 26 m of house
  // rising to the laylight at 17 m, and the fly tower over the stage to 24 m. Plaster, wooden
  // boxes and stage, the iron of the fly galleries and the fire curtain, flooded stalls. The
  // 'soft' area is what is left of the seats in the circles and boxes, the drapes, and the old
  // painted cloths still hanging in the flies: it soaks up the highs more than the lows, so the
  // echo is long (about 2.4 s) and warm (the lows ring half as long again). Checked by a unit test.
  acoustics: {
    bounds: [-14, -2.2, -128, 14, 24, -87],
    volume: 17500,                     // m³: house about 9 800, stage house 9 800, less the circles and boxes
    listener: [-6, 0.6, -105],         // swimming down the west side of the stalls
    faces: { x0: 'plaster', x1: 'plaster', y0: 'water', y1: 'plaster', z0: 'plaster', z1: 'wood' },
    surfaces: { plaster: 2600, wood: 900, water: 620, iron: 420, glass: 70, open: 12, soft: 2000 },
    scatter: [{ d: 4, gain: 0.3, side: -1 }, { d: 4, gain: 0.3, side: 1 }, { d: 9, gain: 0.2, side: -1 }],   // box fronts and circle edges
    preDelay: 0.025,
  },
  // Smaller rooms inside the zone, each with its own echo while the listener stands in it
  // (box: [x0, y0, z0, x1, y1, z1]). Everywhere else hears the auditorium's.
  rooms: [
    { id: 'foyer', box: [-12, -1, -86, 12, 11.5, -72],
      // Marble and plaster, but panelled doors, the cloakroom and bar counters in wood, and wide
      // openings (the stair to the gallery, the doorways all round): a drier, brighter room
      // (about 1.6 s, the highs holding up better than in the auditorium).
      acoustics: { bounds: [-12, 0, -86, 12, 11, -72], volume: 3100, listener: [0, 1.6, -79],
        faces: { x0: 'plaster', x1: 'plaster', y0: 'marble', y1: 'plaster', z0: 'wood', z1: 'plaster' },
        surfaces: { marble: 340, stone: 120, plaster: 1050, glass: 60, wood: 800, open: 130, soft: 150 } } },
    { id: 'vestibule', box: [-7, -1, -72, 7, 7.5, -60],
      acoustics: { bounds: [-7, 0, -72, 7, 5, -61.75], volume: 720, listener: [0, 1.6, -69],
        faces: { x0: 'plaster', x1: 'plaster', y0: 'marble', y1: 'plaster', z0: 'wood', z1: 'open' },
        surfaces: { marble: 84, plaster: 290, stone: 60, wood: 60, open: 45, soft: 10 } } },
    { id: 'smBox', box: [-13.5, 0.5, -116, -10.5, 3.2, -113.6],
      // the stage manager's box: a small wooden booth, close and dry
      acoustics: { bounds: [-13.5, 0.6, -116, -10.5, 3.2, -113.6], volume: 18, listener: [-12, 2.2, -115],
        faces: { x0: 'wood', x1: 'wood', y0: 'wood', y1: 'plaster', z0: 'wood', z1: 'open' },
        surfaces: { wood: 36, plaster: 4, glass: 1.5, open: 1.7, soft: 3 } } },
  ],
  ambience: {
    roomTone: 1,
    // rain finds its way through the laylight and the roof into the flooded stalls
    drips: { water: 'stalls', leaks: 4, every: [3.5, 8], stray: [10, 24] },
    // the slow slap of the water against the stage front, across the proscenium opening
    lapping: { water: 'stalls', every: [4.5, 10], along: [[-6.4, -112.9], [6.4, -112.9]], sound: 'slap' },
    wind: [[-2.5, 16.8, -100], [3, 16.8, -97.5]],               // broken panes in the laylight
    vault: { x: [-4.5, 4.5], y: [16.6, 17.2], z: [-102, -96], every: [9, 24] },   // the laylight's iron frame ticking
    // pigeons live in the laylight and up in the fly tower; now and then one takes off, and they coo
    pigeon: { every: [45, 120], coo: [14, 38],
      places: [{ x: [-4.5, 4.5], y: [15.8, 17], z: [-102, -96] }, { x: [-12, 12], y: [18, 23], z: [-127, -115] }] },
  },
  loops: [
    // the radio on the stage manager's desk: always on, heard only close to the box
    { id: 'radio', sound: 'radio', bus: 'ambience', pos: [-10.85, 1.55, -115.5], wet: 0.3, falloff: { model: 'exponential', rolloff: 1.6 },
      when: () => true },
    { id: 'organPipe', sound: 'organPipe', bus: 'ambience', pos: KURSAAL_ORGAN_PIPE, fadeOut: 4,
      when: (flag) => flag('kursaal.curtainUp') },
    // the winch motor runs while E is held on it (game.play.holding)
    { id: 'winch', sound: 'winch', pos: [-8.85, 1.3, -114.3], fadeOut: 0.3,
      when: (flag, water, game) => !!(game && game.play && game.play.holding && game.play.holding.id === 'kursaal.winch') },
  ],
};

// Everything a zone needs, with defaults filled in.
export function zoneSound(zone) {
  const name = zone && zone.name;
  const own = (zone && zone.sound) || {}, table = ZONE_SOUND[name] || {};
  const s = Object.assign({ ambience: { roomTone: 0.6 }, loops: [] }, table, own);
  if (!s.acoustics) {
    const b = zone && zone.bounds;
    s.acoustics = b && b.min ? { bounds: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] } : {};
  }
  return s;
}
