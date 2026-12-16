// The town square and street's missions and score pages (the format is explained at the top of
// src/game/quests.js; the story and the order are in docs/story.md and src/game/story/chain.js).
// Pure data.
//
// Positions are world coordinates (metres; +x east, +z south), from src/world/zones/town.layout.js.
// The flags the town sets (src/game/story/flags.js, docs/story.md "The town"; town.play.js sets them):
//   town.score3, town.score4      score pages picked up (Lucienne's back room; upstairs at Théo's)
//   town.buvetteOpen              the buvette's door unlocked (it opens once story.m09.key is set)
//   town.buvetteTap               the spring tap on the buvette's counter turned on
//   town.hatchOpen                the helper slid the hatch's bolt (helper vent target 'town.hatchVent')
// town.score5 is handed over by Inès (src/game/dialogue/town.js sets it); 'visited town' comes from
// the game itself. The two side quests at the end (the hotel, the tokens) are P2's own, outside
// the story's chain.
const Z = 'town';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });

export const PLACES = {
  bandstand: at(0, 1.2, -41),              // the bandstand in the middle of the square (its floor 1.2 m up)
  lucienneShop: at(-35.4, 0.0, -41.8),     // the door of Pianos Bressolier, in the colonnade (west side)
  backRoom: at(-42.8, 0.0, -40.0),         // its back room: the third piano bench
  patisserie: at(34.4, 0.0, -38.5),        // the door of Pâtisserie Lamourette, east side of the square
  patisserieUpstairs: at(41.6, 5.2, -38.0),  // the kitchen above it: the frame over the range
  backStair: at(42.5, 0.0, -35.7),         // the foot of its outside stair, in the yard
  garage: at(-48.5, 0.0, -34.3),           // Odette by the petrol pump of the Garage du Parc, Rue du Parc
  buvette: at(13, 0.4, -42.4),             // the buvette's door: the round glass-and-iron spring pavilion
  buvetteTap: at(13, 0.83, -46.85),        // the brass spring tap on its marble counter
  hatchGrating: at(13.35, -0.4, -47.05),   // the loose grating at the foot of the counter
  scaffold: at(-31.1, 0.0, -48),           // the scaffold in front of the café: the way onto the roofs
  hotelDoor: { zone: 'street', pos: [-18, 0.3, 48.0] },   // the hotel's front door, on Rue Tiède
};
// Gaston sits on the Kursaal's portico, which the Kursaal builder has built (real coordinates).
const GASTON = { zone: 'kursaal', pos: [3.5, 0.9, -62.3] };
const POOL_NORTH = { zone: 'greatHall', pos: [-1.5, 0.9, -14.6] };
const LUCIENNE_HALL = { zone: 'greatHall', pos: [-3.2, 0.9, 20.4] };

const pages = ['town.score3', 'town.score4', 'town.score5'];
// the hotel's side quest: places on the rooftop route and in the hotel (world coordinates)
const HOTEL = {
  scaffold: { zone: 'town', pos: [-31.1, -0.9, -48] },
  bridge: { zone: 'street', pos: [-20.85, 6.85, 40.5] },
  bridgeDoor: { zone: 'hotel', pos: [-19.5, 4.4, 49.4] },
  drum: { zone: 'hotel', pos: [-18, -0.6, 49.6] },
  lodge: { zone: 'hotel', pos: [-29.0, 0.2, 51.0] },
};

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
          { after: 420, text: 'Théo’s page hangs framed above the oven upstairs. The stair is round the back of the pâtisserie, through the yard gate; its first steps are broken.', target: PLACES.backStair },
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
  // ---- P2's side quests (outside the chain) -------------------------------------------------
  {
    id: 'town.hotel', zone: Z, order: 2, title: 'The Hôtel des Cures',
    about: 'The hotel on Rue Tiède is bolted from inside. The baths’ old laundry bridge led into its first floor.',
    start: { any: ['town.mission.hotel', 'hotel.triedDoor', { visited: 'baths' }] },
    steps: [
      { id: 'roofs', text: 'Climb onto the roofs: the scaffold in front of the café is the way up', done: 'You are on the baths’ roofs.',
        when: { visited: 'baths' }, target: PLACES.scaffold,
        hints: [{ after: 0, text: 'The scaffold at the café’s end of the colonnade still reaches its roof.', target: PLACES.scaffold }] },
      { id: 'inside', text: 'Get into the hotel over the laundry bridge', done: 'You dropped into the hotel through the bridge.',
        when: { visited: 'hotel' },
        hints: [{ after: 0, text: 'Cross the baths’ roofs to the south; the footbridge has a hatch in its roof.' }] },
      { id: 'door', text: 'Open the front door from inside', done: 'The hotel’s front door is open onto the street.',
        when: 'hotel.frontDoorOpen', target: PLACES.hotelDoor,
        hints: [{ after: 0, text: 'Something is jammed in the revolving door, and there is a bolt in the floor.', target: PLACES.hotelDoor }] },
      { id: 'register', text: 'Read the porter’s register', done: 'The last page of the register: March 1979.',
        when: 'hotel.note.register',
        hints: [{ after: 0, text: 'The porter’s lodge is the glazed booth just inside the entrance.' }] },
    ],
  },
  {
    id: 'town.tokens', zone: Z, order: 3, title: 'Brass tokens of the town',
    about: 'More bath tokens, stamped with the spring: eight of them scattered over the square, the roofs, the street and the hotel.',
    steps: [
      { id: 'all', text: 'Find the town’s brass tokens', done: 'Every brass token in the town is found.',
        when: { tokens: Z, min: 'all' }, progress: { tokens: Z },
        hints: [
          { after: 0, text: 'Some are on the square, some up on the roofs, one under water in the street.' },
          { after: 420, text: 'Look on the stranded tram’s roof, among the fountain’s coins, in a spa cup at the buvette, on the roofs’ high points and in the hotel’s lift.' },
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
  { id: 'town.note.tramSheet', zone: Z, kind: 'note', title: 'The driver’s duty sheet, car 12',
    text: 'Tramways municipaux. Friday 23 March 1979, concert service: wait at the Kursaal terminus, leave 22 h 15 with the audience. Under it, in pencil, pressed hard: “21 h 47 courant coupé.” The power was cut.' },
  { id: 'town.note.closure', zone: Z, kind: 'note', title: 'A notice on the column',
    text: 'By order of the mayor, 26 March 1979: the Kursaal, the baths and the Place du Kursaal are closed to the public until further notice. Fermeture provisoire. Under it, newer, a torn bill for a concert that never came.' },
  { id: 'hotel.note.register', zone: 'hotel', kind: 'note', title: 'The porter’s register',
    text: 'Open at the last page. Departures, 24 to 31 March 1979, room after room, in a hurry. Across the foot of the page, in red: “Fermeture provisoire.” The keys, says a card on the board, went to the Garage du Parc.' },
  { id: 'hotel.note.photo', zone: 'hotel', kind: 'note', title: 'Opening night, 21 September 1912',
    text: 'The hotel’s guests on the Kursaal’s steps, in their best. At the edge of the picture a young woman in a long coat holds a roll of plans under her arm, not looking at the camera.' },
];
