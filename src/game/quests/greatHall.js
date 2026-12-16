// The Great Hall's quests and notes (the format is explained at the top of src/game/quests.js).
// Pure data. The flags come from src/world/zones/greatHall.play.js:
//   greatHall.wheelFitted, greatHall.valveOpen, greatHall.poolFull, greatHall.lampsOn,
//   greatHall.pumpVent (the helper went through the grille under the dais and opened the latch),
//   greatHall.note.pumpLog (the note it pushed out has been read), tokens greatHall.t1..t8;
// and from src/play/systems.js: helper.awake (the helper robot has been woken with Q); air station 2
// is the dive's station 'greatHall.station1' (greatHall.play.js; its flag: station(2)).
// The story's two missions here (docs/dive.md; their order is src/game/story/chain.js) come first;
// the water, the helper and the tokens are side quests.
import { GREAT_HALL, sentIds, BASKETS, FIND } from '../finds.js';
import { station } from '../story/flags.js';
const Z = 'greatHall';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });

// Places named by several hints (world coordinates, metres; see greatHall.js and greatHall.play.js)
export const PLACES = {
  valve: at(-3.2, 0.9, -14.6),
  wheelSill: at(16.08, 5.96, -16.5),
  eastGallery: at(12.6, 5.0, -6.0),
  lampSwitch: at(-8.6, 1.38, 19.25),
  helperRest: at(2.6, 0.2, 15.9),
  pumpVent: at(8.5, 0.2, -17.7),
  entrance: at(0, 1.2, 19.6),           // just inside the south door
  station: at(6.8, 0, -9.6),            // air station 2, east of the pool's deep end
};
// The way in from the square, outside the hall (town.layout.js): the north door on the perron,
// opened for the diver once the van mission is done (src/world/zones/town.play.js).
const OUTSIDE = {
  northDoor: { zone: 'town', pos: [0, 0.45, -23.2] },        // the hall's north door, seen from the perron
};

