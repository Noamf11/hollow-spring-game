// Flags the story reads that the ZONES set (with play.state.setFlag(id, true) in their .play.js
// files), zone by zone. docs/story.md says what each one means and where its thing stands; this
// list is the contract the zone builders work to, and tests/unit/story.test.js checks that every
// flag a mission, a townsperson or an echo waits for is either here or set by the story itself
// (a dialogue line's `set`, an echo's `set`, an echo's own id, or `seen:<node id>`).
//
// Flags the story sets itself all start with 'story.' (or are a note id a line hands you).

// The zones the story knows. 'visited' conditions and every townsperson and echo use these.
// (The finale is played in the Kursaal: its people and its echo stand there, zone 'kursaal'.)
export const ZONES = ['greatHall', 'kursaal', 'town', 'underworks', 'baths', 'street', 'hotel', 'bathsEntrance'];

export const PROVIDED = {
  // src/world/zones/greatHall.play.js (built)
  greatHall: [
    'greatHall.wheelFitted', 'greatHall.valveOpen', 'greatHall.poolFull', 'greatHall.lampsOn',
    'greatHall.pumpVent', 'greatHall.note.pumpLog',
  ],
  // src/play/systems.js and the helper robot (built)
  systems: ['helper.awake'],
  // The Kursaal (p1-kursaal): the story reads none of its flags directly, only whether its two
  // quests are complete ({ done: 'kursaal.curtain' }, { done: 'kursaal.score' }).
  kursaal: [],
  // The town square and street (P2, to build): see docs/story.md, "The town".
  town: [
    'town.score3',        // the score page in the back room of Pianos Bressolier was picked up
    'town.score4',        // the framed score page above the oven, upstairs at Pâtisserie Lamourette
    'town.buvetteOpen',   // the buvette's door was unlocked (it opens once 'story.m09.key' is set)
    'town.buvetteTap',    // the brass spring tap on the buvette's counter was turned on: water runs
    'town.hatchOpen',     // the helper slid the hatch's bolt from inside the grating: the hatch is open
    // P2's own (docs/town.md "Ids"): the door onto the square, the clock, the notes, the hotel loop
    'greatHall.northDoorOpen', 'town.hatchBolt', 'town.dusk', 'town.lampsOn', 'street.lampsOn',
    'town.note.tramSheet', 'town.note.closure', 'town.mission.hotel',
    'hotel.triedDoor', 'hotel.frontDoorOpen', 'hotel.note.register', 'hotel.note.photo',
  ],
  // Rue Tiède and the Hôtel des Cures (P2): the side quest town.hotel (docs/town.md).
  hotel: [
    'hotel.triedDoor',        // the hotel's revolving door was tried from the street (street.play.js)
    'hotel.frontDoorOpen',    // the cart was pulled out and the floor bolt drawn (hotel.play.js)
    'town.mission.hotel',     // a townsperson asked you to look into the hotel (for a later line)
    'hotel.note.register',    // the porter's register was read, in the lodge (hotel.play.js)
    'hotel.note.photo',       // the 1912 photograph above the reception desk was looked at
  ],
  // The underworks (P4, to build): see docs/story.md, "The underworks".
  underworks: [
    'underworks.lampsOn',        // the gallery's work lamps are on (the big 1912 switchboard)
    'underworks.note.logbook',   // Adèle Fontanieu's logbook was read, on the desk in her office
    'underworks.gateLion',       // the first sluice gate of the Long Drain is open
    'underworks.gateLyre',       // the second
    'underworks.gateSpring',     // the third
    'underworks.culvertLatch',   // the helper went up the culvert and lifted the Spring gate's latch
    'underworks.drainOpen',      // all three gates opened in the right order: the Long Drain runs
    'underworks.feedValve',      // the water engine's feed valve is open
    'underworks.enginePrimed',   // the engine was primed with its hand pump (hold E)
    'underworks.engineRunning',  // its brake was released and it runs: the organ has wind
  ],
  // The finale, in the Kursaal (P4, to build): see docs/story.md, "The finale".
  finale: [
    'finale.stops',       // the stops written on the Sigh's first page are drawn at the console
    'finale.sighPlayed',  // the Sigh was played: its melody, then the low note held four bars
    'finale.waterDown',   // the water in the stalls has gone down to the floor (set when it ends)
  ],
};

export const ZONE_FLAGS = new Set(Object.values(PROVIDED).flat());
