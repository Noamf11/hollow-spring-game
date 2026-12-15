// The town square and street's people and echoes (the format: src/game/dialogue/index.js; the
// story: docs/story.md). Pure data.
//
// The town is not built yet (P2). Every position here is TO PLACE: metres from the town zone's
// origin, taken as the middle of the square at the foot of the bandstand (the same origin as the
// places in src/game/quests/town.js). The town builder moves each one onto its landmark:
//   Lucienne   at the door of Pianos Bressolier, west side of the square, facing the square
//   Théo       leaning in the door of Pâtisserie Lamourette, east side of the square
//   Inès       on the bandstand's floor (1.2 m up), with her violin
//   Odette     in front of the Garage du Parc, down the street to the west, by the old petrol pump
//   echo 'town.echo.dusk'   round the bandstand;  echo 'town.echo.hatch'   at the buvette's counter
//
// Missions here: town.pages (Lucienne; pages from Théo, Inès and her back room), town.buvette (Odette).
import { LOOKS, figure, seq } from './cast.js';

const Z = 'town';
const LU = 'town.npc.lucienne', TH = 'town.npc.theo', IN = 'town.npc.ines', OD = 'town.npc.odette';
const untilFinale = { not: { done: 'underworks.engine' } };   // then they are all in the Kursaal

export const npcs = [
  {
    id: LU, name: 'Lucienne', kind: 'townsfolk', zone: Z, pos: [-14, 0, -4], yaw: -Math.PI / 2, pose: 'stand',
    look: LOOKS.lucienne,
    show: { all: [{ done: 'town.square' }, untilFinale] },
    talk: [
      { when: { not: { done: 'kursaal.score' } }, node: 'town.lucienne.waiting' },
      { when: { not: 'story.m08.shown' }, node: 'town.lucienne.pages' },
      { when: { not: { done: 'town.pages' } }, node: 'town.lucienne.search' },
      { when: { not: { done: 'town.buvette' } }, node: 'town.lucienne.complete' },
      { node: 'town.lucienne.below' },
    ],
  },
  {
    id: TH, name: 'Théo', kind: 'townsfolk', zone: Z, pos: [14, 0, 3], yaw: Math.PI / 2, pose: 'lean',
    look: LOOKS.theo,
    show: untilFinale,
    talk: [
      { when: { not: 'story.theo.met' }, node: 'town.theo.hello' },
      { when: { all: ['story.m08.shown', { not: 'town.score4' }] }, node: 'town.theo.page' },
      { when: 'town.score4', node: 'town.theo.luck' },
      { node: 'town.theo.idle' },
    ],
  },
  {
    id: IN, name: 'Inès', kind: 'townsfolk', zone: Z, pos: [0.6, 1.2, 0.4], yaw: Math.PI, pose: 'stand',
    look: LOOKS.ines,
    show: untilFinale,
    talk: [
      { when: { not: 'story.ines.met' }, node: 'town.ines.hello' },
      { when: { all: ['story.m08.shown', { not: 'town.score5' }] }, node: 'town.ines.page' },
      { when: 'town.score5', node: 'town.ines.promise' },
      { node: 'town.ines.idle' },
    ],
  },
  {
    id: OD, name: 'Odette', kind: 'townsfolk', zone: Z, pos: [-30, 0, 10], yaw: 0, pose: 'work',
    look: LOOKS.odette,
    show: { not: { done: 'town.buvette' } },          // then she follows you down (underworks.js)
    talk: [
      { when: { not: { done: 'town.pages' } }, node: 'town.odette.early' },
      { when: { not: 'story.m09.key' }, node: 'town.odette.key' },
      { node: 'town.odette.tap' },
    ],
  },
];

