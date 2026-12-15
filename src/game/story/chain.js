// The story's missions, in the one order they are played (docs/story.md has the table: who gives
// each one, what you learn, which flags it needs). Each mission is an ordinary quest of a zone's
// quest file (src/game/quests/<zone>.js); this file only says which comes after which.
//
// Pure logic, no three.js. src/play/systems.js passes every zone's quest file through linkFiles()
// before the quest book reads them, so:
//   - mission n+1 starts once mission n is complete ({ done: <id of mission n> }), and still also
//     waits for its own start if it has one (the Kursaal's: once the player has been there);
//   - the journal lists the missions in story order, and the side quests (tokens) after them.
// A step already done before its mission starts (a lamp switch flipped early) counts at once, so
// playing ahead never blocks the chain; it just lets the next missions finish quickly.
//
// The Kursaal's two missions are the Kursaal builder's quests (src/game/quests/kursaal.js); their
// ids are the ones that file has today. If they are renamed, change them here too.

export const CHAIN = [
  'greatHall.arrival',     //  1 Blandine's key          talk to Lucienne by the entrance
  'greatHall.lamps',       //  2 Light in the hall
  'greatHall.helper',      //  3 The little helper       Bouchon, the grille, the pump log
  'greatHall.water',       //  4 Warm water              the handwheel, the valve, the pool fills
  'town.square',           //  5 The man on the steps    the first echo; Gaston on the Kursaal steps
  'kursaal.curtain',       //  6 The last concert        fuse, work lights, winch, fire curtain, one note
  'kursaal.score',         //  7 The lost score          two pages of the Sigh in the Kursaal
  'town.pages',            //  8 The rest of the Sigh    three more pages in the town
  'town.buvette',          //  9 The spring pavilion     Odette's key, the tap, the hatch
  'underworks.descent',    // 10 Under the town          the work lamps, Adèle's office
  'underworks.drain',      // 11 The Long Drain          three sluice gates in the right order
  'underworks.engine',     // 12 The water engine        the organ's wind, under the stage
  'finale.sigh',           // 13 The evening Sigh        the stops, the melody, four bars on the low note
  'finale.evening',        // 14 Hollow water            the water goes down; Marcel's last round
];

// Side quests (not in the chain) are listed after every mission in the journal.
const SIDE = 100;

// The start of quest `id`: the mission before it is complete, and its own start (if any) holds.
export function chainStart(id, own, chain = CHAIN) {
  const i = chain.indexOf(id);
  if (i <= 0) return own;
  const prev = { done: chain[i - 1] };
  return own === undefined || own === null || own === true ? prev : { all: [prev, own] };
}

// One quest with its place in the story: a new object, the original is left as it is.
export function linkQuest(q, chain = CHAIN) {
  const i = chain.indexOf(q.id);
  if (i < 0) return { ...q, order: SIDE + (q.order ?? 9) };
  const out = { ...q, order: i + 1 };
  const start = chainStart(q.id, q.start, chain);
  if (start === undefined) delete out.start; else out.start = start;
  return out;
}

// Every zone's quest file ({ quests, notes, ... }), linked. Returns new { quests, notes } objects.
export function linkFiles(files, chain = CHAIN) {
  return files.map((f) => ({ quests: (f.quests || []).map((q) => linkQuest(q, chain)), notes: f.notes || [] }));
}
