// The town square's people (the format: src/game/dialogue/index.js; the story: docs/dive.md).
// Pure data. Positions are world coordinates (metres), on the square of src/world/zones/town.layout.js
// (its paving is at y -0.9; the bandstand's floor at 0.3):
//   Dutoit         the company's man, leaning on the van's north side (T.van), facing the perron
//   Mme Rivière    by the Lyre Fountain, east side of the square
//   Lucienne       at the door of Pianos Bressolier, in the colonnade (west side)
//   Théo           in the door of Pâtisserie Lamourette (east side)
//   Inès           on the bandstand's floor, by her music stand
//   Odette         in front of the Garage du Parc on Rue du Parc, by the old petrol pump
// Dutoit carries the story: the job, the kit, air station 1 and, at the very end, the truth. After
// the kit he talks to you over the dive radio (src/game/radio.js). The others are the town: a few
// short lines each, which hint at the company and at what lies under the Kursaal. None of them
// sends you anywhere.
import { LOOKS, seq, yawTo } from './cast.js';
import { station } from '../story/flags.js';

const Z = 'town';
const DU = 'town.npc.contact', RI = 'town.npc.local';
const LU = 'town.npc.lucienne', TH = 'town.npc.theo', IN = 'town.npc.ines', OD = 'town.npc.odette';
const VAN_SPAWN = [-2.6, -0.9, -29.6];     // where a new game begins (town.square.js spawns.van)
const DUTOIT = [-7.6, -0.9, -27.5];

export const npcs = [
  {
    id: DU, name: 'Dutoit', kind: 'townsfolk', zone: Z, pos: DUTOIT, yaw: yawTo(DUTOIT, VAN_SPAWN), pose: 'lean',
    look: LOOKS.contact,
    talk: [
      { when: { all: ['deep.escaped', { not: 'story.ending' }] }, node: 'town.contact.truth' },
      { when: 'story.ending', node: 'town.contact.after' },
      { when: { not: 'story.contact.met' }, node: 'town.contact.hello' },
      { when: { not: 'story.kit.taken' }, node: 'town.contact.kit' },
      { when: { not: station(1) }, node: 'town.contact.station' },
      { node: 'town.contact.go' },
    ],
  },
  {
    id: RI, name: 'Mme Rivière', kind: 'townsfolk', zone: Z, pos: [16.5, -0.9, -36.5], yaw: -Math.PI / 2, pose: 'stand',
    look: LOOKS.local,
    talk: [{ when: { not: 'story.local.met' }, node: 'town.local.hello' }, { node: 'town.local.again' }],
  },
  {
    id: LU, name: 'Lucienne', kind: 'townsfolk', zone: Z, pos: [-34.4, -0.9, -41.8], yaw: -Math.PI / 2, pose: 'stand',
    look: LOOKS.lucienne,
    talk: [{ when: { not: 'story.lucienne.met' }, node: 'town.lucienne.hello' }, { node: 'town.lucienne.again' }],
  },
  {
    id: TH, name: 'Théo', kind: 'townsfolk', zone: Z, pos: [33.6, -0.9, -38.5], yaw: Math.PI / 2, pose: 'lean',
    look: LOOKS.theo,
    talk: [{ when: { not: 'story.theo.met' }, node: 'town.theo.hello' }, { node: 'town.theo.again' }],
  },
  {
    id: IN, name: 'Inès', kind: 'townsfolk', zone: Z, pos: [0.6, 0.3, -40.6], yaw: Math.PI, pose: 'stand',
    look: LOOKS.ines,
    talk: [{ when: { not: 'story.ines.met' }, node: 'town.ines.hello' }, { node: 'town.ines.again' }],
  },
  {
    id: OD, name: 'Odette', kind: 'townsfolk', zone: Z, pos: [-46.5, -0.9, -35.0], yaw: 0, pose: 'work',
    look: LOOKS.odette,
    talk: [{ when: { not: 'story.odette.met' }, node: 'town.odette.hello' }, { node: 'town.odette.again' }],
  },
];