export const nodes = [
  // ---- Lucienne, at her shop
  ...seq('town.lucienne.waiting', [
    [LU, 'Did Gaston behave? Good. He likes you. I can tell, because he complained.'],
    [LU, 'I’ll be in my shop. Bring me anything with notes on it.'],
  ]),
  // mission 8: The rest of the Sigh
  ...seq('town.lucienne.pages', [
    [LU, 'Show me. ...Oh. I know this hand. That’s Taulade. The evening Sigh.'],
    [LU, 'They played it every evening at dusk, from 1912 until the refit in 1958. Then the organ got an electric fan, and it just stopped.'],
    [LU, 'Blandine was going to play it again, at the closing concert in May 1979. She’d found the whole score.', { choices: [
      { text: 'Where is the rest of it?', next: 'town.lucienne.rest' },
      { text: 'Why did it stop in 1958?', next: 'town.lucienne.why' },
    ] }],
  ]),
  ...seq('town.lucienne.rest', [
    [LU, 'Scattered, like everything else. One page is in my back room somewhere. Inès on the bandstand has another.', { next: 'town.lucienne.theo' }],
  ]),
  ...seq('town.lucienne.why', [
    [LU, 'Nobody thought it mattered. A tradition, they said. Old habits. One page is in my back room; Inès has another.', { next: 'town.lucienne.theo' }],
  ]),
  ...seq('town.lucienne.theo', [
    [LU, 'And Théo’s grandmother had one framed above her oven, for luck. Ask him nicely. Or buy a cake.', { set: { 'story.m08.shown': true } }],
  ]),
  ...seq('town.lucienne.search', [
    [LU, 'My back room: try the piano benches. I keep everything in piano benches. Including, apparently, history.'],
    [LU, 'Théo has the framed one. Inès plays on the bandstand most evenings.'],
  ]),
  // mission 9 begins
  ...seq('town.lucienne.complete', [
    [LU, 'Five pages. The whole Sigh. Blandine would cry, and then tell me to stop fussing.'],
    [LU, 'But that organ won’t breathe on its own. Turn Inès’s page over. There’s pencil on the back.'],
    [LU, 'The way down is the buvette. Odette at the garage has its key. Of course she does; she has everyone’s keys.'],
  ]),
  ...seq('town.lucienne.below', [
    [LU, 'Go carefully down there. Take Bouchon; he’s braver than both of us.'],
    [LU, 'I’ll find a telephone that still works. Blandine will want to hear this.'],
  ]),

  // ---- Théo, at the pâtisserie
  ...seq('town.theo.hello', [
    [TH, 'A customer! My first since Tuesday. Welcome to Pâtisserie Lamourette, the last pâtisserie in Aiguecreuse.'],
    [TH, 'Also the first. Try a bain-de-mousse. It’s a cake shaped like a bathtub. Grandmother’s idea.', { choices: [
      { text: 'Is it good?', next: 'town.theo.good' },
      { text: 'Why did you stay?', next: 'town.theo.stay' },
    ] }],
  ]),
  ...seq('town.theo.good', [
    [TH, 'It’s warm, it’s sweet, and it’s shaped like a bathtub. What more could anyone want?', { next: 'town.theo.here' }],
  ]),
  ...seq('town.theo.stay', [
    [TH, 'I came back to close the shop. That was six years ago. I’m very bad at closing things.', { next: 'town.theo.here' }],
  ]),
  ...seq('town.theo.here', [
    [TH, 'If you need anything, I’m here. I’m always here. That’s rather the problem.', { set: { 'story.theo.met': true } }],
  ]),
  ...seq('town.theo.page', [
    [TH, 'Grandmother’s music? Framed above the oven, upstairs. She said Blandine gave it to her for luck.'],
    [TH, 'Take it. The stair’s round the back. Mind the third step; it’s more of a suggestion than a step.'],
  ]),
  ...seq('town.theo.luck', [
    [TH, 'Did the luck work? Grandmother said it only works if somebody actually plays the thing.'],
    [TH, 'No pressure. I’ll bake something either way.'],
  ]),
  ...seq('town.theo.idle', [
    [TH, 'Bain-de-mousse? No? I’ll put one aside for you. I put one aside for everyone.'],
    [TH, 'Mostly I eat them myself. It’s a hard life.'],
  ]),

  // ---- Inès, on the bandstand
  ...seq('town.ines.hello', [
    [IN, 'Oh. Hi. Sorry, I was practising. The bandstand has the best echo in town.'],
    [IN, 'I’m Inès. My grandpa played second violin at the Kursaal. On the night of the water, too.'],
    [IN, 'He kept one page of music from that night. Not even his part. He just couldn’t throw it away.', { set: { 'story.ines.met': true } }],
  ]),
  ...seq('town.ines.page', [
    [IN, 'You’re collecting the Sigh? Grandpa’s page has a question on it I could never answer.'],
    [IN, 'Bar twelve: wait for the organ. But wait how long? Nobody wrote it down.', { choices: [
      { text: 'Four bars. The spring needs four to breathe out.', next: 'town.ines.four', need: 'kursaal.echo.rehearsal', set: { 'story.ines.fourBars': true } },
      { text: 'Three bars?', next: 'town.ines.three' },
      { text: 'I don’t know yet.', next: 'town.ines.dunno' },
    ] }],
  ]),
  ...seq('town.ines.four', [
    [IN, 'Four. Oh, that works. That actually works. How did you even know that?', { next: 'town.ines.give' }],
  ]),
  ...seq('town.ines.three', [
    [IN, 'Three sounds rushed. Like holding your breath. Maybe the organ knows better.', { next: 'town.ines.give' }],
  ]),
  ...seq('town.ines.dunno', [
    [IN, 'Me neither. Maybe the organ knows. Organs are old; they know things.', { next: 'town.ines.give' }],
  ]),
  ...seq('town.ines.give', [
    [IN, 'Here. Grandpa would want it played, not kept in a drawer.', { set: { 'town.score5': true } }],
  ]),
  ...seq('town.ines.promise', [
    [IN, 'When you play it, I want to be there. Promise? I’ll bring the violin. Grandpa’s, actually.'],
    [IN, 'I’ve been practising bar twelve. The waiting is the hardest part.'],
  ]),
  ...seq('town.ines.idle', [
    [IN, 'Bar twelve again. Wait for the organ, wait for the organ...'],
    [IN, 'Sorry. When I practise, I talk to the music. It never answers, which is rude.'],
  ]),

  // ---- Odette, at the garage (mission 9: The spring pavilion)
  ...seq('town.odette.early', [
    [OD, 'Garage du Parc. All makes, says the sign. Mostly bicycles now, and the odd lawnmower.'],
    [OD, 'Is that Bouchon behind you? Well. Papa’s little pipe-crawler, still ticking. Look after him.'],
  ]),
  ...seq('town.odette.key', [
    [OD, 'The buvette key? Lucienne sent you. Nobody else remembers I have it.'],
    [OD, 'I look after the town’s pumps, what’s left of them. That buvette tap hasn’t run since 1979.'],
    [OD, 'Papa built Bouchon to crawl pipes nobody had plans for. He always said the buvette was hiding something.', { choices: [
      { text: 'Will you come with me?', next: 'town.odette.come' },
      { text: 'Hiding what?', next: 'town.odette.what' },
    ] }],
  ]),
  ...seq('town.odette.come', [
    [OD, 'Give me ten minutes to find my good torch. I’ll be right behind you.', { next: 'town.odette.give' }],
  ]),
  ...seq('town.odette.what', [
    [OD, 'A door, he thought. He never found it. He’d have loved this.', { next: 'town.odette.give' }],
  ]),
  ...seq('town.odette.give', [
    [OD, 'Here. The big brass one. Turn the tap on first; that old buvette needs to hear water again.', { set: { 'story.m09.key': true } }],
  ]),
  ...seq('town.odette.tap', [
    [OD, 'Tap first. Then see what that buvette shows you.'],
    [OD, 'I’ll meet you below. Don’t let Bouchon do anything I wouldn’t.'],
  ]),
];

