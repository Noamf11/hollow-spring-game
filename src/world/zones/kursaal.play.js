// The Kursaal: what you can DO here (the architecture is in kursaal.hall*.js and kursaal.front*.js;
// the rules of the little story are in src/game/kursaal.js, where every id is written out).
//
// The loop (docs/kursaal.md, "What to do in P1"):
//   the fuse      lies on the stage manager's desk, in his box at stage right. Carry it to the
//                 fuse cabinet on the box's west wall and fit it in the empty holder.
//   main switch   the lever beside the cabinet: the stage work lights come on (lamp group
//                 'workLights'), and the curtain winch has power.
//   the winch     against the arch wall, just east of the box. Hold E: its motor winds the iron
//                 fire curtain up while you hold the handle; let go and the pawl holds it there.
//   the organ     once the curtain is up, its console at stage left plays one key.
// Around the hall: 8 brass tokens and the first 2 score pages.
//
// Ids (for prompts and tests): things 'kursaal.fuseBox', 'kursaal.mainSwitch', 'kursaal.winch',
// 'kursaal.organ'; carryable 'kursaal.fuse'; tokens 'kursaal.t1'..'t8'; score pages
// 'kursaal.score1', 'kursaal.score2'; flags 'kursaal.fuseFitted', 'kursaal.lightsOn',
// 'kursaal.winchWound' (0..1), 'kursaal.curtainUp', 'kursaal.organPlayed'.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchStandard } from '../../engine/materials.js';
import { rng } from '../../util.js';
import { KURSAAL, ZONE as Z, switchLive, winchPowered, organReady, woundOf, curtainLevel, holdLeft, prompts, HINTS } from '../../game/kursaal.js';
import { FIRE, ORGAN, SM } from './kursaal.hall.stage.js';
import { materials as playMaterials } from './greatHall.play.js';

const F = KURSAAL.flags, Y = 0.6;                    // the stage floor
// The stage manager's box: its west wall's inner face, and his desk under the window.
const WALL_X = SM.x0 + 0.1;                           // -13.4
const DESK = { x0: -11.21, x1: -10.59, y: 1.46, z0: -115.85, z1: -114.15 };    // the desk's sloping top (drawn by the stage file)
const FUSE_HOME = [-10.92, DESK.y + 0.018, -115.42];  // on the desk, by the window: where he left it
// The fuse cabinet (an iron box on the west wall, kursaal.hall.stage.js): its front at x -13.2.
// Three fuse holders on a porcelain board inside its open door; the middle one is the stage's.
const CAB = { x: WALL_X + 0.2, y: 2.42, z: -115.08, slots: [-115.27, -115.08, -114.89] };
const LEVER = { x: WALL_X, y: 2.36, z: -114.52 };    // the main switch: its box on the wall, south of the cabinet
// The winch stands on the stage against the arch wall's back face (z -114), between the box and
// the curtain's west guide. Its wire rope runs up to the grid and over to the curtain.
const WINCH = { x: -8.85, z: -114.3, drumY: Y + 0.72 };
const ORGAN_PIPE = [0, 4.8, -126.9];                  // where the organ's voice comes from: its central tower
const [CX, CZ] = ORGAN.console;
const KEY = { x: CX - 0.25, y: Y + 0.78 + 0.022, z: CZ - 0.12 - 0.05 };   // the one key that sounds (lowest manual)

// Brass tokens (docs/kursaal.md: one on the grid, one in the pit, one in a stage box).
const TOKENS = [
  [-7.25, -0.17, -87.45],   // t1: on the last step inside the west stalls door, where the water begins
  [2.4, -4.1, -111.25],     // t2: on the floor of the orchestra pit, by the drowned music stands (a dive)
  [-6.0, 22.12, -124.4],    // t3: up on the grid, in the dark under the roof
  [-10.7, 5.62, -109.6],    // t4: in the middle stage box on the west side, dress-circle level
  [0.0, 8.12, -115.5],      // t5: halfway along the catwalk over the stage
  [7.0, 10.12, -88.7],      // t6: at the back of the upper circle, east end
  [13.0, 14.12, -127.2],    // t7: at the far end of the east fly gallery, up stair 1
  [7.75, -1.43, -101.0],    // t8: on the floor of the east side aisle, under a metre of water
];
// Score pages: the organ's music, a page at a time. [x, y, z, turn about y]
const PAGES = [
  [-1.6, -4.185, -110.45, 0.4],    // score1: in the pit, the dive's other prize
  [10.7, 10.02, -109.4, -0.9],     // score2: in the upper stage box whose curtain has torn away
];

