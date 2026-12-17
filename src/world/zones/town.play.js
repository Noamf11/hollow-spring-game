// The town square: what you can DO here (the architecture is in town.square.js; where everything
// stands is in town.layout.js). The story starts here: the company's van and air station 1
// (docs/dive.md; the mission is 'town.van' in src/game/quests/town.js).
//
// Ids (for prompts, tests and the quest files):
//   things   'greatHall.northDoor' (E from inside the hall draws the bolts; it swings out onto the
//            perron), 'town.station1' (air station 1, by the van's back doors: hold E to set it
//            up, flag 'town.station1.set'), 'town.buvetteDoor' (locked; it opens with the brass key
//            'story.m09.key', or from inside: 'town.buvetteLock', the key left in the lock), 'town.tap' (hold E 1.5 s),
//            'town.hatch', 'town.pianoBench' (old sheet music in Lucienne's back room),
//            'town.framedPage' (the framed page above the range in Théo's kitchen), 'town.tram'
//            (the driver's duty sheet), 'town.fountain', 'town.scaffold', 'town.closure' (the
//            notice on the advertising column)
//   helper   target 'town.hatchVent' (the grating under the buvette's counter), press 'town.hatchBolt'
//   tokens   'town.t1' (tram roof), 'town.t2' (among the fountain's coins), 'town.t3' (in spa cup
//            no. 23), counted as the set 'town' together with t4..t8 in the other P2 zones
//   flags    'greatHall.northDoorOpen', 'town.buvetteOpen', 'town.buvetteTap', 'town.hatchBolt',
//            'town.hatchOpen', 'town.score3', 'town.score4', 'town.dusk', 'town.lampsOn'
//   notes    'town.note.tramSheet', 'town.note.closure' (their text: src/game/quests/town.js)
// Every door and story flag here is shared when friends play together (share()).
//
// The clock: the city above stays calm and sunny (docs/dive.md), so it is golden hour for as long
// as the dive goes on. Only when you come back up out of the Deep ('deep.escaped') does the sun
// start down (time 2 over 480 s) and 'town.dusk' is set; once Dutoit has told you the truth at the
// van ('story.ending') it sets (2 to 2.6 over 300 s); at 2.2 the lamp posts fade in
// ('town.lampsOn'). Those numbers belong to this one event: they live here, not in tuning.js.
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { damp } from '../../util.js';
import { merge } from '../kit/geom.js';
import { T } from './town.layout.js';
import { playShops } from './town.shops.play.js';
import { notes as TOWN_NOTES } from '../../game/quests/town.js';

const Z = 'town';
const DUSK = { to: 2, seconds: 480 }, NIGHT = { to: 2.6, seconds: 300 }, LAMPS_AT = 2.2;
const TAP_HOLD = 1.5;           // seconds of E on the spring tap (docs/town.md)
const SWING = 1.6;              // seconds a scripted door takes to swing open

