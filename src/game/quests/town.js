// The town square and street's missions and score pages (the format is explained at the top of
// src/game/quests.js; the story and the order are in docs/story.md and src/game/story/chain.js).
// Pure data.
//
// The town is not built yet (P2). Its positions below are TO PLACE: metres from the town zone's
// origin, taken here as the middle of the square at the foot of the bandstand, on the paving
// (+x east, +z south, as everywhere). The town builder moves each one onto its landmark and keeps
// the names. The flags the town must set (src/game/story/flags.js, docs/story.md "The town"):
//   town.score3, town.score4      score pages picked up (Lucienne's back room; upstairs at Théo's)
//   town.buvetteOpen              the buvette's door unlocked (it opens once story.m09.key is set)
//   town.buvetteTap               the spring tap on the buvette's counter turned on
//   town.hatchOpen                the helper slid the hatch's bolt (helper vent target 'town.hatchVent')
// town.score5 is handed over by Inès (src/game/dialogue/town.js sets it); 'visited town' comes from
// the game itself.
const Z = 'town';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });

export const PLACES = {
  bandstand: at(0, 2.1, 0),              // the bandstand in the middle of the square (its floor 1.2 m up)
  lucienneShop: at(-14, 0.9, -4),        // Pianos Bressolier, west side of the square
  backRoom: at(-17, 0.9, -6),            // its back room, full of pianos and piano benches
  patisserie: at(14, 0.9, 3),            // Pâtisserie Lamourette, east side of the square
  patisserieUpstairs: at(16, 4.0, 5),    // the flat above it, up the outside stair at the back
  garage: at(-30, 0.9, 10),              // the Garage du Parc, down the street to the west
  buvette: at(9, 0.9, -12),              // the buvette: the round glass-and-iron spring pavilion
  buvetteTap: at(9, 1.0, -12.8),         // the brass spring tap on its marble counter
  hatchGrating: at(9.4, 0.2, -13.3),     // the loose iron grating at the foot of the counter
};
// Gaston sits on the Kursaal's portico, which the Kursaal builder has built (real coordinates).
const GASTON = { zone: 'kursaal', pos: [3.5, 0.9, -62.3] };
const POOL_NORTH = { zone: 'greatHall', pos: [-1.5, 0.9, -14.6] };
const LUCIENNE_HALL = { zone: 'greatHall', pos: [-3.2, 0.9, 20.4] };

const pages = ['town.score3', 'town.score4', 'town.score5'];

