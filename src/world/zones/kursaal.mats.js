// kursaal.mats.js: the Kursaal's photographed materials (CC0 surfaces in assets/surfaces, see
// assets/SOURCES.md), added to the game's material set before the zone is built.
//
// Every big surface of the Kursaal is a photograph of a real one (plaster, velvet, boards, rusty
// iron...), not a painted texture: a photo carries the thousand small accidents that make the eye
// believe it. Each gets the slow large-scale variation of withMacro (materials.js), so a 20 m wall
// does not show its 2 m tile.
//
// The names are the surfaces' own, in camelCase (marble_white -> marbleWhite), plus a few variants
// of one photo used in two ways (velvet for seats and for curtains, gold for gilding and for brass).
// Both halves of the Kursaal (front of house and the hall) build with these names.
import * as THREE from 'three';
import { surfaceIndex, loadSurface, photoMaterial } from '../../engine/textures/photo.js';

// [material name, surface, photoMaterial options]
// Colors tint the photo: old buildings are warmer and darker than the clean photo of a sample.
export const KURSAAL_MATERIALS = [
  // walls and ceilings
  ['plasterPainted', 'plaster_painted', { color: 0xe9d6b8, macro: 0.9 }],     // auditorium walls: cream distemper
  ['plasterDamaged', 'plaster_damaged', { color: 0xe0d0bc, macro: 0.8 }],     // the bare brick shows: backstage, corridors
  ['paintPeeling', 'paint_peeling', { color: 0xd8c4b2, macro: 0.7 }],         // walls the water and the damp reached
  ['stucco', 'stucco', { color: 0xe2d2b6, macro: 1.0 }],                      // ceilings, soffits, the cove
  ['wallpaper', 'wallpaper_decrepit', { color: 0xe4d4bc, macro: 0.6 }],       // offices, the stage manager's box
  ['damask', 'damask', { color: 0xa86a5c, macro: 0.5 }],                      // box walls: red silk, faded
  // gold and metal
  ['goldWorn', 'gold_worn', { color: 0xc49a52, metal: true, roughness: 1.15, macro: 0.7 }],   // gilding on plaster: rubbed, dull
  ['brassWorn', 'gold_worn', { color: 0xa8824a, metal: true, roughness: 1.0, macro: 0.5 }],   // brass rails, organ pipes
  ['ironRusty', 'iron_rusty', { color: 0x9a8a7c, metal: true, metalness: 0.35, macro: 0.8 }],                 // fly tower, fire curtain, grid
  // fabric
  ['velvet', 'velvet', { color: 0x8e4238, macro: 0.6 }],                       // seat cushions and backs: faded crimson, dusty
  ['velvetDeep', 'velvet', { color: 0x8a2a2a, macro: 0.8 }],                   // curtains: the same velvet, darker in its folds
  ['carpet', 'carpet_dirty', { color: 0xf0b4a0, macro: 0.8 }],                 // aisles, circles, boxes
  // floors and timber
  ['stageBoards', 'stage_boards', { macro: 0.8, wet: true }],
  ['planksDark', 'planks_dark', { macro: 0.8, wet: true }],
  ['parquet', 'parquet', { macro: 0.6, wet: true }],
  ['seatWood', 'parquet', { color: 0x6e4a32, macro: 0.4 }],                  // the seats' bent-wood back shells: dark walnut
  ['marbleWhite', 'marble_white', { macro: 0.6, wet: true }],
  ['marbleFloor', 'marble_floor', { macro: 0.7, wet: true }],
  ['terrazzoPhoto', 'terrazzo', { macro: 0.7, wet: true }],
  ['tilesDirty', 'tiles_dirty', { macro: 0.5, wet: true }],
  ['concreteOld', 'concrete_old', { color: 0xd6ccbc, macro: 0.9, wet: true }],
  ['cobbles', 'cobbles', { macro: 0.8, wet: true }],
  ['roofTiles', 'roof_tiles', { macro: 0.6 }],
  ['moss', 'moss', { macro: 0.9 }],
];

// One surface at a given size. The files are 1K; on presets with small textures they are scaled
// down while decoding (less memory on an ordinary laptop's graphics card; the picture is
// downsampled by the browser, so it stays clean).
async function loadSized(name, size, anisotropy) {
  if (size >= 1024 || typeof createImageBitmap !== 'function') return loadSurface(name, { anisotropy });
  const idx = await surfaceIndex(), e = idx[name];
  if (!e) throw new Error('no photo surface called ' + name);
  const base = new URL('../../../assets/surfaces/' + name + '/', import.meta.url).href;
  const one = async (file, srgb) => {
    const r = await fetch(base + file);
    if (!r.ok) throw new Error('could not load ' + base + file);
    // flipped while decoding, the way TextureLoader's images are flipped on upload: both ways the
    // picture lands on the surfaces the same way round
    const bmp = await createImageBitmap(await r.blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: 'high', imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bmp);
    t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const [map, normalMap, ormMap] = await Promise.all([one('albedo.webp', true), one('normal.webp', false), one('arm.webp', false)]);
  return { map, normalMap, ormMap, scale: e.size[0] || 1, decal: !!e.decal };
}

// Adds the Kursaal's materials to `mats` (the game's material set, materials.js). size = texture
// size in pixels (the preset's Q.tex), anisotropy as the renderer allows.
export async function addKursaalMaterials(mats, { size = 1024, anisotropy = 4 } = {}) {
  const names = [...new Set(KURSAAL_MATERIALS.map((m) => m[1]))];
  const sets = await Promise.all(names.map((n) => loadSized(n, Math.min(1024, size), anisotropy)));
  const by = Object.fromEntries(names.map((n, i) => [n, sets[i]]));
  for (const [name, surface, opts] of KURSAAL_MATERIALS) if (!mats[name]) mats[name] = photoMaterial(name, by[surface], opts);
  // The laylight's obscured glass: the window glass, but under its own name, so (unlike 'glass',
  // see NO_SHADOW in builder.js) it casts a shadow: the sun comes into the auditorium as beams
  // through the broken panes only, not as one column through the whole oval.
  if (!mats.glassLaylight && mats.glass) mats.glassLaylight = mats.glass;
  return mats;
}
