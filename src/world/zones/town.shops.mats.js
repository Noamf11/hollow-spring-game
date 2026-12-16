// The materials of the buildings round the square (town.shops.js).
//
// Every one is a photographed CC0 surface the game already loads for the Kursaal (assets/surfaces,
// see assets/SOURCES.md), re-used under a new name with its own settings: the same pictures on the
// graphics card, no new download and no new texture memory. Most take a colour per piece (vertex
// colours, the builder's `tint`), so the ochre, rose and sage houses, the green and black shop
// woodwork and the bottle-green ironwork are each ONE material and one draw call, not one per colour.
//
// Made at once and synchronously (the builder needs them by name while it builds); if the Kursaal's
// photographs are not in the set yet (a unit test's stand-in set), the new material falls back to
// plain colour and still works.
import * as THREE from 'three';
import { patchStandard, withMacro } from '../../engine/materials.js';

// name: [the Kursaal material whose photographs it shares, options]
//   color: the base tint (the piece's own tint multiplies it); tinted: takes a colour per piece;
//   roughness, metal, macro (slow variation over metres, materials.js withMacro), wet
const SHOP_MATERIALS = {
  tsPlaster: ['plasterPainted', { tinted: true, macro: 0.9 }],                       // house walls, each house its colour
  tsPlasterOld: ['paintPeeling', { tinted: true, macro: 0.8 }],                      // ground floors, side walls, damp interiors
  tsStone: ['stucco', { tinted: true, color: 0xe0cba4, macro: 1.0 }],                // the 1912 cream sandstone: colonnade, dressings
  tsWood: ['planksDark', { tinted: true, roughness: 0.85, macro: 0.6 }],             // shopfronts, doors, shutters, frames (painted)
  tsTile: ['tilesDirty', { tinted: true, roughness: 0.35, macro: 0.4, env: 1.2 }],   // glazed tiles: the pâtisserie's green front
  tsMetal: ['ironRusty', { tinted: true, metal: true, metalness: 0.35, macro: 0.7 }],  // ironwork painted bottle green, flaking
  tsLead: ['concreteOld', { tinted: true, color: 0x9a9ea0, roughness: 0.9, macro: 0.9, wet: true }],   // lead and zinc roofs, flags
  tsFloor: ['parquet', { tinted: true, macro: 0.6 }],                                // the shops' and the flat's floors
  tsCloth: ['velvet', { tinted: true, noMap: true, roughness: 0.95, macro: 0.5 }],    // canvas, curtains, sacks: the weave without the red
  tsPaper: [null, { tinted: true, roughness: 0.92, env: 0.4 }],                       // paper: matte (a glossy sheet on the ground shines like a mirror)
};

// Plain painted or lacquered surfaces with no photograph: the pianos' black lacquer, the range's
// cream enamel, the petrol pump's red paint. Smooth, so they reflect the room.
const GLOSS = { name: 'tsGloss', color: 0xffffff, roughness: 0.28, env: 1.0 };

export function addShopMaterials(mats) {
  for (const [name, [base, o]] of Object.entries(SHOP_MATERIALS)) {
    if (has(mats, name)) continue;
    const s = base && has(mats, base) ? mats[base] : null;
    const m = new THREE.MeshStandardMaterial({
      map: s && !o.noMap ? s.map : null, normalMap: s ? s.normalMap : null,
      roughnessMap: s ? s.roughnessMap : null, metalnessMap: o.metal && s ? s.roughnessMap : null,
      aoMap: s ? s.aoMap : null, aoMapIntensity: 0.8,
      roughness: o.roughness ?? 1, metalness: o.metal ? (o.metalness ?? 1) : 0,
      color: o.color ?? 0xffffff, envMapIntensity: o.env ?? 1, vertexColors: !!o.tinted,
    });
    if (s && s.normalScale) m.normalScale.copy(s.normalScale);
    m.name = name;
    m.userData.texScale = (s && s.userData.texScale) || 1;
    patchStandard(m);
    if (o.macro) withMacro(m, o.macro, { wet: !!o.wet });
    mats[name] = m;
  }
  if (!has(mats, GLOSS.name)) {
    const m = new THREE.MeshStandardMaterial({ color: GLOSS.color, roughness: GLOSS.roughness, metalness: 0, envMapIntensity: GLOSS.env, vertexColors: true });
    m.name = GLOSS.name; m.userData.texScale = 1;
    mats[GLOSS.name] = patchStandard(m);
  }
  return mats;
}

// (`in` first: a test's stand-in set answers every name it is asked for, but has none of its own)
function has(mats, name) { return name in mats && !!mats[name]; }

// The colours, as tints of the photographs (1 = the photo's own colour). Linear-ish multipliers.
export const TINTS = {
  ochre: [1.0, 0.8, 0.52], rose: [1.0, 0.74, 0.66], sage: [0.78, 0.86, 0.72], cream: [1.0, 0.93, 0.8],
  greyBlue: [0.78, 0.82, 0.86], umber: [0.82, 0.68, 0.52],
  shopGreen: [0.28, 0.42, 0.33], shopBlack: [0.18, 0.18, 0.17], shopRed: [0.55, 0.18, 0.14], shopCream: [0.95, 0.9, 0.78],
  shutterGreen: [0.42, 0.56, 0.44], shutterGrey: [0.66, 0.68, 0.66], shutterBrown: [0.56, 0.42, 0.3], shutterBlue: [0.46, 0.56, 0.64],
  bottleGreen: [0.38, 0.55, 0.42], iron: [0.55, 0.52, 0.5],
  tileGreen: [0.5, 1.0, 0.72], tileCream: [1.0, 0.96, 0.86], tileWhite: [1.05, 1.05, 1.02],
  stone: [1, 1, 1], stoneDark: [0.78, 0.74, 0.68], stoneFloor: [0.74, 0.71, 0.66],
  lead: [1, 1, 1], zinc: [0.9, 0.94, 0.98],
  oak: [1.0, 0.86, 0.7], walnut: [0.62, 0.48, 0.38], pine: [1.15, 1.0, 0.82],
  lacquer: [0.035, 0.032, 0.03], ivory: [0.93, 0.9, 0.82], enamel: [0.92, 0.88, 0.78], pumpRed: [0.62, 0.09, 0.07],
  curtainRed: [0.75, 0.32, 0.28], curtainGreen: [0.42, 0.55, 0.42], curtainCream: [1.25, 1.12, 0.95], curtainBlue: [0.45, 0.52, 0.7],
  roomDark: [0.16, 0.14, 0.12],
};
