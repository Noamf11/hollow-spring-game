// The front of house's own materials: photographed surfaces (CC0, assets/surfaces, see
// assets/SOURCES.md) for every big surface, plus mirror glass and chandelier crystal.
//
// Why here and not in materials.js: the zone is built synchronously from a material set, but
// photographs arrive over the network. So the materials are made at once (their pictures fill
// in when they arrive), and main.js may wait for `frontMaterials(...)` before building, so the
// first picture and the bounce-light bake already see the photographs. If nobody waits, nothing
// breaks: the zone builds, and the surfaces sharpen a moment later.
// Each material is only made if the set does not have one of that name yet, so the hall's builder
// can share or replace any of them.
import * as THREE from 'three';
import { patchStandard, withMacro } from '../../engine/materials.js';

const SURF = new URL('../../../assets/surfaces/', import.meta.url).href;

// name: [photo surface, metres one picture covers, options]. The sizes are the photographs' real
// sizes (assets/surfaces/index.json) unless a room wants them laid bigger: the foyer's marble
// squares are laid 0.6 m (the photo's are 0.375 m: a vestibule floor, not a grand foyer).
//   color: a tint (old buildings are warmer and darker than white); macro: slow variation over
//   metres so a 24 m floor never shows its tile (materials.js withMacro); wet: the floor can be
//   soaked (puddles); metal: the photo's blue channel says where it is metal (gilding, brass).
export const FRONT_SURFACES = {
  foyerMarble: ['marble_floor', 4.8, { roughness: 0.62, macro: 1, wet: true, normalScale: 0.7 }],
  borderMarble: ['marble_floor', 4.8, { color: 0x6a6258, roughness: 0.55, macro: 0.8, wet: true, normalScale: 0.6 }],
  // the same dark stone standing up (dados, the landing's block, strings, pedestals): a veined slab,
  // not the floor's squares, which on a wall read as tiles
  plinthMarble: ['marble_white', 1.4, { color: 0x5e5449, roughness: 0.42, macro: 0.85, normalScale: 0.5 }],
  terrazzo58: ['terrazzo', 2.0, { vertexColors: true, roughness: 0.75, macro: 0.9, wet: true }],
  ashlar: ['marble_white', 1.5, { color: 0xe6d8c0, macro: 0.9 }],
  stepStone: ['marble_white', 2.6, { color: 0xd2c4ac, roughness: 0.95, macro: 1 }],
  plasterCream: ['plaster_painted', 2.0, { color: 0xe8d6b4, macro: 0.85 }],
  plasterDamp: ['plaster_damaged', 1.85, { color: 0xdccbab, macro: 0.7 }],
  stuccoCeiling: ['stucco', 2.0, { color: 0xeadcc2, macro: 0.8 }],
  oakParquet: ['parquet', 3.4, { color: 0xc9a27a, roughness: 0.8, macro: 0.7 }],
  carpetRunner: ['velvet', 0.6, { color: 0x8a2c2a, roughness: 1, macro: 0.6 }],
  damaskWall: ['damask', 0.42, { color: 0xb05a4c, macro: 0.6 }],
  velvetRed: ['velvet', 0.3, { color: 0xb0423a, macro: 0.4 }],
  giltLeaf: ['gold_worn', 0.8, { color: 0xc8963c, metal: true, roughness: 0.75, macro: 0.5, env: 1.2 }],
  brass58: ['gold_worn', 0.6, { color: 0xb88a48, metal: true, roughness: 0.65, macro: 0.4, env: 1.1 }],
  oakDoor: ['planks_dark', 2.0, { color: 0xb08460, roughness: 0.8, macro: 0.6 }],
  ironRusty: ['iron_rusty', 1.0, { metal: true, roughness: 0.85, macro: 0.5 }],
  cobbleSet: ['cobbles', 1.0, { roughness: 0.95, macro: 1, wet: true }],
};

