// What you can DO in the shops round the square (docs/town.md; architecture in town.shops.js).
//
// Things (use with E):
//   'town.pianoBench1'..'town.pianoBench6' (but 3)   the piano benches of Lucienne's back room:
//                     E lifts the lid (sheet music inside), E again lets it down
//   'town.pianoBench' the third bench from the door, at (-42.8, -0.9, -40.0): under its lid lies
//                     page 3 of the Sigh; E takes it: flag 'town.score3'
//   'town.framedPage' page 4 of the Sigh, framed behind glass above the range in Théo's kitchen,
//                     at (41.7, 5.2, -38.0); E takes it down: flag 'town.score4'
// Hiding places for the Attendant's round (src/play/hide.js), in these buildings:
//   'town.hideCafe'   the café's coat cupboard, (-37.4, -0.9, -46.5), its door facing east
//   'town.hideKiosk'  the newspaper kiosk's door, (-12, -0.9, -34.7), facing south
// Lamps: groups 'shops' (the piano shop, its back room, the pâtisserie and Théo's kitchen) and
// 'garage' are lit: Lucienne, Théo and Odette are at work.
// The two score-page flags are shared when friends play together (src/net/net.js), as in
// greatHall.play.js.
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { T } from './town.layout.js';
import { SHOP_PLACES } from './town.shops.js';
import { BENCH } from './town.shops.parts.js';

const Z = 'town';
const OPEN = 1.75;                      // how far a bench lid swings up (radians, about 100 degrees)
const SWING = 0.45;                     // seconds for a lid to open or close

export const SHOP_HIDES = [
  { id: 'town.hideCafe', pos: T.attendant.hides['town.hideCafe'].pos.slice(), yaw: -Math.PI / 2 },   // east
  { id: 'town.hideKiosk', pos: T.attendant.hides['town.hideKiosk'].pos.slice(), yaw: Math.PI },       // south
];