export const nodes = [
  // ---- Dutoit, at the van
  ...seq('town.contact.hello', [
    [DU, 'You are the diver. Good. Good. You are early, which is good, and you are alone, which is also good. Dutoit. I do not sign anything.'],
    [DU, 'The job is simple. The old spa quarter is under water. Trophies, medals, instruments, anything with a brass tag. You bring it up, we pay per piece.', { choices: [
      { text: 'How much per piece?', next: 'town.contact.pay' },
      { text: 'Why is it under water?', next: 'town.contact.why' },
    ] }],
  ]),
  ...seq('town.contact.pay', [
    [DU, 'Francs. A lot of francs. More than a diver earns anywhere, and you need that, I hear. The company is generous about it. Almost embarrassing.', { next: 'town.contact.kit' }],
  ]),
  ...seq('town.contact.why', [
    [DU, 'Spring broke through in 1979, and it stayed. The town is very calm about it. Do not let the calm bother you. It pays well.', { next: 'town.contact.kit' }],
  ]),
  ...seq('town.contact.kit', [
    [DU, 'Your kit is in the back of the van: tank, mask, fins, lamp, computer, radio. I will be on the radio. I am always on the radio.', { set: { 'story.contact.met': true } }],
    ['player', 'Is there anything I should know?'],
    [DU, 'No. Breathe when you need to. Set up an air station on the yellow cross first. It is how we know where to find you.', { set: { 'story.kit.taken': true } }],
  ]),
  ...seq('town.contact.station', [
    [DU, 'The station. On the yellow cross, by the doors of the van. Hold E. Please. It is the one thing the company insists on.'],
    [DU, 'Then the Great Hall, right behind me. Our man inside draws the bolts of its north door once your station is up. The light switch is by its other door.'],
  ]),
  ...seq('town.contact.go', [
    [DU, 'Go on. I am on the radio. I will hear you the whole time. That is a promise, if you want one.'],
    [DU, 'Do not read anything on the walls.'],
  ]),
  ...seq('town.contact.truth', [
    [DU, 'You are out. You are really out. I did not think I would say that. The Book. Is it dry? It does not matter. Hand it over.'],
    ['player', 'Seven divers, the last page says. One gets out.', { choices: [
      { text: 'You sent them down.', next: 'town.contact.truth2' },
      { text: 'You never said it had a price.', next: 'town.contact.truth2' },
    ] }],
  ]),
  ...seq('town.contact.truth2', [
    [DU, 'Six went down and stayed. The company is not a salvage company. It is a theatre company. The city under the Kursaal is our audience, and it needs the Book to keep still.'],
    [DU, 'Without a diver to carry the Book up, it would never stop playing. Now it will end. I think. Take your money, you earned every franc.', { set: { 'story.ending': true } }],
  ]),
  ...seq('town.contact.after', [
    [DU, 'The money is in the envelope. I will not ask you to dive again. I would like you to know that I never wanted you to go down alone.'],
    [DU, 'The curtain is down. Go home.'],
  ]),

  // ---- Mme Rivière, by the fountain
  ...seq('town.local.hello', [
    [RI, 'Oh, hello. You are the diver. Mind the water, dear. It is calmer than it looks, and then it is not.', { set: { 'story.local.met': true } }],
    [RI, 'I come to the fountain every hour. It has run warm since 1979. Neither of us minds.'],
  ]),
  ...seq('town.local.again', [
    [RI, 'You will hear music, down there. Do not clap.'],
    [RI, 'It only encourages them.'],
  ]),

  // ---- Lucienne, at her shop
  ...seq('town.lucienne.hello', [
    [LU, 'You came with the van. I know that paint. A van like it came twice before, and a diver like you each time.', { set: { 'story.lucienne.met': true } }],
    ['player', 'What happened to them?'],
    [LU, 'They paid in cash and tipped well. Then one evening the van left with one person in it, not two.'],
  ]),
  ...seq('town.lucienne.again', [
    [LU, 'At night the Kursaal plays. I tune pianos. I know when an instrument is only remembered and when someone is playing it.'],
    [LU, 'That one is being played.'],
  ]),

  // ---- Théo, at the pâtisserie
  ...seq('town.theo.hello', [
    [TH, 'A customer! My first since Tuesday. Pâtisserie Lamourette, the last pâtisserie in Aiguecreuse.', { set: { 'story.theo.met': true } }],
    [TH, 'Your man at the van buys six éclairs every morning. He never eats them. He leaves them on the Kursaal steps.'],
    ['player', 'Who for?'],
    [TH, 'He says it keeps the audience happy. I did not ask which audience.'],
  ]),
  ...seq('town.theo.again', [
    [TH, 'Divers get a bain-de-mousse free. It is a cake shaped like a bathtub. Grandmother’s rule.'],
    [TH, 'She also said never to swim under the Kursaal. Her rules were good rules.'],
  ]),

  // ---- Inès, on the bandstand
  ...seq('town.ines.hello', [
    [IN, 'Oh. Hi. The bandstand has the best echo in town. Sometimes it echoes things I did not play.', { set: { 'story.ines.met': true } }],
    [IN, 'My grandpa played second violin at the Kursaal on the night of the water. He said the orchestra never stopped. It only went down.'],
  ]),
  ...seq('town.ines.again', [
    [IN, 'If you hear a violin down there that plays bar twelve wrong, that is Grandpa. Tell him I practise.'],
    [IN, 'No. Do not tell him anything. Just swim.'],
  ]),

  // ---- Odette, at the garage
  ...seq('town.odette.hello', [
    [OD, 'Garage du Parc. That van has been here before. Same paint, a different name on the side.', { set: { 'story.odette.met': true } }],
    [OD, 'The last diver left his bicycle with me for a puncture. He never came back for it. It is still in the back.'],
  ]),
  ...seq('town.odette.again', [
    [OD, 'The town’s pumps still run, mostly. But the water under the square does not go where pumps send it.'],
    [OD, 'It goes down. Further down than there is town.'],
  ]),
];

export const echoes = [];
