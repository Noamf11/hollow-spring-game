// The Kursaal's people and echoes (the format: src/game/dialogue/index.js; the story:
// docs/story.md). Pure data. Positions are real Kursaal coordinates (src/world/zones/kursaal.layout.js:
// the portico and the foyer floor are y = 0, the stage y = 0.6; the organ console stands at stage
// left, x 7.2, z -122.6).
//
// Gaston gives mission 6 (the Kursaal builder's quest kursaal.curtain); the echo at the organ
// hands mission 7 (kursaal.score) its meaning, and Gaston sends you on to Lucienne (town.pages).
// The finale's people stand in the Kursaal too, but they are in src/game/dialogue/finale.js.
import { LOOKS, figure, seq } from './cast.js';

const Z = 'kursaal';
const GA = 'kursaal.npc.gaston';

export const npcs = [
  {
    // on the portico, at the top of the steps, between the two east columns, facing the square
    id: GA, name: 'Gaston', kind: 'townsfolk', zone: Z, pos: [3.5, 0, -62.3], yaw: Math.PI, pose: 'sit',
    look: LOOKS.gaston,
    show: { not: { done: 'underworks.engine' } },     // at the finale he is back in his box (finale.js)
    talk: [
      { when: { not: { done: 'greatHall.water' } }, node: 'kursaal.gaston.early' },
      { when: { not: 'story.m05.gaston' }, node: 'kursaal.gaston.hello' },
      { when: { done: 'town.pages' }, node: 'kursaal.gaston.later' },
      { when: { done: 'kursaal.score' }, node: 'kursaal.gaston.pages' },
      { when: { done: 'kursaal.curtain' }, node: 'kursaal.gaston.note' },
      { node: 'kursaal.gaston.fuse' },
    ],
  },
];

export const nodes = [
  ...seq('kursaal.gaston.early', [
    [GA, 'Evening. The Kursaal’s closed. Has been since 1979. I just sit here. Habit.'],
    [GA, 'If you’re Blandine’s grandchild, Lucienne has been waiting for you at the baths all afternoon. Go on.'],
  ]),
  // mission 5: The man on the steps
  ...seq('kursaal.gaston.hello', [
    [GA, 'Lucienne sent you? She thinks I’m grumpy. I’m precise. There’s a difference.'],
    [GA, 'Gaston Ferrat. Stage manager, 1958 until the night the water came. I called the last cue at twenty-one forty-seven.', { choices: [
      { text: 'What was the last cue?', next: 'kursaal.gaston.cue' },
      { text: 'Why do you sit out here?', next: 'kursaal.gaston.sit' },
    ] }],
  ]),
  ...seq('kursaal.gaston.cue', [
    [GA, 'Organ, standby. It never went. The water came up through the pit instead. Terrible timing.', { next: 'kursaal.gaston.fuseTold' }],
  ]),
  ...seq('kursaal.gaston.sit', [
    [GA, 'Every evening at twenty-one forty-seven, I check the house is quiet. It always is, these days.', { next: 'kursaal.gaston.fuseTold' }],
  ]),
  ...seq('kursaal.gaston.fuseTold', [
    [GA, 'Before I left that night, I pulled the stage fuse so the board wouldn’t short. It’s still on my desk, stage right.'],
    [GA, 'Fit it, throw the main switch, wind up the fire curtain. Then play me one note on that organ. I’ll hear it from here.', { set: { 'story.m05.gaston': true } }],
  ]),
  // mission 6: The last concert
  ...seq('kursaal.gaston.fuse', [
    [GA, 'Stage right is the west side, in my box behind the arch. Swim the stalls and climb out at the stage lip.'],
    [GA, 'Mind my thermos. It’s older than you, and it still works.'],
  ]),
  // mission 7: The lost score
  ...seq('kursaal.gaston.note', [
    [GA, 'I heard it. One note, and every pigeon on the roof took off. Best cue in years.'],
    [GA, 'Music floated everywhere that night. Pick up any pages you find in there. Paper remembers too.'],
  ]),
  // mission 8 begins
  ...seq('kursaal.gaston.pages', [
    [GA, 'Let me see those pages. Hm. That isn’t the symphony. That’s older.'],
    [GA, 'Taulade’s evening piece. The Sigh, the old folk called it. Lucienne will know. Her shop’s on the square.'],
  ]),
  ...seq('kursaal.gaston.later', [
    [GA, 'Lucienne found the whole score? Then somebody has to play it. Not me. I call cues; I don’t press keys.'],
    [GA, 'When you’re ready, I’ll be in my box. Some cues are worth waiting forty-seven years for.'],
  ]),
];

export const echoes = [
  {
    // in the foyer, the first time you come in after meeting Gaston: the founder's evening rule
    id: 'kursaal.echo.founder', zone: Z, title: 'The founder’s rule, 1912',
    at: [-4.0, 0, -76.0], radius: 7, when: { done: 'town.square' },
    figures: [
      figure('founder', [-4.0, 0, -77.6], Math.PI, 'stand'),
      figure('usher', [-5.2, 0, -75.6], 0, 'stand', { name: 'An usher' }),
      figure('clemence', [-2.9, 0, -75.5], 0, 'stand'),
    ],
    lines: [
      { who: 'founder', text: 'From tonight, the organ plays the Sigh every evening at dusk. Four bars on the low note. Rain or shine.', t: 0 },
      { who: 'usher', text: 'Even with an empty house, Monsieur?', t: 6.5 },
      { who: 'founder', text: 'Especially with an empty house. And nobody asks why. Is that understood?', t: 9 },
      { who: 'clemence', text: 'Understood, Monsieur. ...Why, though?', t: 13.5 },
      { who: 'founder', text: 'Because the spring likes music, Mademoiselle Vialard. Leave it at that.', t: 16.5 },
    ],
  },
  {
    // the fire curtain is up and the organ has sounded: Taulade rehearses the Sigh with Clémence
    id: 'kursaal.echo.rehearsal', zone: Z, title: 'Bar twelve, 1912',
    at: [4.5, 0.6, -120.5], radius: 8, when: { done: 'kursaal.curtain' },
    figures: [
      figure('taulade', [1.5, 0.6, -119.0], 0, 'stand'),
      figure('clemence', [6.0, 0.6, -121.4], -Math.PI / 2, 'stand'),
      figure('adele', [3.6, 0.6, -118.2], 0.8, 'stand'),
    ],
    lines: [
      { who: 'taulade', text: 'Again from bar twelve. And this time, wait for the organ.', t: 0 },
      { who: 'clemence', text: 'I did wait, Maître. Three whole bars.', t: 4 },
      { who: 'adele', text: 'Four bars on the low note, Mademoiselle. Not three. Four.', t: 7 },
      { who: 'clemence', text: 'Why four?', t: 10.5 },
      { who: 'adele', text: 'Because the spring needs four to breathe out. Three, and it chokes.', t: 12.5 },
      { who: 'taulade', text: 'Engineers. ...She’s right, though. Four sounds better.', t: 17 },
    ],
  },
];