export function playShops(play, zone, game) {
  const st = play.state, flag = (n) => st.flag(n), set = (n, v = true) => st.setFlag(n, v);
  // [coop] a world flag changed HERE: saved, and told to the others when playing together
  const share = (n, v = true) => (game.net ? game.net.share(n, v) : set(n, v));
  const shared = (n, fn) => { if (game.net) game.net.on(n, fn); };
  const M = materials(game);
  const sound = (name, pos, volume = 0.7) => { if (game.audio) game.audio.play(name, { pos, volume }); };
  const say = (note) => { if (game.ui && note) game.ui.subtitle(note); };

  // ------------------------------------------------------------------ the piano benches
  // The lids are one instanced mesh (one draw call), turned on their hinges by matrix. The hinge is
  // on the side toward the wall, so the lid lifts toward it and you look in from the room.
  const benches = SHOP_PLACES.benches.filter(Boolean);
  const lidGeo = new THREE.BoxGeometry(BENCH.w, BENCH.lid, BENCH.d);
  const lids = new THREE.InstancedMesh(lidGeo, M.lacquer, benches.length);
  lids.name = 'town.pianoBenchLids'; lids.castShadow = true; lids.receiveShadow = true; lids.frustumCulled = false;
  // the sheets inside: Lucienne's sheet music in every bench, the Sigh's page 3 in the third
  const sheets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.004, 0.23), M.paper, benches.length * 2);
  sheets.name = 'town.benchSheets'; sheets.receiveShadow = true; sheets.frustumCulled = false;
  const page3 = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.003, 0.29), [M.paper, M.paper, M.score, M.paper, M.paper, M.paper]);
  page3.name = 'town.score3'; page3.receiveShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const lidMatrix = (B, k) => {
    // hinge line along the bench's width at its wall-side edge, on top of the box
    const s = B.hinge, ang = s * k * OPEN;
    const hinge = new THREE.Vector3(0, 0, s * BENCH.d / 2).applyAxisAngle(_Y, B.rotY).add(v.fromArray(B.pos));
    q.setFromEuler(e.set(ang, B.rotY, 0, 'YXZ'));
    const off = new THREE.Vector3(0, BENCH.lid / 2, -s * BENCH.d / 2).applyQuaternion(q);
    return m4.compose(hinge.add(off), q, one);
  };
  benches.forEach((B, i) => {
    B.hinge = B.pos[2] > -41.5 ? 1 : -1;            // south benches hinge on the south (+z) side
    B.k = 0; B.to = 0;
    lids.setMatrixAt(i, lidMatrix(B, 0));
    lids.setColorAt(i, new THREE.Color().setRGB(...(i === 2 ? [0.2, 0.12, 0.08] : i % 2 ? [0.06, 0.05, 0.045] : [0.28, 0.16, 0.09])));
    // two loose sheets of music in each box, a little askew
    for (let k = 0; k < 2; k++) {
      sheets.setMatrixAt(i * 2 + k, m4.compose(v.set(B.pos[0] + (k - 0.5) * 0.18, B.pos[1] - 0.105 + k * 0.004, B.pos[2]), q.setFromEuler(e.set(0, B.rotY + (k ? 0.12 : -0.08), 0)), one));
    }
    if (B.id === T.backRoom.bench.id) {
      page3.position.set(B.pos[0] + 0.05, B.pos[1] - 0.095, B.pos[2]); page3.rotation.y = B.rotY + Math.PI / 2 + 0.05;
      page3.visible = !flag('town.score3');
    }
  });
  lids.instanceMatrix.needsUpdate = true; if (lids.instanceColor) lids.instanceColor.needsUpdate = true;
  zone.group.add(lids, sheets, page3);

  const moving = new Set();
  const swing = (B, i, to) => {
    B.to = to; sound(to ? 'creak' : 'plankKnock', new THREE.Vector3(...B.pos), 0.5);
    if (moving.has(B)) return; moving.add(B);
    play.anims.push((dt) => {
      B.k += Math.sign(B.to - B.k) * Math.min(Math.abs(B.to - B.k), dt / SWING);
      const ease = B.k * B.k * (3 - 2 * B.k);
      lids.setMatrixAt(i, lidMatrix(B, ease)); lids.instanceMatrix.needsUpdate = true;
      if (B.k === B.to) { moving.delete(B); return false; }
      return true;
    });
  };
  benches.forEach((B, i) => {
    const isPage = B.id === T.backRoom.bench.id;
    play.thing({
      id: B.id, zone: Z, pos: [B.pos[0], B.pos[1] + 0.05, B.pos[2]], radius: 0.34,
      prompt: () => {
        if (B.to === 0) return { key: 'E', text: 'Lift the piano bench lid' };
        if (isPage && !flag('town.score3')) return { key: 'E', text: 'Take the score page' };
        return { key: 'E', text: 'Close the lid' };
      },
      use: () => {
        if (B.to === 0) return swing(B, i, 1);
        if (isPage && !flag('town.score3')) {
          share('town.score3'); page3.visible = false;
          sound('paper', page3.position);
          say('Score, page 3.  Kept under the lid with the sheet music, in the same hand as the Kursaal’s pages.');
          return;
        }
        swing(B, i, 0);
      },
    });
  });
  shared('town.score3', (val) => { set('town.score3', val); page3.visible = !val; });

  // ------------------------------------------------------------------ the framed page
  // Page 4 hangs above the range in a black frame behind glass. Taken down, it leaves a paler
  // patch on the wall where it kept the smoke off for forty years.
  const FP = T.patisserie.framedPage, W = 0.46, H = 0.6;
  const frame = new THREE.Group(); frame.name = 'town.framedPage';
  frame.position.set(FP.pos[0] - 0.02, FP.pos[1], FP.pos[2]); frame.rotation.y = -Math.PI / 2;     // facing west, into the kitchen
  const bars = [[W, 0.04, 0, H / 2 - 0.02], [W, 0.04, 0, -H / 2 + 0.02], [0.04, H, W / 2 - 0.02, 0], [0.04, H, -W / 2 + 0.02, 0]];
  for (const [w, h, x, y] of bars) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), M.frame); m.position.set(x, y, 0); m.castShadow = true; frame.add(m); }
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.07, H - 0.07), M.score4); inner.position.z = 0.002; frame.add(inner);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.07, H - 0.07), M.glass); glass.position.z = 0.012; frame.add(glass);
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.02, H + 0.02), M.patch);
  patch.position.set(FP.pos[0] - 0.003, FP.pos[1], FP.pos[2]); patch.rotation.y = -Math.PI / 2; patch.name = 'town.framedPagePatch';
  const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 5).rotateZ(Math.PI / 2), M.iron);
  nail.position.set(FP.pos[0] - 0.015, FP.pos[1] + H / 2 + 0.02, FP.pos[2]);
  const showFrame = (here) => { frame.visible = here; patch.visible = !here; };
  showFrame(!flag(FP.flag));
  zone.group.add(frame, patch, nail);
  play.thing({
    id: FP.id, zone: Z, pos: [FP.pos[0] - 0.05, FP.pos[1], FP.pos[2]], radius: 0.36,
    prompt: () => (flag(FP.flag) ? null : { key: 'E', text: 'Take down the framed page' }),
    enabled: () => !flag(FP.flag),
    use: () => {
      share(FP.flag); showFrame(false);
      sound('paper', frame.position);
      say('Score, page 4.  Behind glass above the oven all these years: the paper is crisp and smells faintly of sugar.');
    },
  });
  shared(FP.flag, (val) => { set(FP.flag, val); showFrame(!val); });

  // ------------------------------------------------------------------ hiding places
  if (game.hide) game.hide.addLockers(zone, SHOP_HIDES);

  // ------------------------------------------------------------------ the lamps of the people at work
  if (game.lamps) { game.lamps.set(Z, 'shops', true, { instant: true }); game.lamps.set(Z, 'garage', true, { instant: true }); }

  return { lids, page3, frame, benches };
}
const _Y = new THREE.Vector3(0, 1, 0);

