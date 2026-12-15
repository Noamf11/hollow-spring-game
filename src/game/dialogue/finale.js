// The finale's people and its echo (the format: src/game/dialogue/index.js; the story:
// docs/story.md). Pure data. The finale is played in the Kursaal, so everyone here stands in zone
// 'kursaal', at real coordinates (src/world/zones/kursaal.layout.js: the stage floor is y = 0.6, the
// organ console at stage left, x 7.2, z -122.6; the stalls' floor slopes from y -0.4 at the back,
// z -87, to -2.2 at the front, z -113, under the water until the finale drains it).
//
// They all come once the water engine runs (underworks.engine done): the five who stayed, on the
// stage, to hear the Sigh; Marcel joins them once it has been played.
// Missions here: finale.sigh (Lucienne), finale.evening (the water, the last echo, Marcel).
import { LOOKS, figure, seq } from './cast.js';

const Z = 'kursaal';
const LU = 'finale.npc.lucienne', GA = 'finale.npc.gaston', TH = 'finale.npc.theo', OD = 'finale.npc.odette';
const IN = 'finale.npc.ines', MA = 'finale.npc.marcel';
const come = { done: 'underworks.engine' };
const before = { not: { done: 'finale.sigh' } };

export const npcs = [
  {
    // beside the console, holding up an old telephone on a long cord: Blandine is listening
    id: LU, name: 'Lucienne', kind: 'townsfolk', zone: Z, pos: [6.0, 0.6, -121.0], yaw: Math.PI / 2, pose: 'stand',
    look: LOOKS.lucienne, show: come,
    talk: [
      { when: { not: 'story.m13.ready' }, node: 'finale.lucienne.ready' },
      { when: before, node: 'finale.lucienne.wait' },
      { when: { not: { done: 'finale.evening' } }, node: 'finale.lucienne.water' },
      { node: 'finale.lucienne.end' },
    ],
  },
  {
    // back in his box at stage right, looking out over his desk at the stage
    id: GA, name: 'Gaston', kind: 'townsfolk', zone: Z, pos: [-11.8, 0.6, -114.6], yaw: -Math.PI / 2, pose: 'stand',
    look: LOOKS.gaston, show: come,
    talk: [{ when: before, node: 'finale.gaston.standby' }, { node: 'finale.gaston.go' }],
  },
  {
    id: TH, name: 'Théo', kind: 'townsfolk', zone: Z, pos: [-1.8, 0.6, -116.2], yaw: Math.PI, pose: 'stand',
    look: LOOKS.theo, show: come,
    talk: [{ when: before, node: 'finale.theo.cakes' }, { node: 'finale.theo.after' }],
  },
  {
    id: OD, name: 'Odette', kind: 'townsfolk', zone: Z, pos: [-4.2, 0.6, -118.5], yaw: -Math.PI / 2, pose: 'stand',
    look: LOOKS.odette, show: come,
    talk: [{ when: before, node: 'finale.odette.engine' }, { node: 'finale.odette.after' }],
  },
  {
    // with her grandfather's violin, watching the console
    id: IN, name: 'Inès', kind: 'townsfolk', zone: Z, pos: [2.2, 0.6, -117.6], yaw: -0.79, pose: 'stand',
    look: LOOKS.ines, show: come,
    talk: [
      { when: { all: ['story.ines.fourBars', before] }, node: 'finale.ines.four' },
      { when: before, node: 'finale.ines.count' },
      { node: 'finale.ines.after' },
    ],
  },
  {
    // the Attendant, his rounds over: at the front of the stage, lantern dark, watching the water go
    id: MA, name: 'Marcel', kind: 'townsfolk', zone: Z, pos: [0.5, 0.6, -114.2], yaw: Math.PI, pose: 'stand',
    look: LOOKS.marcel, show: { done: 'finale.sigh' },
    talk: [{ when: { not: 'story.m14.marcel' }, node: 'finale.marcel.thanks' }, { node: 'finale.marcel.quiet' }],
  },
];