export function playTown(play, zone, game) {
  const M = materials(game);
  const st = play.state, flag = (n) => !!st.flag(n), set = (n, v = true) => st.setFlag(n, v);
  // [coop] a world flag changed HERE: saved, and told to the others when playing together
  const share = (n, v = true) => (game.net ? game.net.share(n, v) : set(n, v));
  const shared = (n, fn) => { if (game.net) game.net.on(n, fn); };
  // (small props cast no shadow: each caster is drawn again into the sun's shadow map)
  const add = (o, z = zone, shadow = true) => { o.traverse((c) => { if (c.isMesh) { c.castShadow = shadow; c.receiveShadow = true; } }); z.group.add(o); return o; };
  const toast = (t, s = 2.6) => { if (game.ui) game.ui.toast(t, s); };
  const sound = (id, pos, volume = 0.7) => { if (game.audio) game.audio.play(id, { pos, volume }); };
  const read = (id) => { const n = TOWN_NOTES.find((x) => x.id === id); if (n && game.ui) game.ui.subtitle(`${n.title}.  ${n.text}`); };
  const questDone = (id) => { const r = st.quest && st.quest(id); return !!(r && r.end); };
  // Run fn once the flag is set, whoever set it (here, a friend, a test or the saved game).
  // instant: it was already so when we arrived (no swing, no sound). The check runs with the
  // updaters of the zone the thing stands in (a zone's updaters run only while it is drawn).
  const whenFlag = (n, fn, z = zone) => {
    let did = false; const go = (instant) => { if (!did) { did = true; fn(instant); } };
    if (flag(n)) go(true);
    shared(n, (v, why) => { if (v) go(!(why && why.live)); });
    z.updaters.push(() => { if (!did && flag(n)) go(false); });
  };

  // [dive] Air station 1: the yellow cross sprayed on the street by the van's open back doors
  // (town.van.js). Setting it up is the van mission's last step; it faces east, so you wake (if
  // you ever do here) on the street between it and the perron, looking at the van.
  const S1 = T.van.station1;
  if (game.dive) game.dive.station({ id: S1.id, zone: Z, pos: S1.pos, yaw: Math.PI / 2 });

  // A solid that can be taken away again (a shut door). Geometry in world coordinates.
  const removable = (zoneName, geo) => {
    const z = game.world.zones.get(zoneName);
    const bvh = play.solids(zoneName, [geo]), key = `${zoneName}:solid${z.extraColliders.length}`;
    return () => {
      const i = z.extraColliders.indexOf(bvh); if (i >= 0) z.extraColliders.splice(i, 1);
      game.world.refreshColliders();
      if (play.physics && play.physics.rigid) play.physics.rigid.removeStatic(key);
    };
  };
  // A prop made of parts: geometries collected per material, then one mesh per material (each
  // mesh is a draw call, twice with its shadow: a door of twenty boxes would cost forty).
  const kit = () => {
    const parts = new Map();
    const api = {
      add(mat, geo) { if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(geo); return api; },
      box(mat, x, y, z, sx, sy, sz) { return api.add(mat, new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z)); },
      group() { const g = new THREE.Group(); for (const [m, list] of parts) g.add(new THREE.Mesh(merge(list), m)); return g; },
    };
    return api;
  };
  // A door leaf w wide and h tall, hung from a hinge at `hinge` ([x, y, z], y = its foot). side
  // +1: the leaf runs east (+x) from its hinge, -1: west. Glazed leaves are frosted below `glass`.
  const leaf = (w, h, t, mat, hinge, side, glass = 0) => {
    const k = kit(), c = side * w / 2;          // c: the middle of the leaf, from its hinge
    if (glass) {
      k.box(mat, c - w / 2 + 0.045, h / 2, 0, 0.09, h, t).box(mat, c + w / 2 - 0.045, h / 2, 0, 0.09, h, t);
      k.box(mat, c, 0.08, 0, w, 0.16, t).box(mat, c, h - 0.05, 0, w, 0.1, t).box(mat, c, glass, 0, w, 0.07, t);
      k.box(M.frosted, c, (0.16 + glass) / 2, 0, w - 0.16, glass - 0.16, 0.012);
      k.box(M.glass, c, (glass + h - 0.1) / 2, 0, w - 0.16, h - 0.1 - glass, 0.01);
      k.box(mat, c + side * (w / 2 - 0.1), 1.05, 0, 0.03, 0.03, t + 0.1);      // the handle's spindle and grips
      for (const s of [-1, 1]) k.box(mat, c + side * (w / 2 - 0.1), 1.05, s * (t / 2 + 0.05), 0.02, 0.15, 0.02);
    } else {
      k.box(mat, c, h / 2, 0, w, h, t);
      // two raised panels on each face; the strap hinges and the ring handles in iron
      for (const [y, hh] of [[0.25 + h * 0.19, h * 0.38], [h * 0.62 + 0.15, h * 0.38]]) k.box(mat, c, y, 0, w - 0.24, hh, t + 0.03);
      for (const y of [0.35, h - 0.35]) k.box(M.iron, c - side * w * 0.2, y, 0, w * 0.6, 0.05, t + 0.02);
      for (const s of [-1, 1]) k.add(M.iron, new THREE.TorusGeometry(0.06, 0.01, 6, 14).translate(c + side * (w / 2 - 0.14), 1.0, s * (t / 2 + 0.03)));
    }
    const pivot = k.group(); pivot.position.set(...hinge);
    return { pivot, side };
  };
  // Swing leaves open toward -z (north: the way both doors here open): rotation side * angle.
  const swing = (leaves, angle, instant) => {
    if (instant) { for (const l of leaves) l.pivot.rotation.y = l.side * angle; return; }
    let k = 0;
    play.anims.push((dt) => { k = Math.min(1, k + dt / SWING); const e = 1 - (1 - k) ** 3; for (const l of leaves) l.pivot.rotation.y = l.side * angle * e; return k < 1; });
  };

  // ------------------------------------------------------------------ the Great Hall's north door
  // Two oak leaves in the arch onto the perron, bolted on the hall's side. E from inside draws the
  // bolts and they swing out over the perron. From the square they do not move.
  const hall = game.world.zones.get('greatHall');
  if (hall) {
    const D = T.doors.northDoor, y0 = D.sill, h = 2.15, w = D.w / 2, zf = D.z - 0.22;   // the leaves hang near the wall's outer face
    const L1 = leaf(w, h, 0.08, M.wood, [-D.w / 2, y0, zf], 1), L2 = leaf(w, h, 0.08, M.wood, [D.w / 2, y0, zf], -1);
    const g = new THREE.Group(); g.add(L1.pivot, L2.pivot); add(g, hall);
    // the bolts: two iron bars across the leaves on the hall's side, drawn aside when it opens
    const bolts = new THREE.Mesh(merge([0.95, 1.6].map((y) => new THREE.BoxGeometry(1.1, 0.06, 0.05).translate(0, y0 + y, zf + 0.08))), M.iron);
    add(bolts, hall);
    const unsolid = removable('greatHall', new THREE.BoxGeometry(D.w, h, 0.14).translate(0, y0 + h / 2, zf));
    // (the camera, not the feet: it is what reaches for the door)
    const outside = () => game.camera.position.z < zf - 0.05;
    const thing = play.thing({
      id: D.id, zone: 'greatHall', pos: [0, y0 + 1.25, zf + 0.12], radius: 0.7,
      prompt: () => (flag(D.flag) ? null : outside() ? { key: 'E', text: 'Bolted on the other side' } : { key: 'E', text: 'Draw the bolts and open the door' }),
      enabled: () => !flag(D.flag) && !outside(),
      refuse: () => { if (!flag(D.flag)) toast('It does not move. Bolted from inside the hall.'); },
      use: () => share(D.flag),
    });
    whenFlag(D.flag, (instant) => {
      unsolid(); thing.prompt = () => null;
      bolts.position.x = -0.75;
      swing([L1, L2], 1.65, instant);
      if (!instant) sound('door', [0, y0 + 1.2, zf], 0.8);
    }, hall);
    // [story] The company had the bolts drawn for its diver: once the van mission is done (the kit
    // on, air station 1 set up), the door stands open and the hall is the next mission. The way
    // round over the roofs stays for the hotel's own quest.
    zone.updaters.push(() => { if (!flag(D.flag) && questDone('town.van')) share(D.flag); });
  }

  // ------------------------------------------------------------------ the buvette
  const V = T.buvette, [bcx, bcz] = V.c, bfl = V.floor, C = V.counter;
  {
    // the door: two glazed iron leaves in the south bay (between the columns at +-15 degrees),
    // frosted below like the rest of the pavilion, opening inward
    const rc = V.r - 0.12, a = (0.5 / 12) * Math.PI * 2, hx = Math.sin(a) * rc - 0.06, zf = bcz + Math.cos(a) * rc, h = 2.4;
    const L1 = leaf(hx, h, 0.045, M.ironGreen, [bcx - hx, bfl + 0.02, zf], 1, V.frosted);
    const L2 = leaf(hx, h, 0.045, M.ironGreen, [bcx + hx, bfl + 0.02, zf], -1, V.frosted);
    const g = new THREE.Group(); g.add(L1.pivot, L2.pivot); add(g);
    const unsolid = removable(Z, new THREE.BoxGeometry(2 * hx, h, 0.1).translate(bcx, bfl + h / 2, zf));
    const D = V.door;
    const thing = play.thing({
      id: D.id, zone: Z, pos: [bcx, bfl + 1.1, zf + 0.06], radius: 0.6,
      prompt: () => (flag(D.flag) ? null : flag('story.m09.key') ? { key: 'E', text: 'Unlock the buvette with the brass key' } : { key: 'E', text: 'Try the door' }),
      enabled: () => !flag(D.flag) && flag('story.m09.key'),
      refuse: () => { if (!flag(D.flag)) { toast('Locked. A brass keyhole big enough for a thumb.'); sound('clank', [bcx, bfl + 1, zf], 0.3); } },
      use: () => share(D.flag),
    });
    // the same door from inside (you came up through the hatch): the owner left the key in the lock
    const lock = play.thing({
      id: 'town.buvetteLock', zone: Z, pos: [bcx, bfl + 1.1, zf - 0.06], radius: 0.6,
      prompt: () => (flag(D.flag) ? null : { key: 'E', text: 'Turn the key left in the lock' }),
      enabled: () => !flag(D.flag),
      use: () => share(D.flag),
    });
    whenFlag(D.flag, (instant) => { unsolid(); thing.prompt = () => null; lock.prompt = () => null; swing([L1, L2], 1.5, instant); if (!instant) sound('creak', [bcx, bfl + 1.2, zf], 0.8); });
  }
  // the tap: a swan-neck brass spout from its pillar over the counter's basin, a cross handle on
  // top; hold E and the warm spring runs again
  {
    const tp = V.tap.pos, px = tp[0], pz = tp[2] - 0.05, top = C.top + 0.38;
    const neck = new THREE.CatmullRomCurve3([new THREE.Vector3(px, top - 0.08, pz), new THREE.Vector3(px, top + 0.06, pz + 0.12), new THREE.Vector3(px, top + 0.02, pz + 0.42), new THREE.Vector3(px, top - 0.1, pz + 0.6)]);
    add(new THREE.Mesh(new THREE.TubeGeometry(neck, 24, 0.017, 10, false), M.brass), zone, false);
    const mouth = neck.getPoint(1);
    const handle = new THREE.Mesh(merge([new THREE.BoxGeometry(0.17, 0.016, 0.016), new THREE.BoxGeometry(0.016, 0.016, 0.17), new THREE.SphereGeometry(0.022, 10, 8)]), M.brass);
    handle.position.set(px, top + 0.03, pz); add(handle, zone, false);
    // the running water: a thin falling thread (its texture runs along the tube) and the pool it fills
    const basin = C.top - 0.07;
    const fall = new THREE.LineCurve3(new THREE.Vector3(mouth.x, mouth.y - 0.01, mouth.z), new THREE.Vector3(mouth.x, basin, mouth.z));
    const stream = new THREE.Mesh(new THREE.TubeGeometry(fall, 4, 0.011, 10, false), M.stream); stream.visible = false; zone.group.add(stream);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.295, 32).rotateX(-Math.PI / 2), M.water);
    pool.position.set(C.c[0], basin + 0.025, C.c[1]); pool.visible = false; zone.group.add(pool);
    play.thing({
      id: V.tap.id, zone: Z, pos: [px, top, pz], radius: 0.3, hold: TAP_HOLD,
      prompt: () => (flag(V.tap.flag) ? null : { key: 'E', text: 'Hold E: turn the spring tap' }),
      enabled: () => !flag(V.tap.flag),
      onHold: (k) => { handle.rotation.y = k * Math.PI * 0.75; },
      use: () => share(V.tap.flag),
    });
    whenFlag(V.tap.flag, (instant) => { stream.visible = pool.visible = true; handle.rotation.y = Math.PI * 0.75; if (!instant) sound('valve', [px, top, pz], 0.6); });
    zone.updaters.push((dt) => { if (stream.visible && M.stream.map) M.stream.map.offset.x = (M.stream.map.offset.x - dt * 1.6) % 1; });
  }
  // the loose grating at the counter's foot: brass bars on a flap hinged at the top, lifted by the
  // helper's back as it squeezes through
  const GR = V.grating, gp = GR.pos;
  const bars = [];
  for (let i = 0; i < 7; i++) bars.push(new THREE.BoxGeometry(0.014, GR.h - 0.02, 0.012).translate(-GR.w / 2 + 0.04 + (i * (GR.w - 0.08)) / 6, -GR.h / 2, 0));
  for (const y of [-0.03, -GR.h / 2, -GR.h + 0.03]) bars.push(new THREE.BoxGeometry(GR.w - 0.02, 0.02, 0.014).translate(0, y, 0));
  const flap = new THREE.Mesh(merge(bars), M.brass); flap.position.set(gp[0], gp[1] + GR.h / 2, gp[2] - 0.02);
  add(flap, zone, false);
  // the hatch in the floor, on its counterweight: shut, and bolted from below until the helper
  // slides the bolt ('town.hatchOpen'); then it lifts by itself
  const H = V.hatch, hp = H.pos;
  // (hinged on its north edge; the iron chequer ribs and the lifting ring are part of the plate)
  const lidParts = [new THREE.BoxGeometry(H.w - 0.02, 0.035, H.w - 0.02).translate(0, -0.018, H.w / 2)];
  for (let i = 0; i < 5; i++) lidParts.push(new THREE.BoxGeometry(H.w - 0.12, 0.012, 0.025).translate(0, 0.004, 0.12 + i * 0.19));
  lidParts.push(new THREE.TorusGeometry(0.05, 0.008, 6, 16).rotateX(Math.PI / 2).translate(0, 0.006, H.w - 0.12));
  const lid = new THREE.Mesh(merge(lidParts), M.ironGreen); lid.position.set(hp[0], hp[1], hp[2] - H.w / 2);
  add(lid);
  const unlid = removable(Z, new THREE.BoxGeometry(H.w, 0.06, H.w).translate(hp[0], hp[1] - 0.03, hp[2]));
  let lift = 0, lifting = false;
  play.thing({
    id: H.id, zone: Z, pos: [hp[0], hp[1] + 0.15, hp[2]], radius: 0.55,
    prompt: () => (flag(H.flag) ? { key: 'E', text: 'Look down the shaft' } : { key: 'E', text: 'Lift the hatch' }),
    enabled: () => flag(H.flag),
    refuse: () => { toast('It will not move. Bolted from below.'); sound('clank', hp, 0.35); },
    use: () => toast('A ladder goes down into the dark. Warm air breathes up it.', 3.2),
  });
  whenFlag(H.flag, (instant) => { unlid(); lifting = true; if (instant) lift = 1; else sound('creak', hp, 0.8); });
  zone.updaters.push((dt) => { if (lifting && lift < 1) lift = Math.min(1, damp(lift, 1.02, 1.6, dt)); lid.rotation.x = -1.9 * lift; });

  // ------------------------------------------------------------------ the helper's job: the grating
  if (game.helper) {
    const hv = T.hatchVent;
    game.helper.target({
      id: hv.id, zone: Z, kind: hv.kind, label: hv.label, pos: hv.pos, radius: 0.24, approach: hv.approach,
      passage: hv.passage, gap: hv.gap, press: hv.press,
      onPress: () => { sound('clank', T.buvette.bolt.pos, 0.6); share(hv.press); share(H.flag); },
    });
    let up = 0;
    zone.updaters.push((dt) => {
      const b = game.helper.brain, p = b && b.pos; if (!p) return;
      const near = Math.hypot(p[0] - gp[0], p[2] - gp[2]) < 0.5 && p[1] < bfl + 0.6 ? 1 : 0;
      up = damp(up, near * 1.3, 10, dt);
      flap.rotation.x = up;
    });
  }

  // (score pages 3 and 4, the piano bench and the framed page, and the café and kiosk hides: town.shops.play.js)
  playShops(play, zone, game);

  // ------------------------------------------------------------------ things to look at
  const car = T.tram.car, ac = T.advertisingColumn, FT = T.fountain, S = T.scaffold, street = T.y.street;
  const note = (id, pos, flagId, verb) => play.thing({
    id, zone: Z, pos, radius: 0.35,
    prompt: () => ({ key: 'E', text: flag(flagId) ? 'Read it again' : verb }),
    use: () => { share(flagId); read(flagId); sound('paper', pos, 0.5); },
  });
  note('town.tram', [car.x0 + 0.75, car.floor + 1.1, (car.z0 + car.z1) / 2 + 0.25], 'town.note.tramSheet', 'Read the duty sheet');
  note('town.closure', [ac.c[0], street + 1.6, ac.c[1] + ac.d / 2 + 0.03], 'town.note.closure', 'Read the notice');
  play.thing({
    id: 'town.fountain', zone: Z, pos: [FT.c[0] - FT.r * 0.7, FT.rimTop + 0.1, FT.c[1] + FT.r * 0.7], radius: 0.6,
    prompt: () => ({ key: 'E', text: 'Put a hand in the water' }),
    use: () => toast('Warm. As warm as a bath. Coins glint on the bottom, some of them older than the town.', 3.4),
  });
  play.thing({
    id: 'town.scaffold', zone: Z, pos: [S.foot[0] + 0.9, street + 1.4, S.foot[1]], radius: 0.5,
    prompt: () => ({ key: 'E', text: 'Read the board' }),
    use: () => toast('TRAVAUX. Entreprise Rigal. Work stopped in March 1979. The planks still lead up to the colonnade roof.', 3.6),
  });

  // ------------------------------------------------------------------ tokens t1..t3
  for (const id of ['t1', 't2', 't3']) {
    const p = T.tokens[id].pos;
    const coin = new THREE.Mesh(M.coinGeo, M.coin);
    const glint = new THREE.Sprite(M.glint.clone()); glint.scale.setScalar(0.2);   // own material: each one flares on its own
    coin.layers.set(3); glint.layers.set(2);
    zone.group.add(coin, glint);
    play.token({ id: `${Z}.${id}`, zone: Z, set: 'town', pos: p, mesh: coin, glint });
  }
  // spa cup no. 23 stands apart on the counter, the token in it
  {
    const p = T.tokens.t3.pos;
    const cup = new THREE.Mesh(new THREE.LatheGeometry([[0.025, 0], [0.033, 0.005], [0.036, 0.04], [0.04, 0.07], [0.037, 0.07], [0.032, 0.045], [0.028, 0.008], [0, 0.006]].map(([r, hh]) => new THREE.Vector2(r, hh)), 16), M.porcelain);
    cup.position.set(p[0], C.top, p[2]); add(cup, zone, false);
  }

  // ------------------------------------------------------------------ the tram's loose door leaf
  // The folding doors on the north side are fixed open; one leaf has lost its catch and moves in
  // the wind.
  {
    const dx = car.doors[1] + 0.5, zf = car.z0 - 0.03;
    const pivot = kit().box(M.tramCream, -0.24, 0.98, 0, 0.48, 1.95, 0.03).box(M.glass, -0.24, 1.45, -0.02, 0.36, 0.9, 0.012).group();
    pivot.position.set(dx, car.floor + 0.05, zf);
    add(pivot);
    let t = 0;
    zone.updaters.push((dt) => { t += dt; pivot.rotation.y = -0.4 - 0.22 * Math.max(0, Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1)); });
  }

  // ------------------------------------------------------------------ the clock and the lamps
  let lampsLit = false;
  const lightUp = (instant) => { if (lampsLit) return; lampsLit = true; game.lamps.set(Z, 'posts', true, { instant, stagger: 0.3, from: [0, 0, -41] }); };
  if (flag('town.lampsOn')) lightUp(true);
  shared('town.lampsOn', (v) => { if (v) lightUp(false); });
  zone.updaters.push(() => {
    const env = game.env; if (!env) return;
    if (!flag('town.dusk') && flag('deep.escaped')) share('town.dusk');
    if (flag('story.ending')) { if (env.targetTime < NIGHT.to) { env.clockSpeed = (NIGHT.to - DUSK.to) / NIGHT.seconds; env.targetTime = NIGHT.to; } }
    else if (flag('town.dusk') && env.targetTime < DUSK.to) { env.clockSpeed = DUSK.to / DUSK.seconds; env.targetTime = DUSK.to; }
    if (!flag('town.lampsOn') && env.time >= LAMPS_AT) share('town.lampsOn');
    if (flag('town.lampsOn') && !lampsLit) lightUp(false);
  });

  // (No patrol walks the square: the city above stays calm, docs/dive.md. The Attendant's round
  // and its hiding spots are kept for the creatures below; the hides still stand in the shops.)
}

