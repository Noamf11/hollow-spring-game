// The town square's mission: the van, the contact, the kit (docs/dive.md "The shape of the game"),
// and the town's side quests. Pure data; the format is explained at the top of src/game/quests.js.
//
// Positions are world coordinates (metres; +x east, +z south), from src/world/zones/town.layout.js.
// The flags the town sets (town.play.js):
//   town.station1.set   air station 1 is set up (hold E on the yellow cross by the van's open doors;
//                       src/game/story/flags.js station(1))
// The contact's talk sets story.contact.met and story.kit.taken (src/game/dialogue/town.js); the
// ending, at the van again, sets story.ending. 'visited <zone>' comes from the game itself.
// The two side quests at the end (the hotel, the tokens) are the town's own, outside the story's chain.
import { T } from '../../world/zones/town.layout.js';
import { station } from '../story/flags.js';

const Z = 'town';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });
const V = T.van, Y = T.y.street;

export const PLACES = {
  van: at((V.x0 + V.x1) / 2, Y, (V.z0 + V.z1) / 2),   // the company's van, parked west of the hall's perron
  station1: { zone: Z, pos: V.station1.pos.slice() },  // the yellow cross by its open back doors
  contact: at(-7.6, Y, -27.5),                          // Dutoit, leaning on the van's north side
  scaffold: at(-31.1, Y, -48),                          // the scaffold in front of the café: the way onto the roofs
  kursaalSteps: at(0, Y, -59.6),                        // the foot of the Kursaal's steps, north end of the square
  hotelDoor: { zone: 'street', pos: [-18, 0.3, 48.0] },   // the hotel's front door, on Rue Tiède
};

// the hotel's side quest: places on the rooftop route and in the hotel (world coordinates)
const HOTEL = {
  bridge: { zone: 'street', pos: [-20.85, 6.85, 40.5] },
  lodge: { zone: 'hotel', pos: [-29.0, 0.2, 51.0] },
};

export const quests = [
  {
    id: 'town.van', zone: Z, order: 1, title: 'The van in the square',
    about: 'A small, sketchy salvage company has hired you to bring valuables out of the flooded spa quarter of Aiguecreuse-les-Bains. Its man waits at a grey-green van in the square.',
    steps: [
      { id: 'met', text: 'Talk to the company’s man at the van', done: 'Dutoit has told you the job and the pay.',
        when: 'story.contact.met', target: PLACES.contact,
        hints: [{ after: 0, text: 'The van is parked beside the steps of the Great Hall. A nervous man leans on it.', target: PLACES.contact }] },
      { id: 'kit', text: 'Take the scuba kit from the back of the van', done: 'You are wearing the tank, mask, fins, lamp and radio.',
        when: 'story.kit.taken', target: PLACES.van,
        hints: [{ after: 0, text: 'Ask Dutoit for the kit. It is in the back of the van.', target: PLACES.contact }] },
      { id: 'station', text: 'Set up air station 1 by the van: hold E on the yellow cross', done: 'Air station 1 is up. You will wake here if the air runs out.',
        when: station(1), target: PLACES.station1,
        hints: [{ after: 0, text: 'Air stations are your checkpoints. The yellow cross is painted on the paving by the van’s open doors. Hold E on it.', target: PLACES.station1 }] },
    ],
  },
  // ---- the town's side quests (outside the chain) ------------------------------------------
  {
    id: 'town.hotel', zone: Z, order: 2, title: 'The Hôtel des Cures',
    about: 'The hotel on Rue Tiède is bolted from inside. The baths’ old laundry bridge led into its first floor.',
    start: { any: ['town.mission.hotel', 'hotel.triedDoor', { visited: 'baths' }] },
    steps: [
      { id: 'roofs', text: 'Climb onto the roofs: the scaffold in front of the café is the way up', done: 'You are on the baths’ roofs.',
        when: { visited: 'baths' }, target: PLACES.scaffold,
        hints: [{ after: 0, text: 'The scaffold at the café’s end of the colonnade still reaches its roof.', target: PLACES.scaffold }] },
      { id: 'inside', text: 'Get into the hotel over the laundry bridge', done: 'You dropped into the hotel through the bridge.',
        when: { visited: 'hotel' }, target: HOTEL.bridge,
        hints: [{ after: 0, text: 'Cross the baths’ roofs to the south; the footbridge has a hatch in its roof.', target: HOTEL.bridge }] },
      { id: 'door', text: 'Open the front door from inside', done: 'The hotel’s front door is open onto the street.',
        when: 'hotel.frontDoorOpen', target: PLACES.hotelDoor,
        hints: [{ after: 0, text: 'Something is jammed in the revolving door, and there is a bolt in the floor.', target: PLACES.hotelDoor }] },
      { id: 'register', text: 'Read the porter’s register', done: 'The last page of the register: March 1979.',
        when: 'hotel.note.register', target: HOTEL.lodge,
        hints: [{ after: 0, text: 'The porter’s lodge is the glazed booth just inside the entrance.', target: HOTEL.lodge }] },
    ],
  },
  {
    id: 'town.tokens', zone: Z, order: 3, title: 'Brass tokens of the town',
    about: 'More bath tokens, stamped with the spring: eight of them scattered over the square, the roofs, the street and the hotel.',
    start: { tokens: Z, min: 1 },          // (not on arriving: the square is where the story begins, and that moment is the van's)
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
  { id: 'town.note.contract', zone: Z, kind: 'note', title: 'The contract',
    text: 'Bring back valuables from the Great Hall, the Kursaal and what lies under it: trophies, awards, medals, instruments, stage props. Paid per find, in francs, on delivery. The company is not responsible for the diver. Signed, the diver. Countersigned, a smudge.' },
  // Old sheet music left in two of the square's shops (town.shops.play.js): nobody's mission now,
  // only what the town kept of the Kursaal's evenings.
  { id: 'town.score3', zone: Z, kind: 'score', title: 'Sheet music, from a piano bench',
    text: 'An organ part for an evening piece, the ink gone brown. At the top, in a careful hand: “Every evening at dusk. Never faster.” Someone has written under it, much later: “They still play it. Down there.”' },
  { id: 'town.score4', zone: Z, kind: 'score', title: 'Sheet music, framed above an oven',
    text: 'Kept behind glass for decades: the paper is crisp and smells faintly of sugar. The melody climbs five notes and falls back again, like a breath taken and let go.' },
  { id: 'town.note.tramSheet', zone: Z, kind: 'note', title: 'The driver’s duty sheet, car 12',
    text: 'Tramways municipaux. Friday 23 March 1979, concert service: wait at the Kursaal terminus, leave 22 h 15 with the audience. Under it, in pencil, pressed hard: “21 h 47 courant coupé.” The power was cut.' },
  { id: 'town.note.closure', zone: Z, kind: 'note', title: 'A notice on the column',
    text: 'By order of the mayor, 26 March 1979: the Kursaal, the baths and the Place du Kursaal are closed to the public until further notice. Fermeture provisoire. Under it, newer, a torn bill for a concert that never came.' },
  { id: 'hotel.note.register', zone: 'hotel', kind: 'note', title: 'The porter’s register',
    text: 'Open at the last page. Departures, 24 to 31 March 1979, room after room, in a hurry. Across the foot of the page, in red: “Fermeture provisoire.” The keys, says a card on the board, went to the Garage du Parc.' },
  { id: 'hotel.note.photo', zone: 'hotel', kind: 'note', title: 'Opening night, 21 September 1912',
    text: 'The hotel’s guests on the Kursaal’s steps, in their best. At the edge of the picture a young woman in a long coat holds a roll of plans under her arm, not looking at the camera.' },
];