export const echoes = [
  {
    // after the Kursaal's two pages: 1912 townsfolk pause on the square as the Sigh drifts out
    id: 'town.echo.dusk', zone: Z, title: 'Dusk on the square, 1912',
    at: [0, 0, 0], radius: 10, when: { done: 'kursaal.score' },
    figures: [
      figure('mother', [4.0, 0, 3.0], 0.4, 'stand', { name: 'A mother' }),
      figure('boy', [4.6, 0, 3.4], 0.4, 'stand', { name: 'Her son' }),
      figure('waiter', [-5.0, 0, 4.0], 0, 'stand', { name: 'A waiter' }),
    ],
    lines: [
      { who: 'boy', text: 'Maman, why does the organ play every evening?', t: 0 },
      { who: 'mother', text: 'So the spring can sleep. Listen. There, the long low note.', t: 3.5 },
      { who: 'waiter', text: 'Four bars. You could set your watch by it.', t: 8 },
      { who: 'boy', text: 'What if one evening nobody plays it?', t: 11 },
      { who: 'mother', text: 'Then I suppose the spring stays awake. Come on. Supper.', t: 14 },
    ],
  },
  {
    // the buvette's tap runs: Adèle and the foreman seal the hatch, and leave the grating loose
    id: 'town.echo.hatch', zone: Z, title: 'The sealed hatch, 1912',
    at: [9, 0, -12.6], radius: 4.5, when: 'town.buvetteTap',
    figures: [
      figure('adele', [8.2, 0, -13.4], -Math.PI / 2, 'work'),
      figure('foreman', [10.0, 0, -13.0], Math.PI / 2, 'stand'),
    ],
    lines: [
      { who: 'foreman', text: 'That’s the last bolt, Mademoiselle. The founder wants every plan in his safe.', t: 0 },
      { who: 'adele', text: 'And copies to nobody. A singing spring sells better than a drain.', t: 4.5 },
      { who: 'foreman', text: 'And if something goes wrong in fifty years?', t: 9 },
      { who: 'adele', text: 'Then I hope someone curious comes down here. Leave the grating loose, Baptiste.', t: 12 },
      { who: 'foreman', text: 'Loose it is. A cat could slide that bolt.', t: 17 },
    ],
  },
];
