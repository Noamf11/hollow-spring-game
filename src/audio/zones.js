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
    // Sounds that run as long as something in the game says so. `when(flag, water)` reads the
    // saved progress (game.play.state.flag) and the water (water.fountain(id): is that pool's
    // fountain running).
    loops: [
      { id: 'pour', sound: 'pour', pos: [-3.2, -0.34, -12.98], water: 'greatPool', fadeOut: 3,
        when: (flag) => flag('greatHall.valveOpen') && !flag('greatHall.poolFull') },
      { id: 'fountain', sound: 'trickle', bus: 'ambience', pos: [0, 1.1, -18.95], fadeOut: 2,   // the warm spring's fountain, at the far end
        when: (flag, water) => water.fountain('hotBasin') },
    ],
  },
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