const loaded = new Map();     // surface -> { map, normalMap, ormMap, ready: Promise }
function surface(name, aniso) {
  if (loaded.has(name)) return loaded.get(name);
  const L = new THREE.TextureLoader();
  // The texture exists at once (empty); `ready` says when its picture is in.
  const one = (file, srgb) => {
    let done;
    const ready = new Promise((r) => { done = r; });
    // a picture that cannot be found leaves the material plain rather than stopping the game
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

// A standard material on a photographed surface, the same recipe as photo.js photoMaterial.
function photo(name, src, size, o, aniso) {
  const t = surface(src, aniso);
  const m = new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.ormMap, metalnessMap: o.metal ? t.ormMap : null,
    aoMap: t.ormMap, aoMapIntensity: 0.8, roughness: o.roughness ?? 1, metalness: o.metal ? 1 : 0,
    color: o.color ?? 0xffffff, envMapIntensity: o.env ?? 1, vertexColors: !!o.vertexColors,
  });
  m.aoMap.channel = 0;              // the photo's own occlusion is tiled with its colour
  if (o.normalScale) m.normalScale.setScalar(o.normalScale);
  m.name = name; m.userData.texScale = size;
  patchStandard(m);
  if (o.macro) withMacro(m, o.macro, { wet: !!o.wet });
  return { m, ready: t.ready };
}

// Makes every front-of-house material the set lacks. Returns a promise that resolves when their
// pictures have arrived. (In Node, for the unit tests, the set already answers every name.)
export function frontMaterials(mats, { aniso = 4 } = {}) {
  const waits = [];
  for (const [name, [src, size, o]] of Object.entries(FRONT_SURFACES)) {
    if (mats[name]) continue;
    const { m, ready } = photo(name, src, size, o, aniso);
    mats[name] = m; waits.push(ready);
  }
  // Mirror glass: silvered, nearly a perfect reflector, a little warm and dimmed by age. Medium
  // shows the room's reflection photo in it (box-projected, so it stays put as you walk); ultra
  // draws a true mirror image on top (see kursaal.front.mirror.js).
  if (!mats.mirrorGlass) {
    const m = new THREE.MeshStandardMaterial({ color: 0xbdb5a6, metalness: 1, roughness: 0.06, envMapIntensity: 1 });
    m.name = 'mirrorGlass'; m.userData.texScale = 1; mats.mirrorGlass = patchStandard(m);
  }
  // Mirror silver gone: where damp got behind the glass, the silver turned grey-brown and dull.
  if (!mats.mirrorFoxed) {
    const m = new THREE.MeshStandardMaterial({ color: 0x5c5448, metalness: 0.6, roughness: 0.45 });
    m.name = 'mirrorFoxed'; m.userData.texScale = 1; mats.mirrorFoxed = patchStandard(m);
  }
  // Cut crystal: clear, so what you see is reflection and sparkle. Drawn opaque with a bright,
  // sharp reflection (a cheap stand-in for real refraction): the facets flash in the sun.
  if (!mats.crystal) {
    const m = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, metalness: 0.85, roughness: 0.04, envMapIntensity: 2.2, flatShading: true });
    m.name = 'crystal'; m.userData.texScale = 1; mats.crystal = patchStandard(m);
  }
  // Green scagliola ("verde antico") for the foyer's columns: the painted marble of the set,
  // polished, darker and green, so the columns read against the cream walls.
  if (!mats.verdeMarble && mats.marble) {
    const src = mats.marble;
    const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, roughness: 0.4, metalness: 0, color: 0x6f8f7a, envMapIntensity: 1.2 });
    m.name = 'verdeMarble'; m.userData.texScale = src.userData.texScale || 1;
    mats.verdeMarble = patchStandard(m); withMacro(m, 0.5);
  }
  // Blank card and paper: the printed matter (posters, programmes, the evening's board) is drawn
  // later by code; until then each panel shows plain aged paper.
  if (!mats.printBlank) {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.9 });
    m.name = 'printBlank'; m.userData.texScale = 1; mats.printBlank = patchStandard(m);
  }
  // Black felt of the letter board ("Ce soir"), and the dark glass of the kiosk's back.
  if (!mats.felt) {
    const m = new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.95 });
    m.name = 'felt'; m.userData.texScale = 1; mats.felt = patchStandard(m);
  }
  return Promise.all(waits);
}