export function playKursaal(play, zone, game) {
  const M = materials(game), P = playMaterials(game);
  const add = (o, layer = 0) => { if (layer) o.traverse((c) => c.layers.set(layer)); zone.group.add(o); return o; };
  const st = play.state, flag = (n, d = false) => st.flag(n, d), set = (n, v = true) => st.setFlag(n, v);
  const shade = (o) => { o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };
  const sound = (name, pos, volume = 1) => { if (game.audio) game.audio.play(name, { pos, volume }); };
  const toast = (text, s = 3.5) => { if (game.ui) game.ui.toast(text, s); };
  const parts = zone.parts || {}, curtain = parts.fireCurtain || null;
  // The desk's top is drawn thicker than its solid part: a thin solid where it shows, so the fuse
  // lies on the wood you see, not 8 cm inside it.
  play.solids(Z, [new THREE.BoxGeometry(DESK.x1 - DESK.x0, 0.08, DESK.z1 - DESK.z0).translate((DESK.x0 + DESK.x1) / 2, DESK.y - 0.04, (DESK.z0 + DESK.z1) / 2)]);

  // ------------------------------------------------------------------ the fuse
  // A big knife-blade cartridge fuse from the 1950s: a white porcelain body, a brass blade at
  // each end that slides into the holder's clips, two little grip lugs on top. 13 cm long.
  const fuse = shade(fuseMesh(M)); add(fuse);
  const fuseIn = (slot) => new THREE.Vector3(CAB.x + 0.045, CAB.y, slot);
  const FUSE_UP = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));   // standing in the holder
  let fuseItem = null;
  const seatFuse = () => { fuse.position.copy(fuseIn(CAB.z)); fuse.quaternion.copy(FUSE_UP); };
  if (flag(F.fuseFitted)) seatFuse();
  else fuseItem = play.carryable({
    id: KURSAAL.fuse, zone: Z, name: 'the fuse', mesh: fuse, pos: FUSE_HOME, rot: [0, Math.sin(0.35), 0, Math.cos(0.35)], reach: 0.14,
    // no engine: a small heavy ball (it is still carried and fitted the same way)
    body: { radius: 0.03, bounce: 0.15, friction: 0.9, roll: 6, airDrag: 0.02, density: 2.4 }, throwScale: 0.8,
    rigid: { parts: [{ box: [0.066, 0.018, 0.022] }], mass: 0.35, friction: 0.7, restitution: 0.15, linearDamping: 0.05, angularDamping: 1.5 },
  });
  if (fuseItem) fuseItem.body.sound = 'fuse';

  // ------------------------------------------------------------------ the fuse cabinet
  // Its door hangs open (someone left in a hurry); inside, a porcelain board with three holders.
  // The outer two still hold their fuses; the stage's own, in the middle, is empty.
  const cab = new THREE.Group(); cab.position.set(CAB.x, CAB.y, CAB.z);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.36, 0.52), M.porcelain); board.position.x = 0.006;
  cab.add(board);
  for (const s of CAB.slots) for (const dy of [-0.056, 0.056]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.026), M.brass); clip.position.set(0.026, dy, s - CAB.z); cab.add(clip);
  }
  // A drop front, hinged along its bottom edge: open, it hangs down against the wall, so it
  // blocks neither the view into the cabinet nor the main switch beside it.
  const door = new THREE.Group(); door.position.set(0.012, -0.355, 0);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.66, 0.62), M.iron); leaf.position.set(0, 0.33, 0); door.add(leaf);
  // the circuit card riveted inside the front, now facing the room
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.09, 0.16), M.enamel); label.position.set(-0.0095, 0.42, 0); door.add(label);
  door.rotation.z = -(Math.PI - 0.15);
  cab.add(door);
  for (const s of [CAB.slots[0], CAB.slots[2]]) { const old = fuseMesh(M, true); old.position.set(0.045, 0, s - CAB.z); old.quaternion.copy(FUSE_UP); cab.add(old); }
  add(shade(merged(cab)));
  play.thing({
    id: KURSAAL.things.fuseBox, zone: Z, pos: [CAB.x + 0.04, CAB.y, CAB.z], radius: 0.16,
    prompt: () => prompts(flag).fuseBox,
    enabled: () => false,                       // nothing to do with empty hands
    refuse: () => toast(HINTS.fuseBox),
    accepts: (c) => c.id === KURSAAL.fuse && !flag(F.fuseFitted),
    promptWith: () => ({ key: 'E', text: 'Fit the fuse' }),
    useWith: (c) => {
      play.consume(c); fuseItem = null;
      const from = fuse.position.clone(), q0 = fuse.quaternion.clone(), to = fuseIn(CAB.z); let k = 0;
      play.anims.push((dt) => { k = Math.min(1, k + dt / 0.3); fuse.position.lerpVectors(from, to, k * k); fuse.quaternion.slerpQuaternions(q0, FUSE_UP, k); return k < 1; });
      set(F.fuseFitted);
      sound('fuse', to, 1);
      toast('The fuse snaps into its clips.', 2.5);
    },
  });

  // ------------------------------------------------------------------ the main switch
  // A knife switch in a wooden box on the wall: lever up into the copper jaws is on.
  const box = new THREE.Group(); box.position.set(LEVER.x, LEVER.y, LEVER.z);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.2), M.wood); back.position.x = 0.03;
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.28, 0.15), M.slate); face.position.x = 0.066;
  const jaws = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.04, 0.06), M.copper); jaws.position.set(0.085, 0.1, 0);
  const pivot = new THREE.Group(); pivot.position.set(0.075, -0.04, 0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.15, 0.045), M.copper); arm.position.set(0.03, 0.065, 0);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 10), M.bakelite); grip.rotation.x = Math.PI / 2; grip.position.set(0.04, 0.14, 0);
  pivot.add(arm, grip);
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.75, 8), M.iron); conduit.position.set(0.02, 0.17 + 0.375, 0);
  box.add(back, face, jaws, pivot, conduit);
  add(shade(box));
  const leverAngle = (on) => (on ? -0.25 : -(Math.PI - 0.6));
  pivot.rotation.z = leverAngle(flag(F.lightsOn));
  const swing = (on) => {
    const a0 = pivot.rotation.z, a1 = leverAngle(on); let k = 0;
    play.anims.push((dt) => { k = Math.min(1, k + dt / 0.18); pivot.rotation.z = a0 + (a1 - a0) * (1 - (1 - k) * (1 - k)); return k < 1; });
  };
  const LIGHTS_FROM = [LEVER.x, 4, LEVER.z];
  play.thing({
    id: KURSAAL.things.mainSwitch, zone: Z, pos: [LEVER.x + 0.11, LEVER.y + 0.05, LEVER.z], radius: 0.16,
    prompt: () => prompts(flag).mainSwitch,
    enabled: () => switchLive(flag) || flag(F.lightsOn),
    refuse: () => { swing(false); sound('click', box.position, 0.8); toast(HINTS.deadSwitch); },
    use: () => {
      const on = !flag(F.lightsOn); set(F.lightsOn, on);
      swing(on);
      sound('switch', box.position, 0.9);
      game.lamps.set(Z, KURSAAL.lampGroup, on, { from: LIGHTS_FROM, stagger: 0.14 });
      if (on && !flag(F.curtainUp)) toast('The work lights stutter on over the stage. The winch hums.', 3.5);
    },
  });

  // ------------------------------------------------------------------ the winch
  // An iron frame with an electric motor, a gear train, a rope drum and a ratchet. Holding its
  // handle runs the motor; the drum turns, the wire rope runs up to the grid and the curtain rises.
  const winch = new THREE.Group(); winch.position.set(WINCH.x, Y, WINCH.z);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, 0.42), M.iron); side.position.set(sx * 0.24, 0.475, 0); winch.add(side);
  }
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.5), M.iron); plinth.position.y = 0.04; winch.add(plinth);
  const drum = new THREE.Group(); drum.position.set(0, WINCH.drumY - Y, 0);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.4, 20), M.rope); core.rotation.z = Math.PI / 2; drum.add(core);
  for (const sx of [-1, 1]) { const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 24), M.iron); fl.rotation.z = Math.PI / 2; fl.position.x = sx * 0.2; drum.add(fl); }
  // the ratchet wheel on the drum's west end: the pawl clicks over its teeth as it winds
  const ratchet = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 18), M.iron); ratchet.rotation.z = Math.PI / 2; ratchet.position.x = -0.29; drum.add(ratchet);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2, tooth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.03), M.iron);
    tooth.position.set(-0.29, Math.cos(a) * 0.18, Math.sin(a) * 0.18); tooth.rotation.x = -a; drum.add(tooth);
  }
  const drumMesh = merged(drum); winch.add(drumMesh);
  const pawl = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.16), M.brass); pawl.position.set(-0.29, WINCH.drumY - Y + 0.2, 0.08); pawl.rotation.x = 0.35; winch.add(pawl);
  // the motor on the east side, painted machine green, with its gearbox
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.32, 18), M.machine); motor.rotation.z = Math.PI / 2; motor.position.set(0.45, 0.3, 0); winch.add(motor);
  const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.3), M.machine); gearbox.position.set(0.3, 0.45, 0); winch.add(gearbox);
  const motorFeet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.3), M.iron); motorFeet.position.set(0.45, 0.13, 0); winch.add(motorFeet);
  // the control: a brass handle on a post at the front (the side you stand on), and a plate
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.9, 10), M.iron); post.position.set(-0.05, 0.45, -0.33); winch.add(post);
  const handle = new THREE.Group(); handle.position.set(-0.05, 0.92, -0.33);
  const hArm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.22), M.brass); hArm.position.z = -0.1; handle.add(hArm);
  const hGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 10), M.bakelite); hGrip.rotation.z = Math.PI / 2; hGrip.position.z = -0.2; handle.add(hGrip);
  const handleMesh = merged(handle); winch.add(handleMesh);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.004), M.enamel); plate.position.set(-0.05, 0.75, -0.35); winch.add(plate);
  // the frame, motor and plate as one mesh per material; the drum and the handle move on their own
  const moving = [drumMesh, handleMesh]; for (const m of moving) winch.remove(m);
  const winchMesh = merged(winch); for (const m of moving) winchMesh.add(m);
  add(shade(winchMesh));
  // the wire rope: from the drum straight up to a sheave on the grid
  const ropeLen = 22 - WINCH.drumY - 0.13;
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, ropeLen, 5), M.wire); rope.position.set(WINCH.x + 0.05, WINCH.drumY + 0.13 + ropeLen / 2, WINCH.z + 0.11); add(rope);
  play.solids(Z, [new THREE.BoxGeometry(1.0, 1.0, 0.55).translate(WINCH.x + 0.1, Y + 0.5, WINCH.z)]);

  // How far it has wound (the pawl keeps it, the save keeps it too), and the curtain to match.
  let wound = woundOf(flag), w0 = wound, notch = Math.floor(wound * 40);
  const showWound = () => {
    drumMesh.rotation.x = -wound * 14 * Math.PI * 2;                   // 14 turns of the drum, bottom to top
    if (curtain) curtain.setLevel(curtainLevel(wound, FIRE.start), 0);
  };
  showWound();
  const reachTop = (quiet) => {
    wound = 1; w0 = 1; showWound();
    set(F.winchWound, 1); set(F.curtainUp);
    if (quiet) return;
    sound('curtainStop', [0, 10.5, FIRE.z], 1);
    toast('The iron curtain is up. The organ stands in the light.', 4);
  };
  play.thing({
    id: KURSAAL.things.winch, zone: Z, pos: [WINCH.x - 0.05, Y + 1.0, WINCH.z - 0.5], radius: 0.3,
    // you hold the handle for what is left of the way up
    hold: () => holdLeft(w0),
    progress: (k) => w0 + (1 - w0) * k,
    prompt: () => prompts(flag).winch,
    enabled: () => winchPowered(flag) && !flag(F.curtainUp),
    refuse: () => { if (!flag(F.curtainUp)) toast(HINTS.winch); },
    onHold: (k) => {
      if (k < 0) {
        // let go: the pawl drops into the ratchet and holds the curtain where it is
        w0 = wound; set(F.winchWound, Math.round(wound * 1000) / 1000);
        handleMesh.rotation.x = 0;
        return;
      }
      wound = Math.min(1, w0 + (1 - w0) * k); handleMesh.rotation.x = -0.5;
      showWound();
      const n = Math.floor(wound * 40);
      if (n !== notch) { notch = n; sound('ratchet', [WINCH.x - 0.3, WINCH.drumY + 0.2, WINCH.z], 0.7); }
    },
    use: () => { handleMesh.rotation.x = 0; reachTop(false); },
  });

  // ------------------------------------------------------------------ the organ console
  // The one key that still speaks: a little whiter than the others, it dips when played. The
  // sound comes from the pipes, not from the console.
  const key = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.11), M.ivory); key.position.set(KEY.x, KEY.y, KEY.z); add(shade(key));
  let keyDown = 0;
  zone.updaters.push((dt) => { if (keyDown > 0) { keyDown = Math.max(0, keyDown - dt); key.position.y = KEY.y - (keyDown > 0 ? 0.007 : 0); } });
  play.thing({
    id: KURSAAL.things.organ, zone: Z, pos: [KEY.x + 0.1, Y + 0.95, KEY.z], radius: 0.45,
    prompt: () => prompts(flag).organ,
    enabled: () => organReady(flag),
    refuse: () => { sound('organKey', key.position, 0.8); toast(HINTS.organ); },
    use: () => {
      keyDown = 2.2; key.position.y = KEY.y - 0.007;
      sound('organKey', key.position, 0.8);
      sound('organNote', ORGAN_PIPE, 1);
      if (!flag(F.organPlayed)) { set(F.organPlayed); toast('One pipe answers. The others stay silent, for now.', 4); }
    },
  });

  // ------------------------------------------------------------------ tokens and score pages
  TOKENS.forEach((p, i) => {
    const coin = new THREE.Mesh(P.coinGeo, P.coin), glint = new THREE.Sprite(P.glint.clone()); glint.scale.setScalar(0.2);
    add(coin, 3); add(glint, 2);
    play.token({ id: KURSAAL.tokens[i], zone: Z, pos: p, mesh: coin, glint });
  });
  PAGES.forEach(([x, y, z, turn], i) => {
    const page = new THREE.Mesh(M.pageGeo, M.page); page.rotation.set(0, turn, 0); page.castShadow = false; page.receiveShadow = true;
    const glint = new THREE.Sprite(M.pageGlint.clone()); glint.scale.setScalar(0.2);
    add(page, 3); add(glint, 2);
    play.token({ id: KURSAAL.pages[i], zone: Z, kind: 'page', spin: false, radius: 0.16, pos: [x, y, z], mesh: page, glint });
  });

  // ------------------------------------------------------------------ the dive: air station 3, the breach
  // [dive] Air station 3, just inside the west stalls door where the water begins: hold E to set it
  // up (the Kursaal mission's first step). You wake a step east of it, in the water, facing it.
  const S3 = KURSAAL.station;
  if (game.dive) game.dive.station({ id: S3.id, zone: Z, pos: S3.pos, yaw: S3.yaw });
  // The breach (docs/dive.md): the pit floor has given way in a ragged hole. The boards stay solid
  // underfoot (the hall's light is baked over them, and a new hole would need a new bake): what you
  // see is the hole, black and edged with broken boards and silt, and diving down into it takes
  // you through (src/world/zones/deep.story.js). Seeing it from the bottom of the pit, close
  // enough for the lamp, is the step 'see' of the mission 'kursaal.breach'.
  const BR = KURSAAL.breach, [bx, by, bz] = BR.pos;
  const hole = breachMeshes(BR.hole); hole.position.set(bx, by, bz); add(hole);
  zone.updaters.push(() => {
    if (flag(F.breachFound) || !game.player || !game.player.underwater) return;
    const c = game.camera.position;
    if (Math.hypot(c.x - bx, c.z - bz) > BR.see || c.y > by + 2.4) return;
    set(F.breachFound);
    if (game.ui) game.ui.subtitle('The pit floor has given way. The water goes down through the hole, further than your lamp reaches. It is warmer here.', 6);
  });

  // ------------------------------------------------------------------ the saved state, applied
  if (flag(F.lightsOn)) game.lamps.set(Z, KURSAAL.lampGroup, true, { instant: true });
  if (flag(F.curtainUp)) reachTop(true);
}

