// The Great Hall's people and echoes (the format: src/game/dialogue/index.js; the story:
// docs/story.md). Pure data. Positions are real Great Hall coordinates (src/world/zones/greatHall.js:
// the floor is y = 0, the dais 0.45 m up; the entrance is at the south end, z = 22).
//
// Missions here: greatHall.arrival (talk to Lucienne), then lamps, helper and water
// (src/game/quests/greatHall.js), then town.square starts with the echo at the pool.
import { LOOKS, figure, seq, yawTo } from './cast.js';

const Z = 'greatHall';
const LU = 'greatHall.npc.lucienne';
const LUCIENNE_AT = [-3.2, 0, 20.4];               // just inside the south door, left of the way in
const START = [0, 0, 19.4];                         // where the game starts (b.spawns.start)

export const npcs = [
  {
    id: LU, name: 'Lucienne', kind: 'townsfolk', zone: Z, pos: LUCIENNE_AT, yaw: yawTo(LUCIENNE_AT, START), pose: 'stand',
    look: LOOKS.lucienne,
    show: { not: { done: 'town.square' } },          // once you have met Gaston, she is back at her shop
    talk: [
      { when: { not: 'story.m01.met' }, node: 'greatHall.lucienne.hello' },
      { when: 'story.m05.told', node: 'greatHall.lucienne.gaston' },
      { when: 'greatHall.echo.tooHot', node: 'greatHall.lucienne.echo' },
      { when: { done: 'greatHall.water' }, node: 'greatHall.lucienne.pool' },
      { when: { done: 'greatHall.helper' }, node: 'greatHall.lucienne.wheel' },
      { when: { done: 'greatHall.lamps' }, node: 'greatHall.lucienne.bouchon' },
      { node: 'greatHall.lucienne.switch' },
    ],
  },
];

const letter = { 'greatHall.note.letter': true };   // Blandine's letter goes into the journal

export const nodes = [
  // mission 1: Blandine's key
  ...seq('greatHall.lucienne.hello', [
    [LU, 'There you are. You have Blandine’s chin, you know. I’m Lucienne. I tuned every piano in this town, once.'],
    [LU, 'She phoned me last week. Ninety-one, and she still phones like it’s an emergency. You brought her key?', { choices: [
      { text: 'The key, and a letter from her.', next: 'greatHall.lucienne.letter', set: letter },
      { text: 'Why didn’t she come herself?', next: 'greatHall.lucienne.why', set: letter },
    ] }],
  ]),
  ...seq('greatHall.lucienne.letter', [
    [LU, 'A letter! She never writes to me. Keep it in your journal; she does love a mystery.', { next: 'greatHall.lucienne.closed' }],
  ]),
  ...seq('greatHall.lucienne.why', [
    [LU, 'Her knees, mostly. Her heart, a little. She left in 1979 and never came back. Read her letter; it’s in your journal.', { next: 'greatHall.lucienne.closed' }],
  ]),
  ...seq('greatHall.lucienne.closed', [
    [LU, 'The baths closed that spring. Hot water in the wrong places. Most people left after. A few of us stayed.'],
    [LU, 'If you see a lantern, that’s Marcel. He still does his rounds. He’ll walk you to a bench, very politely. Stay out of his light.'],
    [LU, 'But first, light. It’s dark as a cellar in here. The switch is by the door; electricians loved doors.', { set: { 'story.m01.met': true } }],
  ]),
  // mission 2: Light in the hall
  ...seq('greatHall.lucienne.switch', [
    [LU, 'The switch. First column on the west side, just inside the door. Chest height.'],
    [LU, 'I’d do it myself, but my arms are older than the wiring.'],
  ]),
  // mission 3: The little helper
  ...seq('greatHall.lucienne.bouchon', [
    [LU, 'Better. Now it looks like 1910 again. Well, 1910 after a very long nap.'],
    [LU, 'See that brass fellow resting by the door? That’s Bouchon. Odette’s father built him in 1958, to crawl the pipes.'],
    [LU, 'Press Q. He still answers. He’s more obedient than any cat I’ve had.'],
  ]),
  // mission 4: Warm water
  ...seq('greatHall.lucienne.wheel', [
    [LU, 'The pump log? That’s Marcel’s writing. He took the handwheel so nobody would fill the pool and get scalded.'],
    [LU, 'Forty-seven years, and he never put it back. The east gallery, the north window, he says. Go on.'],
  ]),
  // mission 5 begins: the first echo
  ...seq('greatHall.lucienne.pool', [
    [LU, 'Listen to that. Warm water, after all this time. I’d forgotten the sound.'],
    [LU, 'Go and stand at the north end of the pool, by the valve. Blandine always said the water remembers.'],
  ]),
  ...seq('greatHall.lucienne.echo', [
    [LU, 'You saw something. It’s all over your face. People made of light?', { choices: [
      { text: 'A woman measuring the water. She said the spring has to breathe.', next: 'greatHall.lucienne.adele' },
      { text: 'Are they ghosts?', next: 'greatHall.lucienne.ghosts' },
    ] }],
  ]),
  ...seq('greatHall.lucienne.adele', [
    [LU, 'Adèle Fontanieu. She built the waterworks, in 1912. There’s a plaque to her in the square, under the pigeons.', { next: 'greatHall.lucienne.breathe' }],
  ]),
  ...seq('greatHall.lucienne.ghosts', [
    [LU, 'Blandine called them echoes. Nobody is haunting anybody; the water just remembers. We saw them as girls. Nobody believed us.', { next: 'greatHall.lucienne.breathe' }],
  ]),
  ...seq('greatHall.lucienne.breathe', [
    [LU, 'Breathe... Blandine used to say that about the Kursaal organ. Gaston might understand. He was its stage manager.', { set: { 'story.m05.told': true } }],
    [LU, 'He sits on the Kursaal steps every evening. North door, across the square. He’ll pretend to be grumpy.'],
  ]),
  ...seq('greatHall.lucienne.gaston', [
    [LU, 'Gaston’s on the Kursaal steps, across the square. Out by the north door of the hall.'],
    [LU, 'Tell him Lucienne sent you. He’ll pretend to be grumpy. Let him; it’s his hobby.'],
  ]),
];

