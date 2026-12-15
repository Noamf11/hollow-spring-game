// The Great Hall's loose things, the ones that move by real physics (src/physics/rigid.js).
//
// The story they tell: on the deck at the shallow end the bath café left two marble tables and
// six bentwood chairs, as the last guests pushed them back, and two bottles on a table. One chair
// lies on its side. By the west side someone stacked five crates for the repairs that never
// started; their planks float on the green water with an old lifebuoy. On summer afternoons a
// trio played for the café: their iron music stand still stands by the palm, the music blown
// off it lies about the deck (one page drifted out onto the pool), a programme of the last
// concert lies on a table, a guest's straw hat on a chair, and someone's umbrella by the way in.
//
// Everything here can be knocked over by walking into it, picked up (E) and thrown (click),
// except what is too heavy (see TUNING.physics.carryMass). When the physics engine cannot start
// they stay where they stand, solid, and only the balls move (see play.js).
//
// Ids (for prompts and tests): 'greatHall.chair1'..'chair6', 'greatHall.table1', 'table2',
// 'greatHall.crate1'..'crate5' (crate1 at the bottom), 'greatHall.bottle1'..'bottle4',
// 'greatHall.lifebuoy', 'greatHall.plank1'..'plank4', 'greatHall.stand', 'greatHall.music1'..
// 'music3' (music3 floats), 'greatHall.programme1', 'programme2', 'greatHall.hat',
// 'greatHall.umbrella'. Bookmarks: 'cafe', 'floats', 'trio'.
// The paper, the hat and the stand blow about and flutter: see docs/motion-b.md.
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { chair, cafeTable, crate, bottle, lifebuoy, plank, sheet, musicStand, hat, umbrella, LooseSet, buoyTexture, sheetTexture } from '../kit/loose.js';

const Z = 'greatHall';
const UP = new THREE.Vector3(0, 1, 0);
const yaw = (a) => new THREE.Quaternion().setFromAxisAngle(UP, a);
// (a chair's front faces -z; yaw a turns it to face (-sin a, -cos a): 0 = north, PI = south)