// One fuse. `old`: a fuse that has sat in its holder for decades (browner, its label gone grey).
function fuseMesh(M, old = false) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.034, 0.042), old ? M.porcelainOld : M.porcelain); g.add(body);
  for (const sx of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.004, 0.018), M.brass); blade.position.x = sx * 0.052; g.add(blade);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.03, 0.038), M.brass); cap.position.x = sx * 0.039; g.add(cap);
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.02), M.brass); lug.position.set(sx * 0.028, 0.024, 0); g.add(lug);
  }
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.043), M.enamel); g.add(band);
  return merged(g);
}

// Many small parts drawn as one: a mesh (a draw call) per material instead of one per part. The
// result has the group's own place and turn, so it moves like the group would have.
function merged(group) {
  const out = new THREE.Group();
  out.position.copy(group.position); out.quaternion.copy(group.quaternion); out.scale.copy(group.scale);
  group.position.set(0, 0, 0); group.quaternion.identity(); group.scale.set(1, 1, 1);
  group.updateMatrixWorld(true);
  const byMat = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(o.geometry.clone().applyMatrix4(o.matrixWorld));
  });
  for (const [mat, list] of byMat) {
    out.add(new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], mat));
    if (list.length > 1) for (const g of list) g.dispose();
  }
  return out;
}