function materials(game) {
  if (game.mats._shops) return game.mats._shops;
  const std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
  const score = scoreTexture(3), score4 = scoreTexture(4);
  const M = {
    lacquer: std({ color: 0xffffff, roughness: 0.3, metalness: 0 }),
    paper: std({ color: 0xe8dcc0, roughness: 0.9 }),
    score: std({ map: score, roughness: 0.9 }),
    score4: std({ map: score4, roughness: 0.85 }),
    frame: std({ color: 0x15110d, roughness: 0.45 }),
    glass: std({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false }),
    patch: std({ color: 0xc9c2ac, roughness: 0.9 }),
    iron: game.mats.iron || std({ color: 0x333333, roughness: 0.6, metalness: 0.6 }),
  };
  game.mats._shops = M;
  return M;
}

// A page of the Sigh in pen on old paper: staves, a slow line of notes, the page number. Drawn on
// a canvas when the zone loads (small: 256 x 352).
function scoreTexture(n) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 256; c.height = 352;
  const g = c.getContext('2d');
  g.fillStyle = n === 4 ? '#efe4c6' : '#e6d8b6'; g.fillRect(0, 0, 256, 352);
  // foxing and a fold
  let s = n * 977;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(150,110,60,${0.04 + r() * 0.08})`; g.beginPath(); g.arc(r() * 256, r() * 352, 1 + r() * 5, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(120,100,70,0.12)'; g.fillRect(0, 175, 256, 2);
  g.strokeStyle = '#3a2f26'; g.fillStyle = '#2c241d'; g.lineWidth = 1;
  for (let sys = 0; sys < 7; sys++) {
    const y0 = 40 + sys * 44;
    for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(18, y0 + l * 5); g.lineTo(240, y0 + l * 5); g.stroke(); }
    g.beginPath(); g.moveTo(18, y0); g.lineTo(18, y0 + 20); g.stroke();
    for (let x = 34; x < 236; x += 14 + r() * 10) {
      const yy = y0 + Math.round(r() * 8) * 2.5;
      g.beginPath(); g.ellipse(x, yy, 3.2, 2.3, -0.4, 0, 7); g.fill();
      g.beginPath(); g.moveTo(x + 3, yy); g.lineTo(x + 3, yy - 14); g.stroke();
      if (r() < 0.25) { g.beginPath(); g.moveTo(x + 62, y0); g.lineTo(x + 62, y0 + 20); g.stroke(); }
    }
  }
  g.font = 'italic 15px serif'; g.fillText(String(n), 230, 24);
  g.font = 'italic 11px serif'; g.fillText(n === 3 ? 'lent, toujours' : 'respirer', 24, 24);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
