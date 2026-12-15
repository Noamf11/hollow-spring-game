// The finale's missions (the format is explained at the top of src/game/quests.js; the story and
// the order are in docs/story.md and src/game/story/chain.js). Pure data.
//
// The finale is played in the Kursaal (its quests belong to zone 'kursaal'; the ids start with
// 'finale.' so they never clash with the Kursaal builder's own). Its positions are real Kursaal
// coordinates (src/world/zones/kursaal.layout.js: the stage floor is y = 0.6; the organ console
// stands at stage left, x 7.2, z -122.6). The finale builder (P4) adds, in the Kursaal:
//   - the stair from the water engine (underworks) up through a trap in the stage;
//   - the whole organ console: stop knobs and keys (the Kursaal's P1 organ plays one key only);
//   - the flags (src/game/story/flags.js, docs/story.md "The finale"):
//       finale.stops       the two stops on page 3 of the Sigh are drawn (Bourdon 16, Flûte douce 8)
//       finale.sighPlayed  the melody of page 4 was played, then the lowest key held four bars
//       finale.waterDown   the water in the stalls has sunk to the floor (set when it ends)
const Z = 'kursaal';
const at = (x, y, z) => ({ zone: Z, pos: [x, y, z] });

export const PLACES = {
  console: at(7.2, 1.5, -122.6),     // the organ console, stage left
  lucienne: at(6.0, 1.5, -121.0),    // Lucienne beside it (src/game/dialogue/finale.js)
  trap: at(0, 1.5, -121.5),          // the stage trap the engine room's stair comes up through (to place)
  stageLip: at(0.5, 1.5, -114.2),    // the front of the stage, over the water; Marcel stands here
  stalls: at(0, 0.0, -100),          // the middle of the stalls
};

export const quests = [
  {
    id: 'finale.sigh', zone: Z, order: 13, title: 'The evening Sigh',
    about: 'Odette: “The stair at the end comes up through a trap in the stage. Go on. They’re all up there waiting, and the organ has its breath back.”',
    steps: [
      { id: 'lucienne', text: 'Climb up to the stage and meet Lucienne at the organ console', done: 'Everyone who stayed has come to listen.',
        when: 'story.m13.ready', target: PLACES.lucienne,
        hints: [{ after: 0, text: 'The stair at the north end of the engine room comes up through a trap in the Kursaal’s stage. Lucienne waits by the console at stage left.', target: PLACES.lucienne }] },
      { id: 'stops', text: 'Draw the stops written on the Sigh’s third page', done: 'Two stops drawn. The organ hums, waiting.',
        when: 'finale.stops', target: PLACES.console,
        hints: [
          { after: 0, text: 'Your journal’s score pages say which stops to draw. Pull those knobs on the console’s sides.' },
          { after: 180, text: 'Page 3 of the Sigh: Bourdon 16 and Flûte douce 8, nothing else.', target: PLACES.console },
        ] },
      { id: 'play', text: 'Play the evening Sigh: the melody, then the low note for four bars', done: 'The Sigh rings through the Kursaal. The low note holds, and holds.',
        when: 'finale.sighPlayed', target: PLACES.console,
        hints: [
          { after: 0, text: 'Page 4 has the melody: five notes up and back down, like a breath. Then hold the lowest key.' },
          { after: 180, text: 'Hold the low note for four bars. Not three. Inès counts them for you.', target: PLACES.console },
        ] },
    ],
  },
  {
    id: 'finale.evening', zone: Z, order: 14, title: 'Hollow water',
    about: 'The low note fills the Kursaal, and under it, very slowly, the water in the stalls begins to sink.',
    steps: [
      { id: 'water', text: 'Watch the water go down', done: 'The stalls are dry, for the first time since 1979.',
        when: 'finale.waterDown', target: PLACES.stageLip,
        hints: [{ after: 0, text: 'Stand at the front of the stage and watch the stalls.', target: PLACES.stageLip }] },
      { id: 'echo', text: 'Watch the stalls of 1912', done: 'The opening night, 1912. Adèle thanked you.',
        when: 'finale.echo.inauguration', target: PLACES.stalls,
        hints: [{ after: 0, text: 'Something is gathering in the stalls as they dry. Stay at the front of the stage.', target: PLACES.stageLip }] },
      { id: 'marcel', text: 'Talk to the old attendant at the front of the stage', done: 'Marcel has finished his rounds.',
        when: 'story.m14.marcel', target: PLACES.stageLip,
        hints: [{ after: 0, text: 'An old man in a navy coat stands at the front of the stage, his lantern dark. It is Marcel.', target: PLACES.stageLip }] },
    ],
  },
];

export const notes = [];
