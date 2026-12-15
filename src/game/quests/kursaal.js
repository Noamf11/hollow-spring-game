// The Kursaal's quests and score pages, from docs/kursaal.md "What to do in P1" (the format is
// explained at the top of src/game/quests.js). Pure data.
//
// FLAGS the Kursaal's play file (src/world/zones/kursaal.play.js, still to be built) must set,
// with play.state.setFlag(id, true). These names are the contract; change them here and there
// together.
//   kursaal.fuse          the fuse from the stage manager's box is fitted in the stage board
//   kursaal.workLights    the stage work lights are switched on (the lamps layer; this also
//                         powers the curtain winch)
//   kursaal.winch         the curtain winch has been turned all the way (hold E)
//   kursaal.fireCurtain   the fire curtain has finished rising (like greatHall.poolFull: set when
//                         the movement ends, not when it starts)
//   kursaal.organKey      the one key of the organ console has been played
//   kursaal.scorePage1    the first score page was picked up (it lies in the orchestra pit)
//   kursaal.scorePage2    the second score page was picked up
// Tokens: play.token({ id: 'kursaal.t1' .. 'kursaal.t8', zone: 'kursaal', ... }); the journal
// counts them per zone, eight in all.
// 'visited kursaal' is set by the game itself the first time the player stands in the zone.
import { K } from '../../world/zones/kursaal.layout.js';

const Z = 'kursaal';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });
const sm = K.stageManager, pit = K.auditorium.pit, st = K.stage;

export const PLACES = {
  smBox: at((sm.x0 + sm.x1) / 2, st.y + 1.2, (sm.z0 + sm.z1) / 2),                 // stage right (west)
  stageRight: at(st.x0 + 1.5, st.y, st.z1 - 1.5),
  winch: at(st.x0 + 0.8, st.y + 1, st.z1 - 0.6),                                   // in the wings beside the proscenium
  organ: at(st.x1 - 2.5, st.y + 1, st.z0 + 2.5),                                   // the console, stage left (east)
  pit: at((pit.x0 + pit.x1) / 2, pit.floor, (pit.z0 + pit.z1) / 2),
};

const pages = ['kursaal.scorePage1', 'kursaal.scorePage2'];

export const quests = [
  {
    id: 'kursaal.curtain', zone: Z, order: 1, title: 'The last concert',
    about: 'On 23 March 1979 the spring broke into the Kursaal during the second half. The fire curtain came half down, and the stage has been dark ever since.',
    start: { visited: Z },
    steps: [
      { id: 'fuse', text: 'Find the stage fuse and fit it in the stage manager’s board', done: 'The fuse is in. The board hums.',
        when: 'kursaal.fuse', target: PLACES.smBox,
        hints: [
          { after: 0, text: 'The stage is dark. Its power was run from the stage manager’s box.' },
          { after: 150, text: 'The stage manager’s box is at stage right, on the west side of the stage. Swim across the stalls and climb up at the stage lip.', target: PLACES.stageRight },
          { after: 360, text: 'The fuse is in the stage manager’s box, just behind the proscenium on the west side.', target: PLACES.smBox },
        ] },
      { id: 'workLights', text: 'Switch on the stage work lights', done: 'The work lights are on, and the curtain winch has power.',
        when: 'kursaal.workLights', target: PLACES.smBox,
        hints: [{ after: 0, text: 'The switches are on the stage manager’s board, next to the fuse.' }] },
      { id: 'winch', text: 'Turn the curtain winch: hold E', done: 'The winch turns. The fire curtain begins to rise.',
        when: 'kursaal.winch', target: PLACES.winch,
        hints: [{ after: 0, text: 'The winch stands in the wings beside the proscenium. Hold E to turn it.' }] },
      { id: 'curtain', text: 'Raise the fire curtain', done: 'The fire curtain is up. The organ stands in the light.',
        when: 'kursaal.fireCurtain',
        hints: [{ after: 0, text: 'Give the curtain a moment; it is heavy.' }] },
      { id: 'organ', text: 'Play the organ console', done: 'One low note fills the hall.',
        when: 'kursaal.organKey', target: PLACES.organ,
        hints: [{ after: 0, text: 'The organ’s console stands at stage left, on the east side.' }] },
    ],
  },
  {
    id: 'kursaal.score', zone: Z, order: 2, title: 'The lost score',
    about: 'The orchestra left its music where it fell. Two pages of the last night’s score are somewhere in the hall.',
    start: { any: [{ visited: Z }, ...pages] },
    steps: [
      { id: 'pages', text: 'Find the pages of the last night’s score', done: 'Both score pages are in your journal.',
        when: { count: pages, min: 2 }, progress: { count: pages },
        hints: [
          { after: 0, text: 'Sheet music drifted everywhere when the water came in.' },
          { after: 300, text: 'The first page sank into the orchestra pit with the musicians’ music.', target: PLACES.pit },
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
  { id: 'kursaal.scorePage1', zone: Z, kind: 'score', title: 'Score, page 1',
    text: 'The opening of an unfinished piece for organ and orchestra. Pencilled in the margin: “Bar 12: wait for the organ.”' },
  { id: 'kursaal.scorePage2', zone: Z, kind: 'score', title: 'Score, page 2',
    text: 'The water has lifted the ink into clouds. One line is still clear, a single low note held for four bars.' },
];
