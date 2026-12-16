// The Deep's missions (docs/dive.md "The Deep"; the districts are in src/game/story/districts.js,
// their places in src/world/zones/deep.layout.js). Pure data; the format is explained at the top
// of src/game/quests.js.
//
// Flags the Deep's story triggers set (src/world/zones/deep.story.js): deep.entered (down through
// the breach), the air stations 4 to 6 (src/game/story/flags.js station(n)), deep.cityAwake (the
// Prompter's Book is lifted), deep.note.book (its last page read), deep.escaped (in the air
// again, above the Deep). The finds set their own flags (src/game/finds.js). The ending is at the
// van: the contact's talk sets story.ending.
import { districtAt } from '../story/districts.js';
import { DEEP_FINDS, LAST, FIND, sentIds, BASKETS } from '../finds.js';
import { PLACES as TOWN } from './town.js';

const Z = 'deep';
const BOOK = FIND[LAST].lies;
// the way out: up the shaft from the Arrival, through the breach into the Kursaal's pit
const SHAFT = { zone: 'deep.shaft', pos: [0, -20, -111] };

export const quests = [
  {
    id: 'deep.finds', zone: Z, order: 1, title: 'The Deep',
    about: 'Under the Kursaal lies a drowned city built of every play and concert ever staged there. Audiences sit frozen in their rows and orchestras play on. Bring up four of the six district finds.',
    steps: [
      { id: 'find', text: 'Find four of the six district valuables', done: 'You have four.',
        when: { count: DEEP_FINDS, min: 4 }, progress: { count: DEEP_FINDS }, target: districtAt('opera'),
        hints: [
          { after: 0, text: 'One lies on the stage of each district: the opera palace, the cabaret, the variety theatre, the rock stage, the big top and the marionette quarter.', target: districtAt('opera') },
          { after: 300, text: 'The opera palace is where the shaft comes down. Its stage is at the north end of the street.', target: FIND['find.deep.operaTiara'].lies },
        ] },
      { id: 'send', text: 'Send them up in the basket at the Arrival', done: 'The company has paid for them.',
        when: { count: sentIds(DEEP_FINDS), min: 4 }, progress: { count: sentIds(DEEP_FINDS) }, target: BASKETS.deep.at,
        hints: [{ after: 0, text: 'A basket hangs by the first air station down here, at the foot of the shaft.', target: BASKETS.deep.at }] },
    ],
  },
  {
    id: 'deep.escape', zone: Z, order: 2, title: 'The Prompter’s Book',
    about: 'The most valuable find lies on the prompter’s stand at the lip of the first stage of all, at the foot of the backdrop cliffs. Taking it wakes the whole city.',
    steps: [
      { id: 'book', text: 'Take the Prompter’s Book from the first stage', done: 'The city wakes. Every performance turns to look at you.',
        when: LAST, target: BOOK,
        hints: [
          { after: 0, text: 'The first stage is the deepest place, at the foot of the backdrop cliffs, past the Crossing and down the Descent.', target: districtAt('cliffs') },
          { after: 240, text: 'The Book lies open on the prompter’s stand at the front of the stage.', target: BOOK },
        ] },
      { id: 'out', text: 'Get out: up through the breach and back into the air', done: 'You break the surface, alive, with the Book.',
        when: 'deep.escaped', target: SHAFT,
        hints: [
          { after: 0, text: 'Do not stop swimming. Breathe at an air station when you must.' },
          { after: 120, text: 'The way out is back through the Opera Street and straight up the shaft, into the Kursaal’s pit.', target: SHAFT },
        ] },
      { id: 'van', text: 'Go to the van and ask Dutoit what the Book is for', done: 'You know what the company wanted, and why it needed a diver.',
        when: 'story.ending', target: TOWN.contact,
        hints: [{ after: 0, text: 'He is waiting at the van in the square.', target: TOWN.contact }] },
    ],
  },
];

export const notes = [
  { id: 'deep.note.book', zone: Z, kind: 'note', title: 'The Prompter’s Book, the last page',
    text: 'Every play ever staged in Aiguecreuse, in the prompter’s hand, and on the last page one line: “The performance continues for as long as someone holds the book.” Under it, in a different hand: “Seven divers. One of them gets out.”' },
];
