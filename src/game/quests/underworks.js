// The underworks' missions and notes (the format is explained at the top of src/game/quests.js; the
// story and the order are in docs/story.md and src/game/story/chain.js). Pure data.
//
// The underworks are not built yet (P4): Adèle Fontanieu's 1912 waterworks under the town, from the
// hatch in the buvette (in the square) north to the water engine under the Kursaal's stage. The
// positions below are TO PLACE: metres from the underworks zone's origin, taken here as the foot of
// the ladder under the buvette's hatch (+x east, +z south). The flags the underworks must set
// (src/game/story/flags.js, docs/story.md "The underworks"):
//   underworks.lampsOn                        the gallery's work lamps (a big 1912 switchboard)
//   underworks.note.logbook                   Adèle's logbook read, on the desk in her office
//   underworks.gateLion / gateLyre / gateSpring   each sluice gate of the Long Drain opened
//   underworks.culvertLatch                   the helper lifted the Spring gate's latch (helper vent
//                                             target 'underworks.culvert', its mouth beside the gate)
//   underworks.drainOpen                      the three gates were opened in the right order: Lion,
//                                             Lyre, Spring. Any other order chokes the channel (a
//                                             gurgle, the gates fall shut again); no harm, try again.
//   underworks.feedValve, underworks.enginePrimed (hold E), underworks.engineRunning
const Z = 'underworks';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });

export const PLACES = {
  ladder: at(0, 0.9, 0),                 // the foot of the ladder from the buvette's hatch
  switchboard: at(3, 1.4, -4),           // the 1912 switchboard of the work lamps, on the gallery wall
  office: at(-8, 0.9, -10),              // the door marked A. FONTANIEU, down the west passage
  logbook: at(-9, 1.0, -11.5),           // her logbook, open on the desk
  gates: at(0, 0.9, -30),                // the three sluice gates of the Long Drain, side by side
  gateLion: at(-4, 1.2, -30),            // downstream: a lion cast on its wheel
  gateLyre: at(0, 1.2, -31),             // a lyre
  gateSpring: at(4, 1.2, -32),           // upstream: a spring (wavy lines)
  culvert: at(5.2, 0.3, -32.5),          // the culvert mouth beside the Spring gate (helper only)
  engine: at(0, 0.9, -70),               // the water engine, under the Kursaal's stage
  feedValve: at(-2.2, 1.2, -68.5),       // the big red wheel on the pipe from the spring
  handPump: at(2.0, 1.0, -69),           // the long iron priming lever
  brake: at(0.8, 1.0, -72),              // the brake lever on the flywheel's side
};
const HATCH = { zone: 'town', pos: [9.0, 0.5, -12.9] };   // in the buvette's floor (town, to place)

const gates = ['underworks.gateLion', 'underworks.gateLyre', 'underworks.gateSpring'];