export const quests = [
  {
    id: 'greatHall.finds', zone: Z, order: 5, title: 'The Great Hall',
    about: 'Shallow flooding, and the first finds. The company wants the swimming cup, a founders’ medal and the bronze nymph from the fountain. Carry each to the basket and send it up.',
    steps: [
      { id: 'station', text: 'Set up air station 2 by the deep end of the pool', done: 'Air station 2 is up.',
        when: station(2), target: PLACES.station,
        hints: [{ after: 0, text: 'The station’s mark is on the east side of the pool, near its deep north end. Hold E on it.', target: PLACES.station }] },
      { id: 'find', text: 'Find the three valuables on the company’s list', done: 'You have found all three.',
        when: { count: GREAT_HALL }, progress: { count: GREAT_HALL },
        hints: [
          { after: 0, text: 'Look at the company’s list in the journal: the cup, the medal, the nymph.' },
          { after: 240, text: 'The bronze nymph stands in the hot basin on the north dais. The cup lies at the bottom of the deep end.', target: FIND['find.greatHall.bronzeNymph'].lies },
        ] },
      { id: 'send', text: 'Put them in the salvage basket and send them up', done: 'The company has them. Dutoit sounds pleased.',
        when: { count: sentIds(GREAT_HALL) }, progress: { count: sentIds(GREAT_HALL) }, target: BASKETS.greatHall.at,
        hints: [{ after: 0, text: 'The salvage basket floats beside the air station. Put a find in it and press E to send it up.', target: BASKETS.greatHall.at }] },
    ],
  },
  {
    id: 'greatHall.water', zone: Z, order: 1, title: 'Warm water',
    about: 'The great pool has stood low and green since the baths closed. The spring under the hall still runs warm.',
    steps: [
      { id: 'wheel', text: 'Find the inlet valve’s missing handwheel and fit it', done: 'The red handwheel is back on the inlet valve.',
        when: 'greatHall.wheelFitted', target: PLACES.valve,
        hints: [
          { after: 0, text: 'The inlet valve stands at the north end of the pool, but its handwheel is gone. It must still be somewhere in the hall.' },
          { after: 150, text: 'Someone carried the red handwheel off. Look up: galleries run along both sides of the hall, and their stairs start at the south end of each aisle.', target: PLACES.eastGallery },
          { after: 360, text: 'The red handwheel lies on the sill of the northernmost window of the east gallery.', target: PLACES.wheelSill },
        ] },
      { id: 'valve', text: 'Open the inlet valve: hold E to turn the wheel', done: 'The inlet valve is open. Warm water runs again.',
        when: 'greatHall.valveOpen', target: PLACES.valve,
        hints: [{ after: 0, text: 'Stand at the valve and hold E until the wheel has turned all the way round.' }] },
      { id: 'full', text: 'Let the great pool fill', done: 'The great pool is full again.',
        when: 'greatHall.poolFull', target: at(0, 0, 0),
        hints: [{ after: 0, text: 'It takes a little while. Watch the water rise, or look for brass tokens meanwhile.' }] },
    ],
  },
  {
    id: 'greatHall.lamps', zone: Z, order: 2, title: 'Light in the hall',
    about: 'The first place on the company’s list is the Great Hall, the old baths’ swimming hall beside the square. It is dark below the surface. Its lamps have hung dark since 1979, and the wiring may still be good.',
    steps: [
      { id: 'in', text: 'Go into the Great Hall by its north door', done: 'You are inside the Great Hall.',
        when: { any: [{ visited: Z }, 'greatHall.lampsOn'] }, target: OUTSIDE.northDoor,
        hints: [
          { after: 0, text: 'The hall’s north door is on the perron, right behind the van. The company had its bolts drawn once your air station was up.', target: OUTSIDE.northDoor },
          { after: 120, text: 'Up the steps of the perron, between its two lamp posts, and through the double door.', target: OUTSIDE.northDoor },
        ] },
      { id: 'switch', text: 'Find the switch for the hall’s lamps', done: 'The lamps of the Great Hall are lit.',
        when: 'greatHall.lampsOn',
        hints: [
          { after: 0, text: 'Electricians liked to put the switch close to a door.', target: PLACES.entrance },
          { after: 90, text: 'Look at the columns just inside the entrance.', target: at(-6, 1.4, 18.5) },
          { after: 200, text: 'The switch box is on the first column on the west side, inside the entrance, at chest height.', target: PLACES.lampSwitch },
        ] },
    ],
  },
  {
    id: 'greatHall.helper', zone: Z, order: 3, title: 'The little helper',
    about: 'A brass maintenance automaton from the 1950s, left at its post by the entrance. It still answers a call.',
    steps: [
      { id: 'wake', text: 'Wake the helper: press Q', done: 'The helper is awake. It follows you, and goes where you send it.',
        when: 'helper.awake', target: PLACES.helperRest,
        hints: [{ after: 0, text: 'It rests on the floor beside the entrance. Press Q to call it.' }] },
      { id: 'vent', text: 'Send the helper through the grille under the dais: look at the grille and press Q', done: 'The helper went through the grille, and pushed something out.',
        when: 'greatHall.pumpVent',
        hints: [
          { after: 0, text: 'Some places are too small for you. The helper fits through grilles and low gaps.' },
          { after: 120, text: 'There is an iron grille low in the side of the north dais, facing the east aisle.', target: PLACES.pumpVent },
          { after: 300, text: 'Stand in the east aisle beside the dais, look at the grille at its foot, and press Q.', target: PLACES.pumpVent },
        ] },
      { id: 'note', text: 'Read what the helper pushed out of the grille', done: 'The pump log is in your journal.',
        when: 'greatHall.note.pumpLog', target: at(8.9, 0.1, -17.7),
        hints: [{ after: 0, text: 'A folded paper lies at the grille. Look at it and press E.' }] },
    ],
  },
  {
    id: 'greatHall.tokens', zone: Z, order: 4, title: 'Brass tokens',
    about: 'Bath tokens stamped with the spring. Eight of them are hidden in the Great Hall.',
    steps: [
      { id: 'all', text: 'Find the brass tokens', done: 'Every brass token in the Great Hall is found.',
        when: { tokens: Z, min: 'all' }, progress: { tokens: Z },
        hints: [
          { after: 0, text: 'Some lie in plain sight, some under water, one hangs high over the entrance.' },
          { after: 420, text: 'Look in the warm basin on the dais, on the gallery window sills, behind the palms, and at the deep end once the pool is full.' },
        ] },
    ],
  },
];

export const notes = [
  { id: 'greatHall.note.pumpLog', zone: Z, kind: 'note', title: 'Pump room log, 23 March 1979',
    text: 'Spring running far too hot again, 61 degrees at the inlet. I took the handwheel off the inlet valve so nobody fills the great pool tonight, and put it up on the east gallery, on the north window sill. The Kursaal cellars took water this afternoon. They say the concert goes on all the same. — the attendant on duty' },
];