// Materials for the square's play props. Most are shared with the hall's (greatHall.play.js
// makes game.mats._play first: the token's coin and glint, the falling water).
function materials(game) {
  if (game.mats._town) return game.mats._town;
  const base = game.mats, hall = base._play || {};
  const std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
  const M = {
    brass: base.brassTap || base.brass, iron: base.ironBlack || base.iron, ironGreen: base.ironGreen || base.iron, wood: base.wood,
    glass: base.glass, frosted: base.frosted || base.glass, tramCream: base.tramCream || base.wood, velvet: base.velvet || base.fabric,
    gilt: base.gilt || base.brass, walnut: base.seatWood || base.wood, porcelain: base.porcelain,
    paper: hall.paper || std({ color: 0xdcd0b0, roughness: 0.92 }),
    paperOld: std({ color: 0xb8a77e, roughness: 0.95 }),
    coin: hall.coin || std({ color: 0xe0ac4a, metalness: 1, roughness: 0.22, emissive: 0x4a300c, emissiveIntensity: 0.9 }),
    coinGeo: hall.coinGeo || new THREE.CylinderGeometry(0.08, 0.08, 0.017, 24).rotateX(Math.PI / 2),
    glint: hall.glint || new THREE.SpriteMaterial({ color: 0xffd080, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    stream: hall.stream || std({ color: 0xd8ecea, roughness: 0.05, transparent: true, opacity: 0.5, depthWrite: false }),
    // the warm spring in the counter's basin: clear, a little green from the marble under it
    water: std({ color: 0x9cbcb0, roughness: 0.03, transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 1.4 }),
  };
  base._town = M;
  return M;
}