export function propsGreatHall(play, zone, game) {
  const M = looseMats(game);
  const pool = zone.waters.find((w) => w.id === 'greatPool');
  const level = (game.water && game.water.getLevel && game.water.getLevel('greatPool')) ?? pool.level;
  // Each kind is drawn as one set (one draw call per material for all the chairs, see LooseSet);
  // `put` hands the next copy of a set to the physics as a carryable.
  const sets = [];
  const set = (desc, mats, n) => { const s = new LooseSet(desc, mats, n); zone.group.add(...s.meshes); s.next = 0; s.desc = desc; sets.push(s); return s; };
  const put = (id, s, x, y, z, rot = yaw(0)) => {
    const { pieces, name, height, ...rigid } = s.desc;
    return play.carryable({ id: `${Z}.${id}`, zone: Z, name, mesh: s.slots[s.next++], pos: [x, y, z], rot: rot.toArray(), rigid, sound: s.desc.sound });
  };
  const T = cafeTable(), C = chair(), B = bottle(), K = crate(), P = plank();
  const tables = set(T, { marble: M.marble, iron: M.iron }, 2), chairs = set(C, { wood: M.chairWood }, 6);
  const bottles = set(B, { glass: M.glass }, 4), crates = set(K, { wood: M.crateWood }, 5);
  const buoys = set(lifebuoy(), { canvas: M.canvas }, 1), planks = set(P, { wood: M.plankWood }, 4);

  // ---- the café corner, on the deck between the shallow end and the entrance
  put('table1', tables, 3.4, T.height, 14.9);
  put('table2', tables, 6.2, T.height, 15.4);
  put('chair1', chairs, 3.4, C.height, 14.22, yaw(Math.PI));            // north of table 1, facing it
  put('chair2', chairs, 4.08, C.height, 15.0, yaw(Math.PI / 2 + 0.2));  // east of it, turned a little
  put('chair3', chairs, 2.78, C.height, 15.55, yaw(-Math.PI / 4));       // pushed back, south-west
  put('chair4', chairs, 6.25, C.height, 14.72, yaw(Math.PI - 0.15));     // at table 2
  put('chair5', chairs, 5.5, C.height, 15.95, yaw(-0.92));
  // one lies on its side, its back toward the pool (turned a quarter about its own front-back line)
  put('chair6', chairs, 1.75, 0.212, 13.95, yaw(0.6).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)));
  // bottles: two on table 1, one on the floor by table 2, one lying at the foot of the crates
  put('bottle1', bottles, 3.28, 0.72 + B.height + 0.001, 14.82);
  put('bottle2', bottles, 3.52, 0.72 + B.height + 0.001, 15.04, yaw(0.7));
  put('bottle3', bottles, 6.75, B.height + 0.001, 14.95);
  put('bottle4', bottles, -4.35, 0.0362, 15.45, yaw(0.4).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)));

  // ---- a column of five crates by the west side of the deck (each a hair off the one below)
  for (let i = 0; i < 5; i++) {
    const j = [[0, 0, 0], [0.012, -0.008, 0.04], [-0.01, 0.006, -0.03], [0.006, 0.01, 0.05], [-0.008, -0.004, -0.02]][i];
    put(`crate${i + 1}`, crates, -5.0 + j[0], K.height + i * 0.4 + 0.0005 * i, 14.75 + j[1], yaw(0.25 + j[2]));
  }

  // ---- on the water: the lifebuoy and four planks (they settle at their own depth at once,
  // see Dynamics.settle in main.js)
  put('lifebuoy', buoys, 2.6, level + 0.02, 8.2);
  [[-2.8, 5.5, 0.4], [0.8, 1.2, -0.9], [3.9, -4.0, 1.3], [-1.2, 10.4, 2.2]].forEach(([x, z, a], i) => {
    put(`plank${i + 1}`, planks, x, level + 0.01, z, yaw(a));
  });

  // ---- the trio's corner, east of the café by the palm: the music stand (its desk turned to
  // where the violinist stood, facing the tables), the music blown off it, the programme
  const S = musicStand(), Mu = sheet('music'), Pr = sheet('programme'), H = hat(), U = umbrella();
  const stands = set(S, { iron: M.iron }, 1), music = set(Mu, { paper: M.music }, 3), progs = set(Pr, { paper: M.programme }, 2);
  const hats = set(H, { straw: M.straw, band: M.band }, 1), umbrellas = set(U, { cloth: M.cloth, wood: M.chairWood, iron: M.iron }, 1);
  const flat = (a) => yaw(a);    // a sheet lying face up, turned by a about the vertical
  put('stand', stands, 7.45, S.height + 0.001, 14.3, yaw(-Math.PI / 2 + 0.25));
  put('music1', music, 7.95, Mu.height + 0.0005, 15.15, flat(0.45));
  put('music2', music, 6.85, Mu.height + 0.0005, 13.75, flat(2.1));
  put('music3', music, 4.7, level + 0.01, 11.3, flat(0.9));                // drifted out onto the pool
  put('programme1', progs, 6.02, 0.72 + Pr.height + 0.0005, 15.24, flat(-0.35));   // on table 2
  put('programme2', progs, 2.45, Pr.height + 0.0005, 16.2, flat(1.2));     // dropped by chair 3
  // a straw hat left on chair 2's seat (seat top 1.5 cm above the chair's middle)
  put('hat', hats, 4.08, C.height + 0.015 + H.height + 0.001, 15.0, yaw(0.8));
  // a rolled umbrella lying by the way in, where someone put it down and forgot it
  put('umbrella', umbrellas, -1.7, U.height + 0.001, 18.3, yaw(0.5));

  // bookmarks for pictures (tools/shots.js): the café from the entrance, the water from its corner,
  // the trio's corner
  zone.marks.cafe = { pos: [0.2, 1.7, 19.6], look: [0.6, 0.35, 13.2] };
  zone.marks.floats = { pos: [5.8, 1.62, 13.0], look: [-0.5, -0.7, 4.5] };
  zone.marks.trio = { pos: [4.6, 1.62, 17.4], look: [7.4, 0.5, 14.4] };
}

// Materials for loose things: the hall's own textures, tinted. Each has the same features as a
// material that already exists (a map, a bump map, a roughness map; or a flat colour that lets
// light through; or a painted map), so three.js reuses shader programs it has already built
// instead of compiling new ones. Made once per game.
function looseMats(game) {
  if (game.mats._loose) return game.mats._loose;
  const b = game.mats, std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
  const tinted = (src, color) => {
    const m = std({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, color, roughness: src.roughness, metalness: 0, envMapIntensity: src.envMapIntensity });
    m.normalScale.copy(src.normalScale); m.userData.texScale = src.userData.texScale || 1;
    return m;
  };
  const M = {
    chairWood: tinted(b.wood, 0x6a4630),       // dark-stained beech
    crateWood: tinted(b.wood, 0xe2cfaa),       // pale deal boards
    plankWood: tinted(b.wood, 0xbcae98),       // pine gone grey in the damp
    // the hall's marble, without the slow patches the hall's floors get: those are painted in
    // world space, so they would slide across a table top that moves
    marble: tinted(b.marble, 0xf0e4cc),
    iron: b.iron,
    glass: std({ color: 0x3b5a3c, roughness: 0.08, transparent: true, opacity: 0.82 }),
    canvas: std({ map: buoyTexture(), roughness: 0.62 }),
    // printed paper: a painted map only, like the lifebuoy's canvas (the same shader program)
    music: std({ map: sheetTexture('music', 11), roughness: 0.88 }),
    programme: std({ map: sheetTexture('programme', 23), roughness: 0.8 }),
    straw: tinted(b.wood, 0xd9bf86),          // the boater's pale straw (the wood's grain reads as weave)
    band: tinted(b.wood, 0x2a2224),           // its dark ribbon
    cloth: tinted(b.wood, 0x24252b),          // the umbrella's black cotton, gone grey with dust
  };
  b._loose = M;
  return M;
}