export const quests = [
  {
    id: 'town.square', zone: Z, order: 5, title: 'The man on the steps',
    about: 'Warm water runs into the great pool for the first time since 1979. Lucienne: “Go and stand at the north end of the pool. Blandine always said the water remembers.”',
    steps: [
      { id: 'echo', text: 'Stand at the north end of the pool and watch', done: 'Two people made of light argued by the valve. They were there in 1912.',
        when: 'greatHall.echo.tooHot', target: POOL_NORTH,
        hints: [{ after: 0, text: 'Something is gathering over the water at the north end of the pool, by the valve.', target: POOL_NORTH }] },
      { id: 'lucienne', text: 'Tell Lucienne what you saw', done: 'Lucienne calls them echoes. She sends you to Gaston.',
        when: 'story.m05.told', target: LUCIENNE_HALL,
        hints: [{ after: 0, text: 'Lucienne is still by the entrance.', target: LUCIENNE_HALL }] },
      { id: 'gaston', text: 'Find Gaston on the Kursaal steps, across the square', done: 'Gaston told you where he left the stage fuse.',
        when: 'story.m05.gaston', target: GASTON,
        hints: [
          { after: 0, text: 'Go out by the north door of the hall and cross the square. The Kursaal is the building with columns at the far end.', target: GASTON },
          { after: 150, text: 'Gaston sits at the top of the Kursaal’s steps, between the columns, facing the square.', target: GASTON },
        ] },
    ],
  },
  {
    id: 'town.pages', zone: Z, order: 8, title: 'The rest of the Sigh',
    about: 'Gaston: “That’s not the symphony. That’s older. Taulade’s evening piece: the Sigh, the old folk called it. Lucienne will know. Her shop’s on the square.”',
    steps: [
      { id: 'lucienne', text: 'Show the score pages to Lucienne, at Pianos Bressolier', done: 'Lucienne knows the music: Taulade’s evening Sigh, from 1912.',
        when: 'story.m08.shown', target: PLACES.lucienneShop,
        hints: [{ after: 0, text: 'The piano shop is on the west side of the square: gold letters, a dusty upright piano in the window.', target: PLACES.lucienneShop }] },
      { id: 'pages', text: 'Find the three other pages of the Sigh in the town', done: 'All five pages of the Sigh are in your journal.',
        when: { count: pages, min: 3 }, progress: { count: pages },
        hints: [
          { after: 0, text: 'Lucienne’s back room, Théo’s pâtisserie and Inès on the bandstand each have a page.', target: PLACES.bandstand },
          { after: 240, text: 'In Lucienne’s back room, look inside the piano benches.', target: PLACES.backRoom },
          { after: 420, text: 'Théo’s page hangs framed above the oven upstairs. The stair is round the back of the pâtisserie.', target: PLACES.patisserieUpstairs },
        ] },
    ],
  },
  {
    id: 'town.buvette', zone: Z, order: 9, title: 'The spring pavilion',
    about: 'On the back of Inès’s page, in pencil: “Wind: from the engine under the stage. The way down: the buvette. — A. F.” Odette at the garage keeps the buvette’s key.',
    steps: [
      { id: 'odette', text: 'Ask Odette for the buvette’s key, at the Garage du Parc', done: 'Odette gave you the big brass key.',
        when: 'story.m09.key', target: PLACES.garage,
        hints: [{ after: 0, text: 'The Garage du Parc is down the street that leaves the square to the west. Look for the old petrol pump.', target: PLACES.garage }] },
      { id: 'door', text: 'Unlock the buvette, the glass pavilion in the square', done: 'The buvette’s door creaks open.',
        when: 'town.buvetteOpen', target: PLACES.buvette,
        hints: [{ after: 0, text: 'The buvette is the round glass-and-iron pavilion near the Kursaal steps, where spa guests once drank the warm water.', target: PLACES.buvette }] },
      { id: 'tap', text: 'Turn on the spring tap at the buvette’s counter', done: 'Warm water runs from the brass tap.',
        when: 'town.buvetteTap', target: PLACES.buvetteTap,
        hints: [{ after: 0, text: 'The brass tap stands on the marble counter in the middle of the pavilion. Hold E to turn it.', target: PLACES.buvetteTap }] },
      { id: 'echo', text: 'Watch the light at the counter', done: 'Adèle left the grating loose on purpose.',
        when: 'town.echo.hatch', target: PLACES.buvetteTap,
        hints: [{ after: 0, text: 'Stay near the counter. The water is running again; something here may remember.', target: PLACES.buvetteTap }] },
      { id: 'hatch', text: 'Send the helper through the grating under the counter to slide the hatch’s bolt', done: 'A bolt scrapes below. The hatch in the floor lifts.',
        when: 'town.hatchOpen', target: PLACES.hatchGrating,
        hints: [
          { after: 0, text: 'The grating at the foot of the counter is loose. Look at it and press Q.', target: PLACES.hatchGrating },
          { after: 120, text: 'Stand beside the counter, look down at the iron grating at its foot, and press Q. The helper will do the rest.', target: PLACES.hatchGrating },
        ] },
    ],
  },
];

export const notes = [
  { id: 'town.score3', zone: Z, kind: 'score', title: 'Score, page 3',
    text: 'The orchestra hums under a slow organ line. At the top, in Taulade’s hand: “Every evening at dusk. Never faster.” Below the stave, the registration: Bourdon 16 and Flûte douce 8, nothing else.' },
  { id: 'town.score4', zone: Z, kind: 'score', title: 'Score, page 4',
    text: 'Kept behind glass above an oven for decades: the paper is crisp and smells faintly of sugar. The melody climbs five notes and falls back again, like a breath taken and let go.' },
  { id: 'town.score5', zone: Z, kind: 'score', title: 'Score, page 5',
    text: 'The end of the piece. The orchestra falls silent and the organ breathes out: one low note, marked “four bars, not three”. On the back, in pencil: “Wind: from the engine under the stage. The way down: the buvette. — A. F.”' },
];
