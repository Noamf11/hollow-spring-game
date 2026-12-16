// What you can do in the baths' entrance hall (zone `bathsEntrance`). Both doors of the way in
// stand open from the start (`bathsEntrance.streetDoor`, `greatHall.southDoor`; built open, see
// zone.doors): nothing here closes them. The last ticket on the booth's roll can be read.
import { T } from './town.layout.js';

const Z = 'bathsEntrance';
const E = T.entranceHall;

export function playBathsEntrance(play, zone, game) {
  zone.title ??= 'the baths\u2019 entrance hall';

  // the ticket roll on the booth's counter: the last ticket, half torn off
  const [bx, bz] = E.booth;
  play.thing({
    id: Z + '.ticket', zone: Z, pos: [bx + 0.5, T.y.floor + 1.12, bz + 0.6], radius: 0.18,
    prompt: () => ({ key: 'E', text: 'Read the ticket' }),
    use: () => { if (game.ui) game.ui.toast('GRANDS BAINS — 2e classe — bain simple, 0 fr 75. No. 004117, half torn off the roll.', 4); },
  });
}
