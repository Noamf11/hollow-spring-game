// The Great Thermal Hall: what you can DO here (the architecture is in greatHall.js).
//
// The hall's little story:
//   The pool is low and green (deep enough to swim at the north end, knee deep at the south).
//   At its north end stands the inlet valve, but its red
//   handwheel is gone. It lies up on the east gallery, on a window sill, where someone left it
//   the day the baths closed. Carry it down, fit it, hold E to turn it, and warm spring water
//   pours into the pool until it is full. The switch on the first column by the entrance brings
//   the hall's lamps on, one after another. Eight brass tokens hide around the hall; some need a
//   dive, one needs a running jump between the two high ledges over the entrance.
//
// Ids (for prompts and tests): things 'greatHall.valve', 'greatHall.lampSwitch'; carryables 'greatHall.wheel',
// 'greatHall.beachBall', 'greatHall.beachBall2', 'greatHall.rubberBall' (and the furniture and
// floats of greatHall.props.js); tokens 'greatHall.t1'..'t8';
// flags 'greatHall.wheelFitted', 'greatHall.valveOpen', 'greatHall.poolFull', 'greatHall.lampsOn'.
// The helper robot's job here (see helperJob below): target 'greatHall.pumpVent', latch
// 'greatHall.pumpLatch', thing 'greatHall.pumpLog'; flags 'greatHall.pumpVent', 'greatHall.note.pumpLog'.
// The four flags are shared when friends play together (src/net/net.js): changed here with
// share(), and changed by someone else in the handlers near the end of this file.
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { TUNING } from '../../tuning.js';
import { rng, clamp, damp } from '../../util.js';
import { propsGreatHall } from './greatHall.props.js';
import { merge } from '../kit/geom.js';
import { notes as HALL_NOTES } from '../../game/quests/greatHall.js';

const Z = 'greatHall';
const VALVE = { x: -3.2, z: -14.6 };          // the inlet valve, on the floor between the pool and the dais
const SPOUT = { x: -3.2, y: -0.34, z: -12.98 };   // where the water comes out, on the pool's north wall
const SWITCH = { x: -8.665, y: 1.38, z: 19.25 };  // lamp switch on the east face of the first west column

