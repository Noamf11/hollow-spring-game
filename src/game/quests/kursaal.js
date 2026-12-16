// The Kursaal's missions and side quests (the format is explained at the top of
// src/game/quests.js). Pure data.
//
// The flags are set by src/world/zones/kursaal.play.js; their names are written out once, in
// src/game/kursaal.js (KURSAAL.flags), and used from there:
//   kursaal.fuseFitted    the fuse from the stage manager's desk is in the fuse cabinet
//   kursaal.lightsOn      the main switch is on: the stage work lights (lamp group workLights),
//                         and with them the power for the curtain winch
//   kursaal.winchWound    how far the curtain has been wound up, 0..1 (true as soon as it moved)
//   kursaal.curtainUp     the fire curtain is all the way up (the winch reached the top)
//   kursaal.organPlayed   the one key of the organ console has been played
//   kursaal.breachFound   the diver's lamp has seen the hole in the orchestra pit's floor
//   kursaal.station1.set  air station 3 is set up, inside the west stalls door (KURSAAL.station)
//   kursaal.score1, kursaal.score2   the score pages were picked up (the flag has the page's id)
//   deep.entered          the diver has gone down through the breach (src/world/zones/deep.story.js)
// The finds (src/game/finds.js) set their own flags. The first two quests are the story's missions
// (docs/dive.md; their order is src/game/story/chain.js); the stage, the score and the tokens are
// side quests. Tokens: 'kursaal.t1' .. 'kursaal.t8', zone 'kursaal'; the journal counts them per zone.
import { KURSAAL } from '../kursaal.js';
import { KURSAAL as FINDS, sentIds, BASKETS } from '../finds.js';
import { station } from '../story/flags.js';

const Z = 'kursaal', F = KURSAAL.flags;
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });

// Places named by the steps and hints (world coordinates, metres; see kursaal.play.js)
export const PLACES = {
  steps: at(0, 0.05, -63.0),                 // the portico, at the top of the steps from the square
  stallsDoor: at(-8, 0, -86.5),              // the west door from the foyer into the stalls
  station: at(...KURSAAL.station.pos),       // air station 3, just inside it
  stageRight: at(-5.6, 0.6, -113.6),         // where you climb onto the stage from the rostra
  smBox: at(-12, 1.8, -114.8),               // the stage manager's box, at stage right (west)
  fuse: at(-10.92, 1.48, -115.42),           // on his desk, under the window
  cabinet: at(-13.2, 2.42, -115.08),         // the fuse cabinet and the main switch on its west wall
  winch: at(-8.85, 1.3, -114.3),             // on the stage, just east of the box, against the arch wall
  organ: at(7.2, 1.4, -122.6),               // the console, stage left (east)
  pit: at(-1.6, -4.2, -110.45),              // the floor of the orchestra pit (the first score page)
  breach: at(...KURSAAL.breach.pos),         // the hole in the pit floor
  stageBoxes: at(10.7, 10, -109.4),          // the upper stage box on the east side, its curtain torn away
};

const pages = KURSAAL.pages;