export const nodes = [
  // mission 13: The evening Sigh
  ...seq('finale.lucienne.ready', [
    [LU, 'There you are. Gaston let us in by the stage door. He had a key all along, the old fox.'],
    [LU, 'Everyone came. Everyone who stayed, anyway. Five people and a robot. A full house, for Aiguecreuse.'],
    [LU, 'Stops from page three. The melody from page four. Then the low note. Four bars.'],
    [LU, 'I’ve got Blandine on the telephone. She’s listening. No pressure.', { set: { 'story.m13.ready': true } }],
  ]),
  ...seq('finale.lucienne.wait', [
    [LU, 'Take your time. She waited forty-seven years; she can wait another minute.'],
    [LU, 'Page three for the stops, page four for the melody. Then hold the low note for four bars.'],
  ]),
  // mission 14: Hollow water
  ...seq('finale.lucienne.water', [
    [LU, 'Look at the water. Look at it go.'],
    [LU, 'Blandine is crying. She says you rushed bar twelve. She’s joking. Mostly.'],
  ]),
  ...seq('finale.lucienne.end', [
    [LU, 'From tomorrow, I’ll play the Sigh every evening. My fingers still work.'],
    [LU, 'And you come back in summer and play it for us. Blandine says so, and I never argue with Blandine.'],
  ]),
  ...seq('finale.gaston.standby', [
    [GA, 'Organ, standby.'],
    [GA, 'I have waited forty-seven years to say the next word. Take your time. But not too much.'],
  ]),
  ...seq('finale.gaston.go', [
    [GA, 'Organ... go. There. Cue complete.'],
    [GA, 'Show’s over. Now I can go home and sit somewhere else for a change.'],
  ]),
  ...seq('finale.theo.cakes', [
    [TH, 'I brought bains-de-mousse for everyone. Is that the plural? Baths-of-foam? Never mind. Cake.'],
    [TH, 'Play well and there’s an extra one. Play badly and there’s also an extra one. I made too many.'],
  ]),
  ...seq('finale.theo.after', [
    [TH, 'I think I’ll open on Sundays again. People might come back now.'],
    [TH, 'You’ll come back, won’t you? I’ll keep one aside. I always do.'],
  ]),
  ...seq('finale.odette.engine', [
    [OD, 'Engine’s running sweet. You can feel it through the boards.'],
    [OD, 'Papa would have stood right here and cried. So I’m doing it for him. Go on, play.'],
  ]),
  ...seq('finale.odette.after', [
    [OD, 'Look at Bouchon. Is he dancing? I didn’t know he could dance.'],
    [OD, 'Papa, you sly old thing. You never told me.'],
  ]),
  ...seq('finale.ines.four', [
    [IN, 'You came! Four bars on the low note, remember. Don’t rush it.'],
    [IN, 'I’ll come in after you, like Grandpa would have. I’ve got his violin.'],
  ]),
  ...seq('finale.ines.count', [
    [IN, 'You came! I’ll count the bars for you on the low note. Out loud. Sorry in advance.'],
    [IN, 'I’ll come in after you, like Grandpa would have. I’ve got his violin.'],
  ]),
  ...seq('finale.ines.after', [
    [IN, 'We did it. Grandpa’s page, played in the Kursaal. I might actually cry.'],
    [IN, 'I’m going to learn the whole Sigh. All five pages. Every evening, on the bandstand.'],
  ]),
  ...seq('finale.marcel.thanks', [
    [MA, 'Evening. I’m Marcel. I believe I’ve walked you to a bench once or twice. Nothing personal.'],
    [MA, 'Forty-seven years of rounds. Water too hot, too high. Somebody had to keep an eye on it.', { choices: [
      { text: 'You kept everyone safe.', next: 'finale.marcel.safe' },
      { text: 'Did you know about the organ?', next: 'finale.marcel.organ' },
    ] }],
  ]),
  ...seq('finale.marcel.safe', [
    [MA, 'I kept people out. Not quite the same thing. But thank you.', { next: 'finale.marcel.lantern' }],
  ]),
  ...seq('finale.marcel.organ', [
    [MA, 'No. I only knew the water got worse after 1958. Nobody listens to the night attendant.', { next: 'finale.marcel.lantern' }],
  ]),
  ...seq('finale.marcel.lantern', [
    [MA, 'The water’s going down. I suppose I can stop my rounds now.'],
    [MA, 'I’ll hang the lantern by the baths’ door. In case anyone ever needs it again.', { set: { 'story.m14.marcel': true } }],
  ]),
  ...seq('finale.marcel.quiet', [
    [MA, 'Go on, the others want you. I’ll stay a while. I like it quiet.'],
    [MA, 'And no running by the pool. Some habits stay.'],
  ]),
];

export const echoes = [
  {
    // the stalls are dry: the opening night of 21 September 1912 fills them, and Adèle looks up
    id: 'finale.echo.inauguration', zone: Z, title: 'The opening night, 1912',
    at: [0, 0.6, -115.5], radius: 12, when: 'finale.waterDown',
    figures: [
      figure('founder', [-2.5, 0.6, -115.2], Math.PI, 'stand'),
      figure('taulade', [-0.5, 0.6, -117.5], Math.PI, 'stand'),
      figure('clemence', [5.2, 0.6, -120.5], -Math.PI / 2, 'stand'),
      figure('adele', [3.2, 0.6, -115.6], Math.PI, 'stand', { path: [[1.8, -114.6, 14]] }),
      figure('lady', [-1.0, -1.3, -100], 0, 'stand', { name: 'A lady in the stalls' }),
      figure('gentleman', [1.0, -1.61, -104.5], 0, 'stand', { name: 'A gentleman in the stalls' }),
    ],
    lines: [
      { who: 'founder', text: 'Ladies and gentlemen: the Kursaal of Aiguecreuse, and its singing spring!', t: 0 },
      { who: 'taulade', text: 'Mademoiselle Vialard, if you please. Bar twelve. And wait for the organ.', t: 5 },
      { who: 'clemence', text: 'One. Two. Three. Four.', t: 10 },
      { who: 'adele', text: 'There. Breathe out.', t: 14 },
      { who: 'adele', text: 'Thank you, whoever you are. Play it every evening. It doesn’t take long.', t: 18 },
    ],
  },
];