export function playGreatHall(play, zone, game) {
  const M = materials(game);
  const add = (o, layer = 0) => { if (layer) o.traverse((c) => c.layers.set(layer)); zone.group.add(o); return o; };
  const st = play.state, flag = (n) => st.flag(Z + '.' + n), set = (n, v = true) => st.setFlag(Z + '.' + n, v);
  // [coop] a world flag changed HERE: saved, and told to the others when playing together
  const share = (n, v = true) => (game.net ? game.net.share(Z + '.' + n, v) : set(n, v));
  const shared = (n, fn) => { if (game.net) game.net.on(Z + '.' + n, fn); };
  // [/coop]
  const pool = zone.waters.find((w) => w.id === 'greatPool');
  zone.title ??= 'the Great Hall';     // set in greatHall.js; kept here for zones built by tests

  // ------------------------------------------------------------------ the inlet valve
  // A cast-iron riser coming out of the floor, a flange on top and a square spindle the
  // handwheel slots onto. A pipe runs along the floor to the pool edge and disappears into it.
  const valve = new THREE.Group(); valve.position.set(VALVE.x, 0, VALVE.z);
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.86, 18), M.iron); riser.position.y = 0.43;
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 20), M.iron); flange.position.y = 0.86;
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 6), M.brass, 6);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; bolts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.12, 0.895, Math.sin(a) * 0.12)); }
  const spindle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.035), M.brass); spindle.position.y = 0.94;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.06, 20), M.iron); foot.position.y = 0.03;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.012), M.brass); plate.position.set(0, 0.62, 0.096); plate.rotation.x = -0.12;
  valve.add(riser, flange, bolts, spindle, foot, plate);
  // floor pipe from the riser to the pool edge, then down the inside of the pool wall to the spout
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, Math.abs(VALVE.z - (-13.25)), 12), M.iron);
  pipe.rotation.x = Math.PI / 2; pipe.position.set(VALVE.x, 0.07, (VALVE.z + -13.25) / 2);
  const clampA = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.06), M.iron); clampA.position.set(VALVE.x, 0.015, -14.0);
  valve.updateMatrixWorld(true);
  // the spout: a short bronze pipe with a flared lip, sticking out of the pool wall
  const spout = new THREE.Group(); spout.position.set(SPOUT.x, SPOUT.y, SPOUT.z);
  const sp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.26, 14), M.copper); sp1.rotation.x = Math.PI / 2; sp1.position.z = 0.13;
  const sp2 = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.06, 0.06, 14, 1, true), M.copper); sp2.rotation.x = Math.PI / 2; sp2.position.z = 0.27;
  const sp3 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 16), M.copper); sp3.rotation.x = Math.PI / 2; sp3.position.z = 0.01;
  spout.add(sp1, sp2, sp3);
  for (const o of [valve, pipe, clampA, spout]) { o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); add(o); }
  const valveSolid = play.solids(Z, [new THREE.CylinderGeometry(0.15, 0.15, 0.95, 10).translate(VALVE.x, 0.475, VALVE.z),
    new THREE.BoxGeometry(0.11, 0.125, Math.abs(VALVE.z + 13.25)).translate(VALVE.x, 0.0625, (VALVE.z - 13.25) / 2)]);

  // The falling water: a tube along the path of a thrown stream (a parabola), rebuilt when the
  // water level changes, with a streaky texture sliding down it.
  const stream = new THREE.Mesh(new THREE.BufferGeometry(), M.stream);
  stream.visible = false; stream.renderOrder = 6; add(stream);
  let streamLevel = null, splashT = 0, filling = false;
  const shapeStream = (level) => {
    const drop = SPOUT.y - level; if (drop < 0.02) return false;
    const vz = 1.15, g = 9.81, tEnd = Math.sqrt((2 * drop) / g), pts = [];
    for (let i = 0; i <= 16; i++) { const t = (i / 16) * tEnd; pts.push(new THREE.Vector3(SPOUT.x, SPOUT.y - 0.5 * g * t * t, SPOUT.z + 0.29 + vz * t)); }
    stream.geometry.dispose();
    stream.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.042, 10, false);
    stream.userData.land = pts[pts.length - 1];
    return true;
  };

  // The handwheel (painted red, so it can be spotted across the hall). Built lying flat.
  const wheel = new THREE.Group(); wheel.name = 'handwheel';
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 10, 36), M.red); rim.rotation.x = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 14), M.red);
  wheel.add(rim, hub);
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.016, 0.026), M.red); s.rotation.y = (i / 3) * Math.PI; wheel.add(s); }
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8), M.wood); knob.position.set(0.2, 0.045, 0); wheel.add(knob);
  wheel.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  add(wheel);

  // On the spindle. A valve that was opened shows the wheel where the opening turn left it.
  const SEAT = new THREE.Vector3(VALVE.x, 0.985, VALVE.z), FLAT = new THREE.Quaternion(), TURNS = 1.5;
  const seatWheel = () => { wheel.position.copy(SEAT); wheel.rotation.set(0, flag('valveOpen') ? -TURNS * 2 * Math.PI : 0, 0); };
  let wheelItem = null;
  if (flag('wheelFitted')) seatWheel();
  else wheelItem = play.carryable({
    id: Z + '.wheel', zone: Z, name: 'the red handwheel', mesh: wheel, upright: true, reach: 0.24, offset: [0, -0.028, 0],
    pos: [16.08, 5.96, -16.5],         // the east gallery, on the sill of the northern window
    body: { radius: 0.05, bounce: 0.12, friction: 0.9, roll: 8, airDrag: 0.02, density: 7.5 }, throwScale: 0.6,
    // with the physics engine: a real flat wheel (it still never turns over: see `upright`)
    rigid: { parts: [{ cylinder: [0.022, 0.222], at: [0, -0.028, 0] }], mass: 3.5, friction: 0.8, restitution: 0.12, linearDamping: 0.02, angularDamping: 2 },
  });
  if (wheelItem) wheelItem.body.sound = 'clank';

  // A save made halfway through the filling loads as a full pool: the flag says so too, or the
  // "pool is full" moment would never come.
  const startFill = (instant) => {
    const secs = instant ? 0 : TUNING.water.fillSeconds;
    game.water.setLevel('greatPool', pool.fullLevel, secs);
    if (instant) { share('poolFull'); return; }
    filling = true; stream.visible = true; streamLevel = null;
  };
  // Turning the wheel: it follows the hold, creaks once per notch, and springs back if you let go early.
  let notch = -1, turned = 0, springBack = 0;
  const turnWheel = (k) => {
    if (k >= 0) {
      springBack++;                                   // stops a spring-back that is still running
      turned = k; wheel.rotation.y = -k * TURNS * 2 * Math.PI;
      const n = Math.floor(k * 9);
      if (n !== notch) { notch = n; if (game.audio) game.audio.play('creak', { pos: wheel.position, volume: 0.5 }); }
      return;
    }
    notch = -1;
    const id = ++springBack, from = turned;
    let t = 0;
    play.anims.push((dt) => {
      if (id !== springBack) return false;
      t = Math.min(1, t + dt / 0.35);
      turned = from * (1 - t) * (1 - t); wheel.rotation.y = -turned * TURNS * 2 * Math.PI;
      return t < 1;
    });
  };
  const valveThing = play.thing({
    id: Z + '.valve', zone: Z, pos: [VALVE.x, 0.95, VALVE.z], radius: 0.28, hold: 1.6, own: [valveSolid],
    prompt: () => flag('valveOpen') ? null : flag('wheelFitted') ? { key: 'E', text: 'Open the inlet valve' } : { text: 'The handwheel is missing' },
    enabled: () => flag('wheelFitted') && !flag('valveOpen'),
    refuse: () => { if (!flag('wheelFitted') && game.ui) game.ui.toast('Someone took the handwheel. It must still be in the hall.', 3.5); },
    accepts: (c) => c.id === Z + '.wheel' && !flag('wheelFitted'),
    promptWith: () => ({ key: 'E', text: 'Fit the handwheel' }),
    useWith: (c) => {
      play.consume(c); wheelItem = null;
      // slide it down onto the spindle
      const from = wheel.position.clone(), q0 = wheel.quaternion.clone(); let k = 0;
      play.anims.push((dt) => { k = Math.min(1, k + dt / 0.35); wheel.position.lerpVectors(from, SEAT, k * k); wheel.quaternion.slerpQuaternions(q0, FLAT, k); return k < 1; });
      share('wheelFitted');
      if (game.audio) game.audio.play('clank', { pos: new THREE.Vector3(VALVE.x, 1, VALVE.z), volume: 0.8 });
    },
    onHold: turnWheel,
    use: () => {
      if (flag('valveOpen')) return;        // (someone else opened it while this hold was running)
      springBack++; turned = 1; wheel.rotation.y = -TURNS * 2 * Math.PI;
      share('valveOpen');
      if (game.audio) game.audio.play('valve', { pos: new THREE.Vector3(VALVE.x, 1, VALVE.z), volume: 1 });
      if (game.ui) game.ui.toast('Water! Warm spring water pours into the pool.', 3.5);
      startFill(false);
    },
  });

  // ------------------------------------------------------------------ the lamp switch
  const box = new THREE.Group(); box.position.set(SWITCH.x, SWITCH.y, SWITCH.z);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.32), M.wood); back.position.x = 0.0;
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.36, 0.22), M.porcelain); face.position.x = 0.043;
  const pivot = new THREE.Group(); pivot.position.set(0.05, 0, 0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, 0.05), M.copperBright); arm.position.set(0.035, 0.07, 0);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10), M.black); grip.rotation.x = Math.PI / 2; grip.position.set(0.045, 0.155, 0);
  pivot.add(arm, grip);
  const contacts = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.07), M.copperBright); contacts.position.set(0.065, 0.14, 0);
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.3 - SWITCH.y - 0.23, 8), M.iron); conduit.position.set(-0.01, (2.3 - SWITCH.y + 0.23) / 2, 0);
  box.add(back, face, pivot, contacts, conduit);
  box.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  add(box);
  const leverAngle = (on) => (on ? -0.22 : -(Math.PI - 0.55));     // rotation about z: up into the contacts = on, down and out = off
  pivot.rotation.z = leverAngle(flag('lampsOn'));
  play.thing({
    id: Z + '.lampSwitch', zone: Z, pos: [SWITCH.x + 0.08, SWITCH.y, SWITCH.z], radius: 0.22,
    prompt: () => ({ key: 'E', text: flag('lampsOn') ? 'Switch the lamps off' : 'Switch on the lamps' }),
    use: () => {
      const on = !flag('lampsOn'); share('lampsOn', on);
      throwSwitch(on, true);
    },
  });
  // the lever moves, it clicks, and the lamps come on (or go out) one after another from the switch
  function throwSwitch(on, sound) {
    const a0 = pivot.rotation.z, a1 = leverAngle(on); let k = 0;
    play.anims.push((dt) => { k = Math.min(1, k + dt / 0.18); pivot.rotation.z = a0 + (a1 - a0) * (1 - (1 - k) * (1 - k)); return k < 1; });
    if (sound && game.audio) game.audio.play('switch', { pos: box.position, volume: 0.9 });
    game.lamps.set(Z, null, on, { from: [SWITCH.x, 4, SWITCH.z], stagger: 0.085 });
  }

  // ------------------------------------------------------------------ brass tokens
  const TOKENS = [
    [-4.4, 0.1, 16.6],       // t1: on the floor near the entrance, to show what tokens look like
    [1.4, -1.21, 11.0],      // t2: on the pool floor at the shallow end (wade in)
    [3.6, -2.26, -11.6],     // t3: the deep end (a dive once the pool is full)
    [1.9, 0.6, -18.3],       // t4: in the warm basin on the dais
    [0, 5.62, 21.35],        // t5: in the air between the two high ledges over the entrance: jump for it
    [-16.1, 6.0, -5.5],      // t6: on a west gallery window sill, in the sun
    [0, 5.1, -21.55],        // t7: on the north gallery bridge, under the stained window
    [-7.9, 0.53, -21.4],     // t8: behind the western palm on the dais
  ];
  TOKENS.forEach((p, i) => {
    const coin = new THREE.Mesh(M.coinGeo, M.coin);
    const glint = new THREE.Sprite(M.glint.clone()); glint.scale.setScalar(0.2);   // own material: each one flares on its own
    add(coin, 3); add(glint, 2);
    play.token({ id: `${Z}.t${i + 1}`, zone: Z, pos: p, mesh: coin, glint });
  });

  // ------------------------------------------------------------------ things to throw
  const ball = (id, name, mat, r, pos, body) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), mat); m.castShadow = true; m.receiveShadow = true;
    add(m);
    return play.carryable({ id: `${Z}.${id}`, zone: Z, name, mesh: m, pos, body: Object.assign({ radius: r }, body) });
  };
  const beach = TUNING.balls.beach;
  ball('beachBall', 'the beach ball', M.beach, 0.21, [6.6, 0.21, 1.4], beach).body.sound = 'bounceSoft';
  ball('beachBall2', 'the beach ball', M.beach2, 0.21, [-2.6, -0.9, 3.5], beach).body.sound = 'bounceSoft';
  ball('rubberBall', 'the rubber ball', M.rubber, 0.095, [-14.1, 0.095, 1.2], TUNING.balls.rubber).body.sound = 'bounce';

  // ------------------------------------------------------------------ [systems] the helper's job
  if (game.helper) helperJob(play, zone, game, M, add, flag, set);

  // ------------------------------------------------------------------ playing together
  // [coop] Someone else in the room changed the hall: make it match here. The flag is already
  // set when these run. why.live is false while catching up on arriving (then things simply are
  // as the others left them, without sounds or messages); why.name says who did it.
  const fitWheelHere = () => {
    if (wheelItem) { play.consume(wheelItem); wheelItem = null; }      // still loose here, maybe in our own hands
    if (play.holding === valveThing) { play.holding = null; play.holdT = 0; }
    springBack++; seatWheel(); turned = flag('valveOpen') ? 1 : 0;
  };
  shared('wheelFitted', (on, why) => {
    if (!on) return;
    fitWheelHere();
    if (!why.live) return;
    if (game.audio) game.audio.play('clank', { pos: new THREE.Vector3(VALVE.x, 1, VALVE.z), volume: 0.8 });
    if (game.ui) game.ui.toast(`${why.name} fitted the handwheel.`, 3);
  });
  shared('valveOpen', (on, why) => {
    if (!on) return;
    fitWheelHere();
    if (why.live) {
      if (game.audio) game.audio.play('valve', { pos: new THREE.Vector3(VALVE.x, 1, VALVE.z), volume: 1 });
      if (game.ui) game.ui.toast(`${why.name} opened the inlet valve. Warm water pours into the pool.`, 3.5);
    }
    if (!filling) startFill(flag('poolFull'));          // arriving late to a full pool: it is full
  });
  shared('poolFull', (on, why) => {
    // the others' pool is full: so is ours, unless ours is about to be (then it finishes itself)
    if (on && flag('valveOpen') && (!why.live || !filling)) startFill(true);
  });
  shared('lampsOn', (on, why) => {
    throwSwitch(on, why.live);
    if (why.live && game.ui) game.ui.toast(`${why.name} switched the lamps ${on ? 'on' : 'off'}.`, 3);
  });
  // [/coop]

  // ------------------------------------------------------------------ [attendant] the night watchman
  // Once the first token is found, the Attendant walks his round of the hall (src/actors/attendant.js):
  // in at the north door from the concert hall, along the west aisle trying the steam-room doors,
  // round the south end by the entrance, up the east aisle past the shutters, over the dais.
  // Three cloakroom lockers to hide in; the benches in the middle of the aisles are where you wake.
  // Ids: lockers 'greatHall.locker1'..'locker3', benches 'greatHall.benchW', 'greatHall.benchE',
  // route points 'greatHall.<name>' (below).
  if (game.hide) game.hide.addLockers(zone, [
    { id: Z + '.locker1', pos: [-15.69, 0, 1.95], yaw: -Math.PI / 2 },     // west aisle, beside the bench
    { id: Z + '.locker2', pos: [15.69, 0, -14.65], yaw: Math.PI / 2 },     // east aisle, north end
    { id: Z + '.locker3', pos: [-5.2, 0, 21.69], yaw: 0 },                 // by the entrance, on the south wall
  ]);
  if (game.attendant) {
    const R = (id, x, y, z, wait = 0, links = []) => ({ id: Z + '.' + id, pos: [x, y, z], wait, links: links.map((l) => Z + '.' + l) });
    const points = [
      R('entrance', 0, 0, 20.6, 2.5), R('sw', -4.0, 0, 17.6), R('poolSW', -7.4, 0, 14.4), R('poolW', -7.6, 0, 11.4),
      R('archWS', -9.0, 0, 11.0), R('westDoorS', -15.0, 0, 11.0, 2.5), R('aisleWS', -12.7, 0, 8.6), R('aisleW', -12.7, 0, 0),
      R('westDoorN', -15.0, 0, -11.0, 2), R('aisleWN', -12.7, 0, -16.5), R('archWN', -9.0, 0, -16.5), R('daisW', -6.6, 0, -15.6),
      R('daisWUp', -4.8, 0.45, -17.6), R('northW', -4.4, 0.45, -21.4), R('northDoor', 0, 0.45, -21.5, 3), R('northE', 4.4, 0.45, -21.4),
      R('daisEUp', 4.8, 0.45, -17.6), R('daisE', 6.6, 0, -15.6), R('archEN', 9.0, 0, -16.5), R('aisleEN', 12.7, 0, -16.5),
      R('shutterN', 15.0, 0, -5.5, 2), R('aisleE', 12.7, 0, 0), R('shutterS', 15.2, 0, 4.3, 2), R('aisleES1', 12.9, 0, 5.0),
      R('aisleES', 12.7, 0, 11.0), R('archES', 9.0, 0, 11.0), R('poolE', 7.6, 0, 11.4), R('poolSE', 7.4, 0, 14.4), R('se', 4.0, 0, 17.6),
      // short cuts he may take when he follows you or comes to look (not part of his round)
      // (the deck lane runs between the pool's edge and the loungers, x = 6.85 each side)
      R('archW', -9.0, 0, 0, 0, ['aisleW']), R('deckWS', -6.85, 0, 11.6, 0, ['poolW']), R('deckW', -6.85, 0, 0, 0, ['archW', 'deckWS']),
      R('deckWN', -6.85, 0, -11.6, 0, ['deckW', 'daisW']),
      R('archE', 9.0, 0, 0, 0, ['aisleE']), R('deckES', 6.85, 0, 11.6, 0, ['poolE']), R('deckE', 6.85, 0, 0, 0, ['archE', 'deckES']),
      R('deckEN', 6.85, 0, -11.6, 0, ['deckE', 'daisE']),
      R('south', 0, 0, 17.4, 0, ['sw', 'se', 'entrance']),
    ];
    const loop = ['entrance', 'sw', 'poolSW', 'poolW', 'archWS', 'westDoorS', 'aisleWS', 'aisleW', 'westDoorN', 'aisleWN', 'archWN', 'daisW',
      'daisWUp', 'northW', 'northDoor', 'northE', 'daisEUp', 'daisE', 'archEN', 'aisleEN', 'shutterN', 'aisleE', 'shutterS', 'aisleES1',
      'aisleES', 'archES', 'poolE', 'poolSE', 'se'].map((id) => Z + '.' + id);
    game.attendant.addRoute(zone, {
      points, loop, spawn: Z + '.northDoor',
      benches: [{ id: Z + '.benchW', pos: [-15.0, 0, 0], yaw: -Math.PI / 2 }, { id: Z + '.benchE', pos: [15.0, 0, 0], yaw: Math.PI / 2 }],
      when: () => st.tokenCount(Z + '.') >= 1,       // the opening stays calm: he comes after the first token
    });
  }
  // [/attendant]

  // ------------------------------------------------------------------ the saved state, applied
  if (flag('valveOpen')) startFill(true);
  if (flag('lampsOn')) game.lamps.set(Z, null, true, { instant: true });

  // ------------------------------------------------------------------ loose furniture and floats
  // (after the water level is set: the floats are put on the surface as it is now)
  propsGreatHall(play, zone, game);

  // Every frame while the pool fills: the stream follows the rising water and ripples where it
  // lands. Once the water covers the spout the stream is gone, but the inflow still churns the
  // surface above it. The pool counts as full from its water level alone.
  zone.updaters.push((dt) => {
    if (!filling) return;
    const q = game.water.query(SPOUT.x, -3, SPOUT.z + 0.6), level = q ? q.surfaceY : pool.level;
    if (stream.visible) {
      if (streamLevel === null || Math.abs(level - streamLevel) > 0.025) { streamLevel = level; if (!shapeStream(level)) stream.visible = false; }
      M.stream.map.offset.x = (M.stream.map.offset.x - dt * 1.6) % 1;     // the threads of air slide down the stream
    }
    splashT -= dt;
    if (splashT < 0) {
      splashT = 0.11;
      if (stream.visible && stream.userData.land) { const L = stream.userData.land; game.water.splash(L.x, level, L.z, 0.45); }
      else game.water.splash(SPOUT.x, level, SPOUT.z + 0.45, 0.2);
    }
    if (level >= pool.fullLevel - 0.02) {
      filling = false; stream.visible = false;
      if (!flag('poolFull')) { share('poolFull'); if (game.ui) game.ui.toast('The great pool is full again.', 3); }
    }
  });

  // [dive] An air station beside the deep end, on the east side of the pool: hold E to set it
  // up. From then on its regulator fills your tank within reach, and you wake here.
  if (game.dive) game.dive.station({ id: Z + '.station1', zone: Z, pos: [6.8, 0, -9.6], yaw: Math.PI / 2 });
}