export const quests = [
  {
    id: 'kursaal.finds', zone: Z, order: 4, title: 'The Kursaal',
    about: 'The flooded stalls and the orchestra pit hold the awards and the instruments the company wants: the silver baton, a violin, the Golden Lyre and a gilded mask. The first wrong things happen here.',
    steps: [
      { id: 'station', text: 'Set up air station 3 inside the stalls', done: 'Air station 3 is up.',
        when: station(3), target: PLACES.station,
        hints: [
          { after: 0, text: 'The Kursaal is the building with columns at the north end of the square. Go up its steps and through the foyer to the stalls doors.', target: PLACES.steps },
          { after: 90, text: 'The station’s mark is just inside the west stalls door, where the water begins.', target: PLACES.station },
        ] },
      { id: 'find', text: 'Find the four valuables on the company’s list', done: 'You have all four.',
        when: { count: FINDS }, progress: { count: FINDS },
        hints: [
          { after: 0, text: 'The baton and the violin lie in the orchestra pit; the Lyre on the stage behind the fire curtain; the mask in a stage box.' },
          { after: 300, text: 'The pit is just in front of the stage, below the stalls.', target: PLACES.pit },
        ] },
      { id: 'send', text: 'Send them up in the salvage basket', done: 'The company has them. The radio goes quiet a moment too long.',
        when: { count: sentIds(FINDS) }, progress: { count: sentIds(FINDS) }, target: BASKETS.kursaal.at,
        hints: [{ after: 0, text: 'The basket floats by the air station, inside the west stalls door.', target: BASKETS.kursaal.at }] },
    ],
  },
  {
    id: 'kursaal.breach', zone: Z, order: 5, title: 'The breach',
    about: 'Something is wrong with the pit floor. There is a hole in it, as wide as a door, and the water goes down. Dutoit says the pay doubles below.',
    steps: [
      { id: 'see', text: 'Look at the orchestra pit floor with your lamp', done: 'The floor is broken through. A breach drops into the dark.',
        when: F.breachFound, target: PLACES.breach,
        hints: [{ after: 0, text: 'The pit lies in front of the stage. Dive to the bottom and shine your lamp across it.', target: PLACES.breach }] },
      { id: 'descend', text: 'Dive down through the breach', done: 'You go down into a city that was never on any map.',
        when: 'deep.entered', target: PLACES.breach,
        hints: [
          { after: 0, text: 'Swim down to the bottom of the pit, right over the hole: the water pulls you through. Take a breath at the station first.', target: PLACES.breach },
          { after: 90, text: 'Air station 3 is inside the west stalls door; the pit is in front of the stage. Sink all the way down over the dark hole.', target: PLACES.breach },
        ] },
    ],
  },
  // ---- the Kursaal's side quests (outside the chain) ----------------------------------------
  {
    id: 'kursaal.curtain', zone: Z, order: 1, title: 'The stage lights',
    about: 'On 23 March 1979 the spring broke into the Kursaal during the second half. The fire curtain came half down, and the stage has been dark ever since.',
    start: { visited: Z },
    steps: [
      { id: 'fuse', text: 'Find the stage fuse and fit it in the fuse cabinet', done: 'The fuse snaps into its clips.',
        when: F.fuseFitted, target: PLACES.smBox,
        hints: [
          { after: 0, text: 'The stage is dark. Its power was run from the stage manager’s box.' },
          { after: 150, text: 'The stage manager’s box is at stage right, on the west side of the stage. Swim across the stalls to the rostra by the pit and climb up at the stage lip.', target: PLACES.stageRight },
          { after: 360, text: 'The fuse lies on the stage manager’s desk, under his window. The cabinet is on the wall opposite.', target: PLACES.fuse },
        ] },
      { id: 'workLights', text: 'Switch on the stage work lights', done: 'The work lights are on, and the curtain winch has power.',
        when: F.lightsOn, target: PLACES.cabinet,
        hints: [{ after: 0, text: 'The main switch is the big lever beside the fuse cabinet.' }] },
      { id: 'winch', text: 'Wind up the fire curtain: hold E on the winch', done: 'The winch turns. The fire curtain begins to rise.',
        when: F.winchWound, target: PLACES.winch,
        hints: [{ after: 0, text: 'The winch stands on the stage just outside the stage manager’s box, against the back of the proscenium wall. Hold E to run its motor.' }] },
      { id: 'curtain', text: 'Raise the fire curtain all the way', done: 'The fire curtain is up. The organ stands in the light.',
        when: F.curtainUp, target: PLACES.winch,
        hints: [{ after: 0, text: 'Let go of the winch and its pawl holds the curtain where it is. Hold E again to wind it the rest of the way.' }] },
      { id: 'organ', text: 'Try the organ console', done: 'One low note fills the hall, and goes on after you let go.',
        when: F.organPlayed, target: PLACES.organ,
        hints: [{ after: 0, text: 'The organ’s console stands at stage left, on the east side of the stage.' }] },
    ],
  },
  {
    id: 'kursaal.score', zone: Z, order: 2, title: 'The lost score',
    about: 'The orchestra left its music where it fell. Two pages of the last night’s score are somewhere in the hall.',
    start: { any: [{ visited: Z }, ...pages] },
    steps: [
      { id: 'pages', text: 'Find the pages of the last night’s score', done: 'Both score pages are in your journal.',
        when: { count: pages, min: 2 }, progress: { count: pages }, target: PLACES.pit,
        hints: [
          { after: 0, text: 'Sheet music drifted everywhere when the water came in. The first page sank into the orchestra pit with the musicians’ music.', target: PLACES.pit },
          { after: 300, text: 'Another page blew up into a stage box: the upper one on the east side, whose curtain has torn away.', target: PLACES.stageBoxes },
        ] },
    ],
  },
  {
    id: 'kursaal.tokens', zone: Z, order: 3, title: 'Brass tokens of the Kursaal',
    about: 'The Kursaal took the same brass tokens as the baths. Eight are hidden here.',
    start: { visited: Z },
    steps: [
      { id: 'all', text: 'Find the brass tokens', done: 'Every brass token in the Kursaal is found.',
        when: { tokens: Z, min: 'all' }, progress: { tokens: Z },
        hints: [
          { after: 0, text: 'Look high and low: one is on the grid above the stage, one at the bottom of the orchestra pit, one in a stage box.' },
        ] },
    ],
  },
];

export const notes = [
  { id: pages[0], zone: Z, kind: 'score', title: 'Score, page 1',
    text: 'The opening of an old piece for organ and orchestra. Pencilled in the margin: “Bar 12: wait for the organ.”' },
  { id: pages[1], zone: Z, kind: 'score', title: 'Score, page 2',
    text: 'The water has lifted the ink into clouds. One line is still clear, a single low note held for four bars. Below it, newer: “It does not stop when you stop.”' },
];