export const quests = [
  {
    id: 'underworks.descent', zone: Z, order: 10, title: 'Under the town',
    about: 'Odette: “Bouchon first, then you. I’ll be right behind you.” Under the buvette a ladder goes down into the dark, and warm air comes up.',
    steps: [
      { id: 'down', text: 'Climb down the hatch into the underworks', done: 'You are under the town.',
        when: { visited: Z }, target: HATCH,
        hints: [{ after: 0, text: 'The hatch is open in the buvette’s floor, beside the counter. Climb down the ladder.', target: HATCH }] },
      { id: 'lamps', text: 'Switch on the gallery’s work lamps', done: 'Bulb by bulb, the long gallery lights up.',
        when: 'underworks.lampsOn', target: PLACES.switchboard,
        hints: [
          { after: 0, text: 'People in 1912 liked big switches. Look along the gallery wall near the ladder.', target: PLACES.switchboard },
          { after: 120, text: 'The switchboard is a slate panel with brass levers, a few steps north of the ladder. Pull the big one.', target: PLACES.switchboard },
        ] },
      { id: 'office', text: 'Find the engineer’s office and read her logbook', done: 'Adèle Fontanieu’s logbook is in your journal.',
        when: 'underworks.note.logbook', target: PLACES.office,
        hints: [
          { after: 0, text: 'A door down the west passage has a name painted on it: A. FONTANIEU.', target: PLACES.office },
          { after: 180, text: 'The logbook lies open on her desk. Look at it and press E.', target: PLACES.logbook },
        ] },
    ],
  },
  {
    id: 'underworks.drain', zone: Z, order: 11, title: 'The Long Drain',
    about: 'Adèle’s logbook: “If the evening Sigh ever stops: first open the Long Drain. Then wake the engine under the stage. Then play.”',
    steps: [
      { id: 'find', text: 'Find the three sluice gates of the Long Drain', done: 'Three gates, and an echo that knew their order.',
        when: 'underworks.echo.gates', target: PLACES.gates,
        hints: [{ after: 0, text: 'Follow the channel north along the main gallery, toward the sound of falling water.', target: PLACES.gates }] },
      { id: 'latch', text: 'Free the Spring gate: something holds its wheel from the far side', done: 'The helper lifted the latch. The Spring gate’s wheel turns.',
        when: 'underworks.culvertLatch', target: PLACES.culvert,
        hints: [
          { after: 0, text: 'The culvert beside the Spring gate is far too small for you.' },
          { after: 120, text: 'Look at the culvert mouth beside the Spring gate and press Q: the helper fits.', target: PLACES.culvert },
        ] },
      { id: 'gates', text: 'Open the three gates in the order the foreman was told', done: 'The Long Drain roars. Forty-seven years of water head for the river.',
        when: 'underworks.drainOpen', target: PLACES.gates, progress: { count: gates },
        hints: [
          { after: 0, text: 'Each gate has a casting on its wheel: a lion, a lyre, a spring. Open them in the wrong order and the channel chokes; they fall shut, and you start again.' },
          { after: 240, text: 'Downstream to upstream, Adèle said: the Lion, then the Lyre, then the Spring.', target: PLACES.gateLion },
        ] },
    ],
  },
  {
    id: 'underworks.engine', zone: Z, order: 12, title: 'The water engine',
    about: 'Odette: “Hear that? Forty-seven years of water, going home to the river. Now the engine. It’s under the Kursaal’s stage, at the end of the gallery.”',
    steps: [
      { id: 'feed', text: 'Open the water engine’s feed valve', done: 'Spring water hisses into the engine’s cylinders.',
        when: 'underworks.feedValve', target: PLACES.feedValve,
        hints: [{ after: 0, text: 'The engine stands at the north end of the gallery, under the Kursaal’s stage. Its feed valve is the big red wheel on the pipe from the spring.', target: PLACES.feedValve }] },
      { id: 'prime', text: 'Prime the engine with its hand pump: hold E', done: 'The gauge needle stands up. The engine is primed.',
        when: 'underworks.enginePrimed', target: PLACES.handPump,
        hints: [{ after: 0, text: 'The hand pump is the long iron lever beside the engine. Hold E until the gauge needle stands up.', target: PLACES.handPump }] },
      { id: 'run', text: 'Release the brake and let the engine run', done: 'The flywheel turns. Above you, the organ takes a breath.',
        when: 'underworks.engineRunning', target: PLACES.brake,
        hints: [{ after: 0, text: 'The brake lever is on the flywheel’s side. Pull it, and stand back.', target: PLACES.brake }] },
    ],
  },
];

export const notes = [
  { id: 'underworks.note.logbook', zone: Z, kind: 'note', title: 'Adèle Fontanieu’s logbook, 20 September 1912',
    text: 'The Kursaal opens tomorrow. The engine runs sweet; Taulade has written the Sigh. Every evening the organ breathes for the spring, and the Long Drain takes the water to the river. M. Cazenave-Roul wants no word of drains in the brochures, so: whoever reads this, if the evening Sigh ever stops, first open the Long Drain. Then wake the engine under the stage. Then play. Four bars on the low note. — A. F.' },
];
