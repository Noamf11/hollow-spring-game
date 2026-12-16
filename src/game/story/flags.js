import { FINDS, sentFlag } from '../finds.js';
import { KURSAAL } from '../kursaal.js';
import { T } from '../../world/zones/town.layout.js';

// Flags the story reads that the ZONES set (with play.state.setFlag(id, true) in their play files),
// zone by zone. This list is the contract the zone builders work to, and
// tests/unit/story.test.js checks that every flag a mission, a townsperson or a radio line waits for
// is either here or set by the story itself (a dialogue line's `set`, `seen:<node id>`,
// `radio.<line id>`, or a find's flags from src/game/finds.js).
//
// Flags the story sets itself all start with 'story.' (or are a note id a line hands you).

// The zones the story knows. 'visited' conditions and every townsperson use these. The Deep's
// districts are zones `deep.<id>` (src/game/story/districts.js, from deep.layout.js).
export const ZONES = ['town', 'greatHall', 'kursaal', 'deep', 'street', 'hotel', 'baths', 'bathsEntrance'];

// The air stations, in the order the story sets them up (docs/dive.md: they are the checkpoints).
// Each is one of the dive's stations (src/play/dive.js): a zone registers it with
// game.dive.station({ id, ... }), and setting it up (hold E) sets the flag `<id>.set`.
export const STATIONS = [
  T.van.station1.id,          // 1 on the square, by the van's open doors (town.layout.js; town.play.js)
  'greatHall.station1',       // 2 the Great Hall, east of the pool's deep end (greatHall.play.js)
  KURSAAL.station.id,         // 3 the Kursaal, inside the west stalls door (kursaal.js; kursaal.play.js)
  'deep.station.arrival',     // 4 the Deep: the Arrival, at the foot of the shaft (deep.layout.js; deep.story.js)
  'deep.station.stage',       // 5 the Opera's stage, the way on north (and back)
  'deep.station.descent',     // 6 the head of the Descent to the backdrop cliffs, the deepest
];
// The flag that says air station n (1..6) is set up.
export const station = (n) => STATIONS[n - 1] + '.set';

export const PROVIDED = {
  // The square (town.play.js, town.shops.play.js): air station 1 by the van; the Great Hall's
  // north door (bolted on the hall's side); the square's things, notes and clock.
  town: [
    station(1), 'greatHall.northDoorOpen',
    'town.score3', 'town.score4', 'town.buvetteOpen', 'town.buvetteTap', 'town.hatchBolt', 'town.hatchOpen',
    'town.dusk', 'town.lampsOn', 'street.lampsOn', 'town.note.tramSheet', 'town.note.closure',
  ],
  // Rue Tiède and the Hôtel des Cures: the side quest town.hotel (docs/town.md).
  hotel: [
    'hotel.triedDoor',        // the hotel's revolving door was tried from the street (street.play.js)
    'hotel.frontDoorOpen',    // the cart was pulled out and the floor bolt drawn (hotel.play.js)
    'town.mission.hotel',     // someone asked you to look into the hotel
    'hotel.note.register',    // the porter's register was read, in the lodge (hotel.play.js)
    'hotel.note.photo',       // the 1912 photograph above the reception desk was looked at
  ],
  // src/world/zones/greatHall.play.js (built) and src/play/systems.js (the helper)
  greatHall: [
    'greatHall.wheelFitted', 'greatHall.valveOpen', 'greatHall.poolFull', 'greatHall.lampsOn',
    'greatHall.pumpVent', 'greatHall.note.pumpLog', 'helper.awake', station(2),
  ],
  // The Kursaal (src/world/zones/kursaal.play.js; its names are written out in src/game/kursaal.js):
  // the stage (fuse, lights, winch, curtain, organ), the two score pages, air station 3, and
  // kursaal.breachFound (the lamp has seen the hole in the orchestra pit's floor).
  kursaal: [...Object.values(KURSAAL.flags), ...KURSAAL.pages, station(3)],
  // The Deep (src/world/zones/deep.story.js): going down through the breach, air stations 4 to 6,
  // the last find waking the city, the Book's last page, and reaching the air again.
  deep: ['deep.entered', station(4), station(5), station(6), 'deep.cityAwake', 'deep.escaped', 'deep.note.book'],
};

// Every find sets its own flag when picked up and `.sent` when the basket sends it up.
PROVIDED.finds = FINDS.flatMap((f) => [f.id, sentFlag(f.id)]);

export const ZONE_FLAGS = new Set(Object.values(PROVIDED).flat());
