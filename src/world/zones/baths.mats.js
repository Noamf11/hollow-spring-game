// The baths block's own materials, outside and in the entrance hall: photographed surfaces (CC0,
// assets/surfaces, see assets/SOURCES.md) for every big surface, plus a few made in code (the
// wire safety mesh over the broken dome, the steam).
//
// Made the same way as the Kursaal front's (kursaal.front.mats.js): the materials exist at once
// and their pictures fill in when they arrive; main.js may wait for the promise so the first
// picture already shows them. A name the set already has is left alone, so another builder can
// share or replace any of them.
import * as THREE from 'three';
import { patchStandard, withMacro } from '../../engine/materials.js';

const SURF = new URL('../../../assets/surfaces/', import.meta.url).href;

// name: [photo surface, metres one picture covers, options] (as in kursaal.front.mats.js)
//   color tints the photo: the 1910 sandstone is cream, warmer and darker than the clean sample;
//   macro: slow variation over metres, so a 40 m wall never shows its 3 m tile.
export const BATH_SURFACES = {
  bathStone: ['sandstone_blocks', 3.0, { color: 0xf0dcb8, macro: 1, normalScale: 0.9 }],          // the steam wing, the gables, the street front
  bathDress: ['marble_white', 1.6, { color: 0xdccaa6, roughness: 1.05, macro: 0.9 }],              // copings, cornices, sills: dressed stone
  bathBrick: ['brick_factory', 1.5, { color: 0xd8b8a0, macro: 1 }],                                // the boiler house, the laundry, chimneys
  bathLead: ['concrete_old', 2.4, { color: 0x8a9096, roughness: 1, macro: 1, env: 0.4 }],   // lead and zinc roofs, flashings
  bathRender: ['plaster_painted', 2.2, { color: 0xd9b48c, macro: 1 }],                             // the offices' ochre render
  bathRender58: ['concrete_old', 2.0, { color: 0xc9c0b2, macro: 0.9 }],                             // the 1958 wave hall
  bathBoards: ['planks_dark', 1.6, { color: 0x9c8064, roughness: 1, macro: 0.8 }],                  // duckboards, the water tank, doors
  bathIron: ['iron_rusty', 1.0, { color: 0x6f7a6a, metal: true, roughness: 0.9, macro: 0.6 }],      // bottle-green ironwork flaking to rust
  bathCobble: ['cobbles', 1.0, { roughness: 0.95, macro: 1, wet: true }],                           // the service lane
  bathTerrazzo: ['terrazzo', 2.0, { vertexColors: true, roughness: 0.75, macro: 0.9, wet: true }],  // the entrance hall's floor
  bathPlasterIn: ['plaster_painted', 2.4, { color: 0xe0cba6, macro: 0.8 }],                          // the entrance hall's walls
  bathStucco: ['stucco', 2.0, { color: 0xe8dcc6, macro: 0.8 }],                                     // its dome and ceilings
  bathTiles: ['tiles_dirty', 1.2, { color: 0x9fb89c, roughness: 0.5, macro: 0.5, wet: true }],      // glazed green tiles (dado, street front)
  bathMahogany: ['planks_dark', 1.2, { color: 0xa0583c, roughness: 0.55, macro: 0.4 }],                   // the ticket booth, lockers, counters
  bathBronze: ['gold_worn', 0.8, { color: 0x8a6a3a, metal: true, roughness: 0.8, macro: 0.5 }],     // bronze letters, brass turnstiles
  bathMoss: ['moss', 1.2, { color: 0xc8d0a8, macro: 0.8 }],
};

const loaded = new Map();
function surface(name, aniso) {
  if (loaded.has(name)) return loaded.get(name);
  const L = new THREE.TextureLoader();
  const one = (file, srgb) => {
    let done;
    const ready = new Promise((r) => { done = r; });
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

// Makes every baths material the set lacks; resolves when their pictures have arrived.
export function bathsMaterials(mats, { aniso = 4 } = {}) {
  const waits = [];
  for (const [name, [src, size, o]] of Object.entries(BATH_SURFACES)) {
    if (mats[name]) continue;
    const { m, ready } = photo(name, src, size, o, aniso);
    mats[name] = m; waits.push(ready);
  }
  const plain = (name, o) => {
    if (mats[name]) return;
    const m = new THREE.MeshStandardMaterial(o);
    m.name = name; m.userData.texScale = 1; mats[name] = patchStandard(m);
  };
  // The wire safety mesh over the broken dome: a square weave of galvanised wire, see-through
  // between the wires (alpha test, so it casts a lace of shadow and needs no sorting).
  if (!mats.bathMesh) {
    plain('bathMesh', { color: 0x8c8f8a, map: meshTexture(), metalness: 0.6, roughness: 0.55, alphaTest: 0.5, side: THREE.DoubleSide });
    mats.bathMesh.userData.texScale = 0.4;          // one picture = 0.4 m: a 50 mm weave
    mats.bathMesh.userData.lightmap = false;
  }
  // The dark of rooms nobody has lit for 47 years, seen through a window or down the dome.
  plain('bathDark', { color: 0x16130f, roughness: 1 });
  // A dull clock face and black hands (the gable's clock, stopped at 21:47).
  plain('bathEnamel', { color: 0xd8d0bc, roughness: 0.35 });
  plain('bathBlack', { color: 0x1c1a18, roughness: 0.55, metalness: 0.3 });
  // The entrance hall's small things: mildewed towels, the lockers' 1958 green paint, a rubber duck.
  plain('bathTowel', { color: 0xcfc7b4, roughness: 1 });
  plain('bathLocker', { color: 0x55705c, roughness: 0.6, metalness: 0.25 });
  plain('bathDuck', { color: 0xe2b021, roughness: 0.42 });
  // Steam: soft, bright where the low sun catches it; drawn without depth writes.
  if (!mats.bathSteam) {
    const m = new THREE.MeshBasicMaterial({ map: steamTexture(), color: 0xd8d2c8, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    m.name = 'bathSteam'; mats.bathSteam = m;
  }
  return Promise.all(waits);
}

function canvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
// 50 mm square weave: four wires across a 0.4 m picture would be too coarse; eight are drawn.
function meshTexture() {
  const c = canvas(256, 256); if (!c) return null;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#fff'; g.lineWidth = 3.2;
  for (let i = 0; i < 8; i++) {
    const p = i * 32 + 16;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// A soft round puff with a few lighter wisps.
function steamTexture() {
  const c = canvas(128, 128); if (!c) return null;
  const g = c.getContext('2d');
  for (let i = 0; i < 7; i++) {
    const x = 64 + Math.sin(i * 2.3) * 18, y = 64 + Math.cos(i * 1.7) * 18, r = 34 + (i % 3) * 8;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
