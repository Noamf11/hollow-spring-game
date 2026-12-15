// The underworks' people and echoes (the format: src/game/dialogue/index.js; the story:
// docs/story.md). Pure data.
//
// The underworks are not built yet (P4). Every position here is TO PLACE: metres from the
// underworks zone's origin, taken as the foot of the ladder under the buvette's hatch (the same
// origin as the places in src/game/quests/underworks.js). The builder moves each one onto its place:
//   Odette                       beside the foot of the ladder, looking up the gallery
//   echo 'underworks.echo.logbook'   at the desk in Adèle's office (door marked A. FONTANIEU)
//   echo 'underworks.echo.gates'     in front of the three sluice gates of the Long Drain
//   echo 'underworks.echo.engine'    round the water engine, under the Kursaal's stage
//
// Missions here: underworks.descent, underworks.drain, underworks.engine (Odette gives the hints).
import { LOOKS, figure, seq } from './cast.js';

const Z = 'underworks';
const OD = 'underworks.npc.odette';

export const npcs = [
  {
    id: OD, name: 'Odette', kind: 'townsfolk', zone: Z, pos: [1.5, 0, 1.0], yaw: 0, pose: 'stand',
    look: LOOKS.odette,
    show: { all: [{ done: 'town.buvette' }, { not: { done: 'underworks.engine' } }] },
    talk: [
      { when: { not: { done: 'underworks.descent' } }, node: 'underworks.odette.down' },
      { when: { not: { done: 'underworks.drain' } }, node: 'underworks.odette.gates' },
      { node: 'underworks.odette.engine' },
    ],
  },
];

export const nodes = [
  // mission 10: Under the town
  ...seq('underworks.odette.down', [
    [OD, 'Well. Papa would have given his left hand to stand here.'],
    [OD, 'Work lamps first. People in 1912 liked big switches. Look along the wall.'],
    [OD, 'And there’s a door down the west passage with a name painted on it. Fontanieu.'],
  ]),
  // mission 11: The Long Drain
  ...seq('underworks.odette.gates', [
    [OD, 'Three gates on the Long Drain. Old sluices are fussy about their order.'],
    [OD, 'Open them wrong and the channel chokes. Shut them and try again. No harm done, just a lot of gurgling.'],
  ]),
  // mission 12: The water engine
  ...seq('underworks.odette.engine', [
    [OD, 'Hear that? Forty-seven years of water, going home to the river.'],
    [OD, 'Now the engine, under the Kursaal’s stage. Feed valve, hand pump, brake. Like Papa’s old tractor, only bigger.'],
  ]),
];

export const echoes = [
  {
    // Adèle at her desk, the day before the Kursaal opened, writing the instructions down
    id: 'underworks.echo.logbook', zone: Z, title: 'Adèle’s last entry, 1912',
    at: [-9, 0, -11], radius: 4, when: { done: 'town.buvette' },
    figures: [figure('adele', [-9.0, 0, -12.0], 0, 'sit')],
    lines: [
      { who: 'adele', text: 'Twentieth of September, 1912. The Kursaal opens tomorrow. The engine runs sweet.', t: 0 },
      { who: 'adele', text: 'If the evening Sigh ever stops, whoever you are: first open the Long Drain.', t: 5 },
      { who: 'adele', text: 'Then wake the engine under the stage. Then play. Four bars on the low note.', t: 10 },
      { who: 'adele', text: 'And somebody, please, tell the founder it was never only about the music.', t: 15 },
    ],
  },
  {
    // the order of the three sluice gates, told in passing
    id: 'underworks.echo.gates', zone: Z, title: 'Testing the gates, 1912',
    at: [0, 0, -30], radius: 7, when: { done: 'underworks.descent' },
    figures: [
      figure('adele', [-1.5, 0, -27.8], 0, 'stand'),
      figure('foreman', [1.2, 0, -28.2], 0.4, 'stand'),
    ],
    lines: [
      { who: 'foreman', text: 'Which one first, Mademoiselle? They all look alike in this light.', t: 0 },
      { who: 'adele', text: 'The Lion, then the Lyre, then the Spring. Downstream to upstream, always.', t: 3.5 },
      { who: 'foreman', text: 'And the other way round?', t: 8.5 },
      { who: 'adele', text: 'The channel chokes, and you get very wet. Lion, Lyre, Spring, Baptiste.', t: 10.5 },
      { who: 'foreman', text: 'Lion, Lyre, Spring. Like a little song.', t: 15 },
    ],
  },
  {
    // the engine starts: the spring's lungs take their first breath
    id: 'underworks.echo.engine', zone: Z, title: 'First breath, 1912',
    at: [0, 0, -70], radius: 7, when: 'underworks.engineRunning',
    figures: [
      figure('foreman', [1.8, 0, -67.5], Math.PI / 2, 'work'),
      figure('adele', [-1.2, 0, -67.8], 0, 'stand'),
      figure('taulade', [0.2, 0, -66.4], 0, 'stand'),
    ],
    lines: [
      { who: 'foreman', text: 'She’s turning! Listen to her go!', t: 0 },
      { who: 'adele', text: 'It’s breathing. Every stroke sends air up to the pipes.', t: 3 },
      { who: 'taulade', text: 'And every breath carries a little of the spring away. Mademoiselle, you have built an instrument that drains.', t: 7 },
      { who: 'adele', text: 'I’ve built lungs, Maître. You write the breathing.', t: 13.5 },
    ],
  },
];