// [systems] The helper robot (src/actors/robot.js) rests by the entrance until Q wakes it. Its job
// in this hall: an iron grille low in the east face of the dais, the way into the old pump chamber
// underneath, 50 cm wide and 38 cm high. Too small for a person; the helper fits. Inside it presses
// the latch of the attendant's locker and comes back out, and a folded paper slides out after it:
// the pump room log, which tells where the handwheel went (a second way into the water puzzle).
const VENT = { x: 8.5, y0: 0.03, y1: 0.41, z: -17.7, w: 0.5 };    // the opening, in the dais's east face (x = 8.5)
const NOTE = { x: 8.93, z: -17.62, yaw: 0.5 };                     // where the paper comes to rest, on the aisle floor
const HELPER_REST = { pos: [2.6, 0, 15.9], yaw: 2.5 };            // on the floor right of the way in, facing the door
function helperJob(play, zone, game, M, add, flag, set) {
  const helper = game.helper, h = VENT.y1 - VENT.y0, cy = (VENT.y0 + VENT.y1) / 2;
  helper.restAt(Z, HELPER_REST.pos, HELPER_REST.yaw);
  // The frame: four brass bars standing 2.5 cm proud of the stone. The grille is a flap hung
  // from its top edge; the helper lifts it as it squeezes under, and it is left a little ajar.
  const fw = 0.045, fd = 0.025, side = VENT.w / 2 + fw / 2;
  const frame = new THREE.Mesh(merge([
    new THREE.BoxGeometry(fd, fw, VENT.w + 2 * fw).translate(0, VENT.y1 + fw / 2, 0),
    new THREE.BoxGeometry(fd, VENT.y0, VENT.w + 2 * fw).translate(0, VENT.y0 / 2, 0),
    new THREE.BoxGeometry(fd, h, fw).translate(0, cy, -side), new THREE.BoxGeometry(fd, h, fw).translate(0, cy, side),
  ]), M.brass);
  frame.position.set(VENT.x + fd / 2, 0, VENT.z);
  const bars = [];
  for (let i = 0; i < 7; i++) bars.push(new THREE.BoxGeometry(0.012, h - 0.01, 0.014).translate(0, -h / 2, -VENT.w / 2 + 0.035 + (i * (VENT.w - 0.07)) / 6));
  for (const y of [-0.014, -h / 2, -h + 0.016]) bars.push(new THREE.BoxGeometry(0.016, 0.022, VENT.w - 0.012).translate(0, y, 0));
  const flap = new THREE.Mesh(merge(bars), M.copper);     // bronze bars: they show against the dark behind them
  flap.position.set(VENT.x + 0.014, VENT.y1, VENT.z);
  // The dark behind the bars (the dais is solid stone in the model; this is the chamber's dark).
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(VENT.w, h).rotateY(Math.PI / 2), M.dark);
  hole.position.set(VENT.x + 0.003, cy, VENT.z);
  // The folded paper, in two halves meeting at the fold like a low tent.
  const half = () => new THREE.BoxGeometry(0.075, 0.002, 0.105);
  const paper = new THREE.Mesh(merge([half().translate(-0.0375, 0, 0).rotateZ(0.16), half().translate(0.0375, 0, 0).rotateZ(-0.16)]).translate(0, 0.013, 0), M.paper);
  paper.visible = false;
  for (const o of [frame, flap, paper]) o.receiveShadow = true;     // too small and low to cast shadows worth their draw calls
  add(frame); add(flap); add(hole); add(paper);

  const log = HALL_NOTES.find((n) => n.id === Z + '.note.pumpLog');
  let noteThing = null;
  const showNote = (slide) => {
    paper.visible = true; paper.rotation.y = NOTE.yaw;
    if (!noteThing) noteThing = play.thing({
      id: Z + '.pumpLog', zone: Z, pos: [NOTE.x, 0.04, NOTE.z], radius: 0.16,
      prompt: () => (flag('note.pumpLog') ? null : { key: 'E', text: 'Read the folded paper' }),
      enabled: () => !flag('note.pumpLog'),
      use: () => {
        set('note.pumpLog'); paper.visible = false;
        if (game.audio) game.audio.play('paper', { pos: paper.position, volume: 0.7 });
        if (game.ui && log) game.ui.subtitle(`${log.title}.  ${log.text}`);
      },
    });
    if (!slide) { paper.position.set(NOTE.x, 0, NOTE.z); return; }
    // pushed out from the dark under the bars, sliding to a stop on the floor
    let k = 0;
    play.anims.push((dt) => {
      k = Math.min(1, k + dt / 0.7); const e = 1 - (1 - k) * (1 - k);
      paper.position.set(VENT.x - 0.05 + (NOTE.x - VENT.x + 0.05) * e, 0, VENT.z + (NOTE.z - VENT.z) * e);
      return k < 1;
    });
  };
  if (flag('pumpVent') && !flag('note.pumpLog')) showNote(false);

  helper.target({
    id: Z + '.pumpVent', zone: Z, kind: 'vent', label: 'the grille under the dais',
    pos: [VENT.x + 0.03, cy, VENT.z], radius: 0.24,
    approach: [VENT.x + 0.8, 0.3, VENT.z],
    passage: [[VENT.x + 0.05, cy, VENT.z], [VENT.x - 0.6, cy, VENT.z], [VENT.x - 1.9, cy, VENT.z - 0.5]],
    gap: { w: VENT.w, h }, press: Z + '.pumpLatch',
    onPress: () => {
      if (game.audio) game.audio.play('clank', { pos: new THREE.Vector3(VENT.x - 1.9, 0.2, VENT.z), volume: 0.45 });
      set('pumpVent');
    },
    onExit: () => { if (flag('pumpVent') && !flag('note.pumpLog') && !paper.visible) showNote(true); },
  });

  // The flap follows the helper: lifted while it is right at the mouth, going in or coming out.
  let lift = flag('pumpVent') ? 0.22 : 0;
  zone.updaters.push((dt) => {
    const p = helper.brain.pos, near = Math.abs(p[2] - VENT.z) < 0.4 && p[1] < 0.7 ? clamp(1 - Math.abs(p[0] - VENT.x) / 0.45, 0, 1) : 0;
    const rest = flag('pumpVent') ? 0.22 : 0;
    lift = damp(lift, Math.max(rest, near * 1.35), 10, dt);
    flap.rotation.z = lift;
  });
}