// Materials for the Kursaal's play props, made once per game (the zone's photo materials where
// they fit; small painted ones for the rest).
function materials(game) {
  if (game.mats._kursaalPlay) return game.mats._kursaalPlay;
  const m = game.mats, std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
  const M = {
    iron: m.ironRusty || m.iron, brass: m.brassWorn || m.brass, wood: m.planksDark || m.wood, porcelain: m.porcelain,
    porcelainOld: std({ color: 0xc9bc9c, roughness: 0.4 }),
    copper: std({ color: 0xb87048, metalness: 1, roughness: 0.38 }),
    slate: std({ color: 0x3a3a38, roughness: 0.7 }),
    bakelite: std({ color: 0x2a1a12, roughness: 0.35 }),
    enamel: std({ color: 0xd8d0b8, roughness: 0.3 }),
    machine: std({ color: 0x3f5547, roughness: 0.55, metalness: 0.3 }),   // machine green, dulled with dust
    rope: std({ color: 0x4a4640, roughness: 0.6, metalness: 0.6 }),       // wire rope wound on the drum
    wire: std({ color: 0x55524c, roughness: 0.5, metalness: 0.7 }),
    ivory: std({ color: 0xece2c8, roughness: 0.25 }),
    page: std({ map: scoreTexture(), roughness: 0.9, side: THREE.DoubleSide }),
    pageGeo: pageGeometry(0.25, 0.33),
    pageGlint: null,
  };
  const pg = m._play && m._play.glint ? m._play.glint : null;
  M.pageGlint = new THREE.SpriteMaterial({ map: pg ? pg.map : null, color: new THREE.Color(2.6, 2.6, 2.3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  game.mats._kursaalPlay = M;
  return M;
}

// A sheet lying flat, its long sides curling up a little (paper that dried after the flood).
function pageGeometry(w, h) {
  const g = new THREE.PlaneGeometry(w, h, 8, 2).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2); p.setY(i, 0.012 * x * x + 0.004 * Math.sin(p.getZ(i) * 20)); }
  g.computeVertexNormals();
  return g;
}

// A page of organ music, painted in code: two staves joined by a brace (the manuals) and one for
// the pedals, notes and bar lines, on cream paper browned at the edges, with a water stain.
function scoreTexture() {
  const W = 256, H = 340, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), R = rng(1979);
  g.fillStyle = '#e6d9bb'; g.fillRect(0, 0, W, H);
  const edge = g.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 230);
  edge.addColorStop(0, 'rgba(120,80,30,0)'); edge.addColorStop(1, 'rgba(120,80,30,0.35)');
  g.fillStyle = edge; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(40,30,25,0.85)'; g.fillStyle = 'rgba(30,22,18,0.9)'; g.lineWidth = 1;
  for (let sys = 0; sys < 3; sys++) {
    const top = 36 + sys * 100;
    for (let staff = 0; staff < 3; staff++) {
      const y0 = top + staff * 28;
      for (let l = 0; l < 5; l++) { g.beginPath(); g.moveTo(22, y0 + l * 4.5); g.lineTo(W - 18, y0 + l * 4.5); g.stroke(); }
      for (let n = 0; n < 14; n++) {
        const x = 36 + n * 14.5 + R() * 3, y = y0 - 4 + Math.floor(R() * 12) * 2.25;
        g.beginPath(); g.ellipse(x, y, 2.6, 1.9, -0.4, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(x + 2.4, y); g.lineTo(x + 2.4, y - 13); g.stroke();
        if (n % 4 === 3) { g.beginPath(); g.moveTo(x + 8, y0); g.lineTo(x + 8, y0 + 18); g.stroke(); }
      }
    }
    g.lineWidth = 2; g.beginPath(); g.moveTo(20, top); g.lineTo(20, top + 46); g.stroke(); g.lineWidth = 1;
  }
  // a tide mark from the water, and foxing
  g.strokeStyle = 'rgba(110,80,40,0.35)'; g.lineWidth = 5; g.beginPath(); g.ellipse(W * 0.66, H * 0.8, 60, 42, 0.3, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(130,90,40,${0.05 + R() * 0.15})`; g.beginPath(); g.arc(R() * W, R() * H, 1 + R() * 3, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// The breach's look: a ragged black hole in the pit floor (an ellipse of rx by rz with a broken
// edge), a rim of silt round it, and the ends of snapped floor boards hanging over it. Its centre
// is the group's origin, on the floor. Basic materials: the hole is darkness, nothing lights it.
function breachMeshes({ rx, rz }) {
  const R = rng(1979), g = new THREE.Group();
  const ragged = (sx, sz, jit) => {
    const s = new THREE.Shape(), n = 28;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, k = i === n ? 1 : 1 - jit + R() * jit * 2;
      const x = Math.cos(a) * sx * k, z = Math.sin(a) * sz * k;
      if (i === 0) s.moveTo(x, z); else s.lineTo(x, z);
    }
    return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
  };
  const silt = new THREE.Mesh(ragged(rx + 0.45, rz + 0.4, 0.14), new THREE.MeshBasicMaterial({ color: 0x1a1712, transparent: true, opacity: 0.75, depthWrite: false }));
  const dark = new THREE.Mesh(ragged(rx, rz, 0.12), new THREE.MeshBasicMaterial({ color: 0x010203 }));
  silt.position.y = 0.012; dark.position.y = 0.02;
  g.add(silt, dark);
  const wood = new THREE.MeshBasicMaterial({ color: 0x2a1d12 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + R() * 0.5, len = 0.35 + R() * 0.4;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, len), wood);
    board.position.set(Math.cos(a) * (rx - len * 0.3), 0.03 - R() * 0.05, Math.sin(a) * (rz - len * 0.3));
    board.rotation.set(-0.2 - R() * 0.35, -a + Math.PI / 2, 0);
    g.add(board);
  }
  g.name = 'kursaal.breach';
  return g;
}
