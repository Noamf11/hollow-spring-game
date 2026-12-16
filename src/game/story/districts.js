// The Deep's districts, as the story tells them (docs/dive.md). Pure data, no three.js.
//
// Where they are comes from the Deep's own plan (src/world/zones/deep.layout.js, which several
// builders share): the ids, the zones `deep.<id>` and the boxes are the layout's; this file only
// adds what the story says about each one, and a point to mark on the map (`centre`: the middle
// of the district's box, a little above its streets; the Crossing's own centre where it has one).
import { DEEP } from '../../world/zones/deep.layout.js';

const ABOUT = {
  opera: 'Straight under the Kursaal, where the shaft comes down: a gilded opera house grown into a street of boxes and stairs. A full audience sits in evening dress; the orchestra plays the opening night of 1912 for ever.',
  cabaret: 'Little tables with lamps, a bar, a jazz band on a round stage, dancers stopped mid-step. The crowd copies whatever moves.',
  variety: 'Neon letters, a magician’s cabinet, a ventriloquist’s chair, rows of plush seats. The compère’s microphone still crackles.',
  rock: 'Scaffold towers, amplifier stacks like buildings, a crowd with lighters held up in the dark. The music skips like a scratched record.',
  circus: 'A striped tent the size of a cathedral, its dome holding a bubble of trapped air. A ring, wagons, a trapeze still swinging.',
  marionette: 'A crowd of little puppet theatres in the dark under the town, their strings running up out of sight. Some strings are not attached to puppets.',
  crossing: 'A round plaza like an orchestra pit seen from above, where every avenue meets.',
  cliffs: 'Painted backdrops as tall as cliffs, skies and forests and palaces, hung from nothing. At their foot, deepest of all, the first stage of all, with the Prompter’s Book.',
};

const centreOf = (d) => {
  const a = d.area;
  if (d.centre) return [d.centre.x, d.floor + 1.5, d.centre.z];
  return [+((a.x0 + a.x1) / 2).toFixed(1), d.floor + 1.5, +((a.z0 + a.z1) / 2).toFixed(1)];
};

export const DISTRICTS = Object.entries(DEEP.districts).map(([id, d]) => ({
  id, zone: d.zone, name: d.title, year: d.year, built: !!d.built, centre: centreOf(d), about: ABOUT[id] || '',
}));

export const DISTRICT = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));
export const DEEP_ZONES = DISTRICTS.map((d) => d.zone);
// A district as a map target ({ zone, pos }) for the quests' hints.
export const districtAt = (id) => ({ zone: DISTRICT[id].zone, pos: DISTRICT[id].centre });
