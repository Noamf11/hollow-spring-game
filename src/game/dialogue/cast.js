// Who is who: the looks of the townsfolk (who appear in more than one zone) and of the people of
// 1912 the echoes show, plus a small helper for writing lines in a row. Pure data and logic.
// The story behind them is in docs/story.md; the format of a look is the one in
// src/game/dialogue/index.js (S2's runtime draws them from it).

// ---------------------------------------------------------------------------- the townsfolk
// The few people still about in Aiguecreuse-les-Bains (docs/dive.md: pretty and slightly off).
export const LOOKS = {
  // Dutoit, 40s, the company's man: nervous, sweating, a clipboard he never writes on
  contact: { age: 'adult', build: 'average', height: 1.74, skin: '#d9b394', hair: '#4a3a30', top: '#7a8a96', bottom: '#3c3a40', hat: 'cap', extra: ['bag'] },
  // Mme Rivière, 80s, waters the same flowerpot every hour
  local: { age: 'old', build: 'slight', height: 1.56, skin: '#e2c3a6', hair: '#dcd8d0', top: '#4f5f6a', bottom: '#3c3a40', hat: 'scarf', extra: ['glasses'] },
  // The ones who stayed after 1979, about the square (ambient: a few lines each, no errands):
  // Lucienne Bressolier, 79, piano tuner, at the door of Pianos Bressolier
  lucienne: { age: 'old', build: 'slight', height: 1.58, skin: '#e2c3a6', hair: '#dcd8d0', top: '#6b4f6a', bottom: '#3c3a40', hat: 'scarf', extra: ['glasses', 'bag'] },
  // Théo Lamourette, 31, pâtissier: came back to close his grandmother's shop, and never did
  theo: { age: 'adult', build: 'average', height: 1.8, skin: '#a8714c', hair: '#2a1d15', top: '#efe9de', bottom: '#3b3f4a', hat: 'none', extra: ['apron'] },
  // Odette Garrigou, 56, mechanic at the Garage du Parc
  odette: { age: 'adult', build: 'heavy', height: 1.68, skin: '#c99a78', hair: '#7a6a5a', top: '#3e5566', bottom: '#3e5566', hat: 'cap', extra: ['gloves'] },
  // Inès Vidalenc, 15, violinist; her grandfather played second violin on the last night
  ines: { age: 'young', build: 'slight', height: 1.62, skin: '#8d5a3b', hair: '#1b1410', top: '#c2563a', bottom: '#2c3442', hat: 'none', extra: ['bag'] },
};

// ---------------------------------------------------------------------------- the echoes
// Echoes are the Deep's performers and audiences (built later); their looks and names are kept
// small here so the engine can still draw them.
export const ECHO_LOOKS = {
  performer: { age: 'adult', build: 'average', height: 1.7, skin: '#e2c2a8', hair: '#6e6660', top: '#3a3530', bottom: '#2a2725', hat: 'none', extra: [] },
};
export const ECHO_NAMES = { performer: 'A performer' };

// One figure of an echo. who: a key of ECHO_LOOKS; the figure's id is `who` unless given.
export function figure(who, pos, yaw = 0, pose = 'stand', more = {}) {
  return { id: more.id || who, name: more.name || ECHO_NAMES[who] || who, look: ECHO_LOOKS[who], pos, yaw, pose, ...(more.path ? { path: more.path } : {}) };
}

// ---------------------------------------------------------------------------- lines in a row
// rows: [[speaker, text, extra], ...] -> dialogue nodes with ids id, id.2, id.3 ..., each leading
// to the next, unless it has choices or its own `next` (extra may hold set, choices, next).
export function seq(id, rows) {
  const ids = rows.map((_, i) => (i === 0 ? id : `${id}.${i + 1}`));
  return rows.map(([speaker, text, extra = {}], i) => {
    const node = { id: ids[i], speaker, text, ...extra };
    if (!node.choices && !('next' in extra) && i < rows.length - 1) node.next = ids[i + 1];
    return node;
  });
}

// Facing, as a yaw (radians; 0 faces north, -z): the direction from a point toward another.
export const yawTo = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));
