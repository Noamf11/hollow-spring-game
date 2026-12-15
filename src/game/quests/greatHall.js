// The Great Hall's quests and notes (the format is explained at the top of src/game/quests.js).
// Pure data. The flags come from src/world/zones/greatHall.play.js:
//   greatHall.wheelFitted, greatHall.valveOpen, greatHall.poolFull, greatHall.lampsOn,
//   greatHall.pumpVent (the helper went through the grille under the dais and opened the latch),
//   greatHall.note.pumpLog (the note it pushed out has been read), tokens greatHall.t1..t8;
// and from src/play/systems.js: helper.awake (the helper robot has been woken with Q).
// The story (docs/story.md) adds: story.m01.met (Lucienne's first talk, src/game/dialogue/greatHall.js
// sets it) and the note greatHall.note.letter (Blandine's letter: the same talk hands it to the journal).
// The missions here are the first four of the story's chain (src/game/story/chain.js decides when
// each starts); greatHall.tokens is a side quest, open from the start.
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
  lucienne: at(-3.2, 0.9, 20.4),        // Lucienne, waiting beside the entrance (src/game/dialogue/greatHall.js)
  entrance: at(0, 1.2, 19.6),           // just inside the south door
  poolNorth: at(-1.5, 0.9, -14.6),      // the deck between the pool and the dais, where the first echo plays
};

export const quests = [
  {
    id: 'greatHall.arrival', zone: Z, order: 1, title: 'Blandine’s key',
    about: 'Your grandmother Blandine kept the key to these baths for 47 years. She sent you with it, and with a letter. Her old friend Lucienne said she would wait inside.',
    steps: [
      { id: 'lucienne', text: 'Talk to Lucienne, by the entrance', done: 'Lucienne knows you are here. Blandine’s letter is in your journal.',
        when: 'story.m01.met', target: PLACES.lucienne,
        hints: [{ after: 0, text: 'An old woman with a bag waits just inside the south door, to your left. Walk up to her and press E.', target: PLACES.lucienne }] },
    ],
  },
  {
    id: 'greatHall.water', zone: Z, order: 4, title: 'Warm water',
    about: 'The great pool has stood low and green since the baths closed. The spring under the hall still runs warm. Marcel’s log says where he put the handwheel.',
    steps: [
      { id: 'wheel', text: 'Find the inlet valve’s missing handwheel and fit it', done: 'The red handwheel is back on the inlet valve.',
        when: 'greatHall.wheelFitted', target: PLACES.valve,
        hints: [
          { after: 0, text: 'The inlet valve stands at the north end of the pool, but its handwheel is gone. It must still be somewhere in the hall.', target: PLACES.valve },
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
    about: 'Lucienne: “First, light. It’s dark as a cellar in here. The switch is by the door; electricians loved doors.” The lamps have hung dark since 1979.',
    steps: [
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
    about: 'Lucienne: “That brass fellow by the door is Bouchon. Odette’s father built him in 1958, to crawl the pipes. Press Q; he still answers.”',
    steps: [
      { id: 'wake', text: 'Wake the helper: press Q', done: 'The helper is awake. It follows you, and goes where you send it.',
        when: 'helper.awake', target: PLACES.helperRest,
        hints: [{ after: 0, text: 'It rests on the floor beside the entrance. Press Q to call it.', target: PLACES.helperRest }] },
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
    id: 'greatHall.tokens', zone: Z, order: 5, title: 'Brass tokens',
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
  { id: 'greatHall.note.letter', zone: Z, kind: 'note', title: 'Blandine’s letter',
    text: 'My dear, here is the key to the baths. I never gave it back. Lucienne will meet you inside; she grumbles, but she knows everything. Listen to the water. It remembers more than people do. And if you ever get the old Kursaal organ breathing again, play the evening Sigh for me. Four bars on the low note. Don’t rush it. — your grandmother, Blandine' },
  { id: 'greatHall.note.pumpLog', zone: Z, kind: 'note', title: 'Pump room log, 23 March 1979',
    text: 'Spring running far too hot again, 61 degrees at the inlet. I took the handwheel off the inlet valve so nobody fills the great pool tonight, and put it up on the east gallery, on the north window sill. The Kursaal cellars took water this afternoon. They say the concert goes on all the same. — M. Tisserand, night attendant' },
];
