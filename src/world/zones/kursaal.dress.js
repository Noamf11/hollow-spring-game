// kursaal.dress.js: what the last season left behind in the Kursaal (docs/kursaal.md, "Its
// story, told by the room"). On Friday 23 March 1979 the spring concert stopped at 21:47 when the
// spring under the building broke through; the audience left by the foyer, the orchestra by the
// stage door, and nobody came back for what they left. The rooms tell it:
//   front of house (kursaal.dress.front.js): the evening's posters and board, programmes and
//     tickets blown toward the auditorium doors, the bar in the middle of the interval, a coat
//     and a hat never collected from the cloakroom, the piano under its dust sheet;
//   the hall (kursaal.dress.hall.js): programmes, cushions and a lifebuoy afloat on the stalls,
//     a coat over a box's ledge, the pit's chairs and stands under the water;
//   the stage (kursaal.dress.stage.js): the orchestra's chairs pushed back as the players got
//     up, the parts on their stands, the score open at the bar where they stopped, the
//     instruments put down; the wings, the call board, the stage manager's box (the radio, the
//     cue sheet, the thermos, the clock stopped at 21:47).
// The puzzle's things (the fuse, the work lights, the winch, the fire curtain, the organ) belong
// to kursaal.play.js, not here.
//
// The dressing is built into the zone with the architecture (one draw call per material per area;
// models one per model and material) and loaded BEFORE the zone is built (loadDressing), so the
// first picture and the bounce light already see it. Each area is switched off as a whole when
// the camera is where it cannot be seen from (AREAS): the foyer's things are not drawn on stage.
//
// zone.dress (after build): { ids: { id: thing }, things: [...], areas: { name: [objects] } }.
// A thing is { kind, id, area, pos, on, size, rotY }: pos is where it rests, on what it rests on.
import { Dresser, dressMaterials } from './kursaal.dress.kit.js';
import { dressFront } from './kursaal.dress.front.js';
import { dressHall } from './kursaal.dress.hall.js';
import { dressStage } from './kursaal.dress.stage.js';
import { loadModels, modelIndex } from '../kit/models.js';
import * as print from '../kit/print.js';

// The CC0 models the dressing uses (assets/models).
export const DRESS_MODELS = [
  // front of house
  'painted_wooden_chair_01', 'round_wooden_table_02', 'metal_stool_01', 'sofa_01', 'classicconsole_01', 'ceramic_vase_01', 'vintage_suitcase',
  // the hall and the stage
  'painted_wooden_chair_02', 'lifebuoy',
  // the wings and the fly gallery
  'woodentable_01', 'wooden_crate_01', 'wooden_crate_02', 'wooden_ladder_02', 'wooden_bucket_01', 'wooden_broom', 'painted_wooden_sofa', 'plastic_thermos',
];

let INDEX = null;
// Loads the printed matter and the models (once). quality: the preset's name (print.load
// keeps lower qualities' normal maps small).
export async function loadDressing({ quality = 'high', anisotropy = 4 } = {}) {
  await Promise.all([print.load({ quality, anisotropy }), loadModels(DRESS_MODELS, { anisotropy })]);
  INDEX = await modelIndex();
}
// Tests: the index and the stand-in models were handed to kit/models.js (useIndex, useTemplate).
export async function useDressingIndex() { INDEX = await modelIndex(); }

// Where each area can be seen from (the camera's position p). Generous: an area that pops in
// late is worse than one drawn a little too often.
export const AREAS = {
  // portico, vestibule, foyer and its galleries; from the hall, only through the stalls doors
  // (not from the circles or the booth above them)
  foyer: (p) => p.z > -86.5 || (p.z > -89 && p.y < 4),
  hall: (p) => p.z < -85.5,                                  // the auditorium, the stage, the pit
  backstage: (p) => p.z < -104,                              // the wings, the fly gallery, the stage manager's box
  booth: (p) => p.y > 11 && p.z > -94,                       // the projection booth over the upper circle
};

export function dressKursaal(b) {
  dressMaterials(b.mats);
  const region = b.region;
  const d = new Dresser(b, DRESS_MODELS, INDEX);
  dressFront(d);
  dressHall(d);
  dressStage(d);
  d.end();
  // each area's models in that area's part of the zone, so the rooms-and-doorways test
  // (kursaal.js rooms()) skips them along with the area's merged meshes
  for (const [name, set] of d.sets) if (set.items.length) { b.region = 'dress:' + name; set.addTo(b); }
  b.region = region;
  return d;
}

// After the zone is built: the areas' meshes, switched by where the camera is.
export function attachDressing(zone, d) {
  const areas = {};
  const put = (name, o) => { (areas[name] = areas[name] || []).push(o); };
  zone.full.traverse((o) => { const r = o.userData.region; if (r && r.startsWith('dress:')) put(r.slice(6), o); });
  for (const [name, set] of d.sets) if (set.group) put(name, set.group);
  // The models cast no sun shadow: indoors the sun reaches few of them, and the shadow pass
  // would draw every chair's triangles a second time. (Their shading comes from the bounce
  // light, and from the baked light once the Kursaal is baked.)
  for (const set of d.sets.values()) if (set.group) set.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  zone.dress = { ids: d.ids, things: d.things, areas };
  const last = {};
  zone.updaters.push((dt, t, game) => {
    const p = game && game.camera ? game.camera.position : null;
    if (!p) return;
    for (const [name, list] of Object.entries(areas)) {
      const on = AREAS[name] ? AREAS[name](p) : true;
      if (last[name] === on) continue;
      last[name] = on;
      for (const o of list) o.visible = on;
    }
  });
  return zone.dress;
}
