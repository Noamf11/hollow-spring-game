// Who is who: the looks of the townsfolk (who appear in more than one zone) and of the people of
// 1912 the echoes show, plus a small helper for writing lines in a row. Pure data and logic.
// The story behind them is in docs/story.md; the format of a look is the one in
// src/game/dialogue/index.js (S2's runtime draws them from it).

// ---------------------------------------------------------------------------- the townsfolk
// The people who stayed in Aiguecreuse-les-Bains after 1979.
export const LOOKS = {
  // Lucienne Bressolier, 79, piano tuner (Pianos Bressolier on the square), Blandine's oldest friend
  lucienne: { age: 'old', build: 'slight', height: 1.58, skin: '#e2c3a6', hair: '#dcd8d0', top: '#6b4f6a', bottom: '#3c3a40', hat: 'scarf', extra: ['glasses', 'bag'] },
  // Gaston Ferrat, 84, the Kursaal's stage manager from 1958 to the night of the water
  gaston: { age: 'old', build: 'heavy', height: 1.72, skin: '#d9b394', hair: '#cfcac2', top: '#4a4f5a', bottom: '#2e2e33', hat: 'cap', extra: ['cane', 'beard'] },
  // Théo Lamourette, 31, pâtissier: came back to close his grandmother's shop, and never did
  theo: { age: 'adult', build: 'average', height: 1.8, skin: '#a8714c', hair: '#2a1d15', top: '#efe9de', bottom: '#3b3f4a', hat: 'none', extra: ['apron'] },
  // Odette Garrigou, 56, mechanic (Garage du Parc); her father Armand built the helper, Bouchon
  odette: { age: 'adult', build: 'heavy', height: 1.68, skin: '#c99a78', hair: '#7a6a5a', top: '#3e5566', bottom: '#3e5566', hat: 'cap', extra: ['gloves'] },
  // Inès Vidalenc, 15, violinist; her grandfather played second violin on the last night
  ines: { age: 'young', build: 'slight', height: 1.62, skin: '#8d5a3b', hair: '#1b1410', top: '#c2563a', bottom: '#2c3442', hat: 'none', extra: ['bag'] },
  // Marcel Tisserand, 78, the baths' night attendant in 1979: the Attendant with the lantern
  marcel: { age: 'old', build: 'slight', height: 1.75, skin: '#d8b8a0', hair: '#e0ddd6', top: '#2f3b4c', bottom: '#2a2d35', hat: 'cap', extra: ['gloves'] },
};

// ---------------------------------------------------------------------------- the people of 1912
// The echoes are made of light: these colours tint them, they are not meant to look solid.
export const ECHO_LOOKS = {
  // Adèle Fontanieu, 29, the engineer who tamed the spring
  adele: { age: 'adult', build: 'slight', height: 1.66, skin: '#e8cdb5', hair: '#5a3a28', top: '#e4dccb', bottom: '#4a4038', hat: 'hat', extra: ['gloves'] },
  // Hippolyte Cazenave-Roul, the founder of the baths and the Kursaal
  founder: { age: 'adult', build: 'heavy', height: 1.8, skin: '#e0bfa5', hair: '#8a8580', top: '#22252c', bottom: '#22252c', hat: 'hat', extra: ['beard', 'cane'] },
  // Félicien Taulade, 44, the composer of the Sigh
  taulade: { age: 'adult', build: 'average', height: 1.7, skin: '#e2c2a8', hair: '#6e6660', top: '#3a3530', bottom: '#2a2725', hat: 'none', extra: ['glasses', 'beard'] },
  // Clémence Vialard, 19, the Kursaal's first organist
  clemence: { age: 'young', build: 'slight', height: 1.6, skin: '#f0d6c0', hair: '#b07a45', top: '#9fb3c8', bottom: '#5a6474', hat: 'none', extra: [] },
  // Baptiste Loubière, foreman of the waterworks
  foreman: { age: 'adult', build: 'heavy', height: 1.76, skin: '#c8a080', hair: '#3a2a20', top: '#6a5a48', bottom: '#4a4038', hat: 'cap', extra: ['beard', 'gloves'] },
  bathAttendant: { age: 'adult', build: 'average', height: 1.64, skin: '#e6c8ae', hair: '#4a3426', top: '#f2efe8', bottom: '#f2efe8', hat: 'scarf', extra: ['apron'] },
  girl: { age: 'young', build: 'slight', height: 1.2, skin: '#eed2bc', hair: '#c89a5a', top: '#d8a0a8', bottom: '#d8a0a8', hat: 'none', extra: [] },
  boy: { age: 'young', build: 'slight', height: 1.25, skin: '#d9b090', hair: '#3a2a1e', top: '#5a6a7a', bottom: '#3a3a3a', hat: 'cap', extra: [] },
  mother: { age: 'adult', build: 'average', height: 1.65, skin: '#e4c6ac', hair: '#3e2c22', top: '#7d6a8a', bottom: '#4a4458', hat: 'hat', extra: ['bag'] },
  waiter: { age: 'adult', build: 'slight', height: 1.74, skin: '#d2aa8a', hair: '#1e1a18', top: '#f2efe8', bottom: '#1e1e22', hat: 'none', extra: ['apron'] },
  usher: { age: 'young', build: 'slight', height: 1.7, skin: '#e0c0a4', hair: '#2a2420', top: '#7a2a2a', bottom: '#22252c', hat: 'cap', extra: ['gloves'] },
  lady: { age: 'adult', build: 'average', height: 1.64, skin: '#eccfb8', hair: '#6a4a30', top: '#b8a07a', bottom: '#b8a07a', hat: 'hat', extra: ['gloves'] },
  gentleman: { age: 'old', build: 'average', height: 1.76, skin: '#dcbca0', hair: '#cfcac2', top: '#2a2c34', bottom: '#2a2c34', hat: 'hat', extra: ['cane'] },
};

// Names shown for the echoes' figures.
export const ECHO_NAMES = {
  adele: 'Adèle Fontanieu', founder: 'Hippolyte Cazenave-Roul', taulade: 'Félicien Taulade',
  clemence: 'Clémence Vialard', foreman: 'Baptiste Loubière',
};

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
