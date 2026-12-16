// The story's missions, in the one order they are played (docs/dive.md is the design). Each mission
// is an ordinary quest of a zone's quest file (src/game/quests/<zone>.js); this file only says
// which comes after which. Pure logic, no three.js. src/play/systems.js passes every zone's quest
// file through linkFiles() before the quest book reads them, so:
//   - mission n+1 starts once mission n is complete ({ done: <id of mission n> }), and still also
//     waits for its own start if it has one;
//   - the journal lists the missions in story order, and the side quests after them.
// A step already done before its mission starts counts at once, so playing ahead never blocks the
// chain; it just lets the next missions finish quickly.

export const CHAIN = [
  'town.van',            // 1 The van in the square   meet the contact, take the kit, set air station 1
  'greatHall.lamps',     // 2 Light in the hall       the hall is dark; the switch is by the door
  'greatHall.finds',     // 3 The Great Hall          three finds, sent up in the basket
  'kursaal.finds',       // 4 The Kursaal             four finds, the first wrong things
  'kursaal.breach',      // 5 The breach              the hole in the pit floor, and down
  'deep.finds',          // 6 The Deep                four of six district finds
  'deep.escape',         // 7 The Prompter's Book     the last find wakes the city; get out; the van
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