export const echoes = [
  {
    // after the pump log: a child of 1912 hears the warm basin hum (the first hint of the mystery)
    id: 'greatHall.echo.basin', zone: Z, title: 'The singing basin, 1912',
    at: [3.6, 0.45, -18.6], radius: 7, when: { done: 'greatHall.helper' },
    figures: [
      figure('girl', [3.5, 0.45, -18.9], Math.PI / 2, 'stand', { name: 'A little girl', path: [[3.4, -20.2, 6]] }),
      figure('bathAttendant', [4.8, 0.45, -17.8], Math.PI / 2, 'stand', { name: 'A bath attendant' }),
    ],
    lines: [
      { who: 'girl', text: 'Madame! Madame! The basin is singing!', t: 0 },
      { who: 'bathAttendant', text: 'That’s the pipes, little one. The spring is breathing under the floor.', t: 3 },
      { who: 'girl', text: 'Does it breathe at night too?', t: 7.5 },
      { who: 'bathAttendant', text: 'Ask the engineer. She says it breathes all the time. She says it wants a song of its own.', t: 10 },
    ],
  },
  {
    // the pool is full: Adèle and the founder at the inlet, the first time the spring ran too hot
    id: 'greatHall.echo.tooHot', zone: Z, title: 'Too hot, 1912',
    at: [-1.5, 0, -14.6], radius: 7, when: { done: 'greatHall.water' },
    figures: [
      figure('adele', [-2.4, 0, -15.4], -Math.PI / 2, 'work'),
      figure('founder', [0.6, 0, -14.9], Math.PI / 2, 'stand'),
    ],
    lines: [
      { who: 'adele', text: 'Fifty-eight degrees at the inlet, Monsieur. Last week it was forty.', t: 0 },
      { who: 'founder', text: 'Then close the baths for a day. Tell the guests the pipes are being polished.', t: 4.5 },
      { who: 'adele', text: 'It will happen again. The spring breathes in all year. It has to breathe out somewhere.', t: 9.5 },
      { who: 'founder', text: 'Then build it lungs, Mademoiselle Fontanieu. Something beautiful. My guests must never see a drain.', t: 15 },
      { who: 'adele', text: 'Lungs. In a concert hall, perhaps. With pipes everyone will want to look at.', t: 21.5 },
    ],
  },
];
