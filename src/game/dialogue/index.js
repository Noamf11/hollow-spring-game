// The story's cast: the townsfolk who stayed, the lines they say, and the echoes of 1912.
// docs/story.md tells the story; this is it as data, one file per zone, merged here.
// Pure data, no three.js. The runtime (dialogue engine, figures, dialogue box) reads CAST.
//
// A townsperson:
//   { id: 'greatHall.npc.lucienne', name, kind: 'townsfolk', zone, pos: [x, y, z], yaw, pose,
//     look: { age, build, height, skin, hair, top, bottom, hat, extra }, show: condition,
//     talk: [{ when: condition, node }, ..., { node }] }      the first entry whose `when` holds wins
// A line:  { id, speaker: npc id | 'player', text, set: { flag: value }, choices: [{ text, next,
//            need: condition, set }], next }                  no next and no choices: the talk ends
// An echo: { id, zone, title, at: [x, y, z], radius, when: condition, figures: [{ id, name, look,
//            pos, yaw, pose, path: [[x, z, t], ...] }], lines: [{ who, text, t }], set }
// Positions are metres, y = the floor under the figure; yaw is radians, 0 faces north (-z).
// Conditions are the quest system's (src/game/quests.js check(), with quests.ctx, which also answers
// { done: questId }). The runtime sets `seen:<node id>` for every line shown and the echo's id once
// it has played to the end. Every flag a condition here waits for is set by a line, an echo, or a
// zone (src/game/story/flags.js lists the zones' ones; tests/unit/story.test.js checks it all).
import * as greatHall from './greatHall.js';
import * as kursaal from './kursaal.js';
import * as town from './town.js';
import * as underworks from './underworks.js';
import * as finale from './finale.js';

const PARTS = [greatHall, kursaal, town, underworks, finale];

export const CAST = {
  npcs: PARTS.flatMap((p) => p.npcs),
  nodes: PARTS.flatMap((p) => p.nodes),
  echoes: PARTS.flatMap((p) => p.echoes),
};
