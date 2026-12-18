// street.mats.js: the photographed materials of Rue Tiède and the Hôtel des Cures (CC0 surfaces
// in assets/surfaces, see assets/SOURCES.md), added to the game's material set before the two
// zones are built.
//
// Made the same way as the Kursaal front's (kursaal.front.mats.js): the material exists at once
// and its pictures fill in when they arrive, so a zone can be built before they are loaded;
// main.js may wait for the returned promise so the first picture already shows them.
// Each one is only made if the set has none of that name yet (another zone may share it).
//
// Several materials take a vertex colour (vertexColors): one photo, many paints. The houses of
// the south row are each their own colour of plaster (ochre, rose, sage), the shopfronts each
// their own paint, the shutters faded in their own way; all of one kind stay one draw call.
import * as THREE from 'three';
import { patchStandard, withMacro } from '../../engine/materials.js';

const SURF = new URL('../../../assets/surfaces/', import.meta.url).href;

// name: [photo surface, metres one picture covers, options] (as in kursaal.front.mats.js)
export const STREET_SURFACES = {
  // the ground: granite flags on the sidewalks and curbs, setts on the roadway
  paving: ['granite_paving', 2.3, { color: 0xc8bba4, roughness: 0.92, macro: 1, wet: true, normalScale: 0.8 }],
  curbStone: ['granite_paving', 1.1, { color: 0xb8ae9e, roughness: 0.85, macro: 0.6, wet: true }],
  setts: ['cobbles', 0.85, { color: 0xb2a690, roughness: 0.9, macro: 1, wet: true }],
  // walls: plaster in each house's own colour, the hotel's red brick, cream stone dressings
  housePlaster: ['plaster_painted', 2.0, { vertexColors: true, macro: 0.95 }],
  houseDamp: ['plaster_damaged', 1.85, { vertexColors: true, macro: 0.8 }],
  brickRed: ['brick_red', 1.0, { color: 0xd2b8a6, roughness: 0.95, macro: 0.85 }],
  dressStone: ['marble_white', 1.5, { color: 0xd8c8a8, roughness: 0.95, macro: 0.9 }],
  // the shopfronts' timber and the shutters: old painted boards, each in its own colour. (The
  // peeling-paint photo, tinted, read as camouflage: half of it is bare wood in wavy streaks.)
  shopWood: ['planks_dark', 1.2, { vertexColors: true, roughness: 0.9, macro: 0.5 }],
  // iron: the shops' roll shutters, the fire brigade's fence, the bottle-green ironwork
  rollShutter: ['shutter_rusty', 1.9, { color: 0x9a8e82, metal: true, roughness: 0.95, macro: 0.6 }],
  fenceIron: ['corrugated_iron', 1.8, { color: 0xb8b0a4, metal: true, roughness: 0.9, macro: 0.7 }],
  ironGreen: ['iron_rusty', 1.0, { color: 0x5a7a62, metal: true, roughness: 0.8, macro: 0.5 }],
  slate: ['roof_tiles', 1.4, { color: 0x7c7e86, roughness: 0.8, macro: 0.7 }],
  // hessian sandbags, and the shops' window displays (velvet on the display shelves)
  sacking: ['carpet_dirty', 0.5, { color: 0xc8a888, roughness: 1, macro: 0.4 }],
  display: ['velvet', 0.4, { vertexColors: true, roughness: 1, macro: 0.4 }],
};

const loaded = new Map();     // surface -> { map, normalMap, ormMap, ready }
function surface(name, aniso) {
  if (loaded.has(name)) return loaded.get(name);
  const L = new THREE.TextureLoader();
  const one = (file, srgb) => {
    let done;
    const ready = new Promise((r) => { done = r; });
    // a missing picture leaves the material plain rather than stopping the game
    const t = L.load(`${SURF}${name}/${file}.webp`, () => done(), undefined, () => { console.warn('Hollow Spring: missing surface ' + name + '/' + file); done(); });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    return { t, ready };
  };
  const a = one('albedo', true), n = one('normal', false), o = one('arm', false);
  const e = { map: a.t, normalMap: n.t, ormMap: o.t, ready: Promise.all([a.ready, n.ready, o.ready]) };
  loaded.set(name, e);
  return e;
}

function photo(name, src, size, o, aniso) {
  const t = surface(src, aniso);
  const m = new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.ormMap, metalnessMap: o.metal ? t.ormMap : null,
    aoMap: t.ormMap, aoMapIntensity: 0.8, roughness: o.roughness ?? 1, metalness: o.metal ? 1 : 0,
    color: o.color ?? 0xffffff, envMapIntensity: o.env ?? 1, vertexColors: !!o.vertexColors,
  });
  m.aoMap.channel = 0;
  if (o.normalScale) m.normalScale.setScalar(o.normalScale);
  m.name = name; m.userData.texScale = size;
  patchStandard(m);
  if (o.macro) withMacro(m, o.macro, { wet: !!o.wet });
  return { m, ready: t.ready };
}

const plain = (mats, name, o) => {
  if (mats[name]) return;
  const m = new THREE.MeshStandardMaterial(o);
  m.name = name; m.userData.texScale = 1;
  mats[name] = patchStandard(m);
};

// Makes every street material the set lacks; resolves when their pictures have arrived.
export function streetMaterials(mats, { aniso = 4 } = {}) {
  const waits = [];
  for (const [name, [src, size, o]] of Object.entries(STREET_SURFACES)) {
    if (mats[name]) continue;
    const { m, ready } = photo(name, src, size, o, aniso);
    mats[name] = m; waits.push(ready);
  }
  // The dark of a room behind a window: what the eye sees through old glass from the street is
  // mostly shadow, a little warmer and lighter at the top where the ceiling catches the sky.
  plain(mats, 'roomDark', { color: 0x2a231d, roughness: 1, vertexColors: true });
  // Zinc: gutters, downpipes, the marquee's frame, flashing.
  plain(mats, 'zinc', { color: 0x8a8a84, metalness: 0.7, roughness: 0.55 });
  // Enamel: the black fascia of a sign, the white of an enamel plate (vertex colour).
  plain(mats, 'enamel', { color: 0xffffff, roughness: 0.35, vertexColors: true });
  // Curtains: cotton and lace, faded (vertex colour).
  plain(mats, 'curtain', { color: 0xffffff, roughness: 0.95, vertexColors: true, side: THREE.DoubleSide });
  mats.curtain.userData.lightmap = false;   // thin cards seen from both sides (see materials.js leaf)
  return Promise.all(waits);
}