// Materials for the play props. Made once per game and kept on game.mats so every zone shares them
// (the Kursaal's tokens use the same coin and glint: see kursaal.play.js).
export function materials(game) {
  if (game.mats._play) return game.mats._play;
  const base = game.mats;
  const std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
  const M = {
    iron: base.iron, brass: base.brass, copper: base.copper || base.brass, wood: base.wood, black: base.black || std({ color: 0x111111, roughness: 0.6 }),
    porcelain: std({ color: 0xcfc6b0, roughness: 0.32 }),
    copperBright: std({ color: 0xc8794a, metalness: 1, roughness: 0.32 }),
    red: std({ color: 0x8c2a1e, roughness: 0.5, metalness: 0.25 }),
    coin: std({ color: 0xe0ac4a, metalness: 1, roughness: 0.22, emissive: 0x4a300c, emissiveIntensity: 0.9 }),
    coinGeo: tokenGeometry(),
    beach: std({ map: beachTexture(['#c8553d', '#f2e8cf', '#3d7ea6', '#f2c14e', '#f2e8cf', '#5b8e7d']), roughness: 0.42 }),
    beach2: std({ map: beachTexture(['#d17a22', '#f2e8cf', '#7a4e8c', '#f2e8cf', '#2f8f83', '#f2e8cf']), roughness: 0.42 }),
    rubber: std({ color: 0x9b2c26, roughness: 0.55 }),
    paper: std({ color: 0xdcd0b0, roughness: 0.92 }),                                 // [systems] the pump log
    dark: new THREE.MeshBasicMaterial({ color: 0x070605 }),                           // [systems] the dark inside a vent
    stream: std({ color: 0xffffff, map: streakTexture(), roughness: 0.05, metalness: 0, transparent: true, opacity: 1, depthWrite: false, envMapIntensity: 1.5 }),
    glint: new THREE.SpriteMaterial({ map: glintTexture(), color: new THREE.Color(5, 3.6, 1.9), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  };
  M.stream.map.wrapS = M.stream.map.wrapT = THREE.RepeatWrapping; M.stream.map.repeat.set(1.5, 2);
  base._play = M;
  return M;
}

// A token seen edge-on in profile (distance from the axis, height), spun round the axis: a rim,
// a thinner face, and a hole in the middle.
function tokenGeometry() {
  const P = [[0.016, -0.004], [0.016, 0.004], [0.024, 0.0055], [0.062, 0.0055], [0.066, 0.0085], [0.078, 0.0085], [0.08, 0.006], [0.08, -0.006], [0.078, -0.0085], [0.066, -0.0085], [0.062, -0.0055], [0.024, -0.0055], [0.016, -0.004]];
  const g = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  g.computeVertexNormals();
  return g.rotateX(Math.PI / 2);      // stand it up: it spins about the vertical axis
}

// Painted in code: six coloured segments round the ball, white caps at the poles.
function beachTexture(cols) {
  const c = canvas(256, 128), g = c.getContext('2d'), R = rng(cols.length * 31 + cols[0].charCodeAt(1));
  cols.forEach((col, i) => { g.fillStyle = col; g.fillRect((i * 256) / cols.length, 0, 256 / cols.length + 1, 128); });
  g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, 256, 12); g.fillRect(0, 116, 256, 12);
  // sun-faded and a little grubby
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${90 + R() * 60},${80 + R() * 40},60,${R() * 0.08})`; g.fillRect(R() * 256, R() * 128, 2 + R() * 6, 2 + R() * 4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// Falling water: mostly clear (low alpha, pale green-blue) with white threads of air running along
// it. On a tube, the texture's x runs along the stream and y runs round it, so the threads are
// long in x. Each is drawn at shifted copies too, so the texture repeats without a seam.
function streakTexture() {
  const c = canvas(128, 64), g = c.getContext('2d'), R = rng(77);
  g.fillStyle = 'rgba(200,226,224,0.13)'; g.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 60; i++) {
    const x = R() * 128, w = 12 + R() * 50, y = R() * 64, h = 1 + R() * 2.5, a = 0.2 + R() * 0.45;
    g.fillStyle = `rgba(245,250,250,${a})`;
    for (const dx of [0, -128]) for (const dy of [0, -64, 64]) g.fillRect(x + dx, y + dy, w, h);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// A soft round glow with a faint four-pointed star: the sparkle that gives tokens away.
function glintTexture() {
  const c = canvas(64, 64), g = c.getContext('2d');
  const blob = (sx, sy, a) => {
    g.save(); g.translate(32, 32); g.scale(sx, sy);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 32);
    r.addColorStop(0, `rgba(255,255,255,${a})`); r.addColorStop(0.2, `rgba(255,255,255,${a * 0.45})`); r.addColorStop(0.55, `rgba(255,255,255,${a * 0.07})`); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(-32, -32, 64, 64); g.restore();
  };
  g.globalCompositeOperation = 'lighter';
  blob(1, 1, 1); blob(1, 0.07, 0.8); blob(0.07, 1, 0.8);
  return new THREE.CanvasTexture(c);
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
