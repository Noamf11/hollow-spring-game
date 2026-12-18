// The Hôtel des Cures: what you can DO here (the architecture is in hotel.js).
//
// The hotel's part of P2's loop (side quest `town.hotel`, docs/town.md):
//   You come in from above, through the laundry bridge's door onto the gallery. Down in the lobby
//   the revolving door is held by two things: the luggage cart, loaded with suitcases, wedged in
//   the drum's lobby quarter (hold E: pull it out), and the floor bolt at the foot of a wing
//   (E: draw it). Then the wings fold back against the drum's sides, `hotel.frontDoorOpen` is set,
//   and the street has a door into the hotel.
//   The porter's register, open on the lodge's desk (`hotel.note.register`), and the photograph of
//   the Kursaal's opening night above the reception (`hotel.note.photo`) are notes for the journal.
//   Token t7 lies in the stuck elevator car: drop onto its roof from the gallery and in through
//   the hatch.
//
// Ids (for prompts and tests): things 'hotel.cart', 'hotel.frontDoor' (the bolt), 'hotel.register',
// 'hotel.photo'; token 'town.t7' (set "town"); flags 'hotel.cartOut', 'hotel.frontDoorOpen'
// (shared when playing together), notes 'hotel.note.register', 'hotel.note.photo'.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T, inBox } from './town.layout.js';
import { materials } from './greatHall.play.js';
import { HOTEL_PLACES } from './hotel.js';
import { notes as TOWN_NOTES } from '../../game/quests/town.js';

const Z = 'hotel';
const RD = T.hotel.revolvingDoor, DOOR = T.doors.hotelFront;
const C = { x: RD.x, y: RD.y, z: DOOR.z }, RAD = RD.d / 2;
// the wings' angles (local +x of a wing points along (cos a, 0, -sin a)): jammed in an X, every
// quarter closed; open, folded two and two against the drum's east and west sides
const JAMMED = [0, 1, 2, 3].map((i) => ({ a: Math.PI / 4 + (i * Math.PI) / 2, x: 0, z: 0 }));
const FOLDED = [{ a: Math.PI / 2, x: 0.74, z: 0.52 }, { a: Math.PI / 2, x: 0.68, z: 0.52 }, { a: Math.PI / 2, x: -0.68, z: 0.52 }, { a: Math.PI / 2, x: -0.74, z: 0.52 }];
const WING = { len: RAD - 0.04, h: 2.1 };
const CART_IN = { x: C.x - 0.05, z: C.z + 0.88, rot: 0.08 }, CART_OUT = { x: C.x + 1.7, z: C.z + 2.6, rot: 0.7 };

export function playHotel(play, zone, game) {
  const M = materials(game);
  const add = (o, layer = 0) => { if (layer) o.traverse((c) => c.layers.set(layer)); zone.group.add(o); return o; };
  const st = play.state, flag = (n) => st.flag(n);
  const share = (id, v = true) => (game.net ? game.net.share(id, v) : st.setFlag(id, v));
  const shared = (id, fn) => { if (game.net) game.net.on(id, fn); };
  const note = (id) => TOWN_NOTES.find((n) => n.id === id);
  zone.title ??= 'the Hôtel des Cures';
  const glass = game.mats.glass;

  // ------------------------------------------------------------------ the revolving door's wings
  const drum = add(new THREE.Group()); drum.position.set(C.x, C.y, C.z);
  const wingGeo = {
    frame: [new THREE.BoxGeometry(WING.len, 0.05, 0.05).translate(WING.len / 2, 0.025, 0), new THREE.BoxGeometry(WING.len, 0.05, 0.05).translate(WING.len / 2, WING.h - 0.025, 0),
      new THREE.BoxGeometry(WING.len, 0.18, 0.04).translate(WING.len / 2, 0.14, 0), new THREE.BoxGeometry(0.05, WING.h, 0.05).translate(WING.len - 0.025, WING.h / 2, 0),
      new THREE.BoxGeometry(0.06, WING.h, 0.06).translate(0.03, WING.h / 2, 0), new THREE.BoxGeometry(WING.len - 0.1, 0.03, 0.045).translate(WING.len / 2, 1.0, 0)],
    pane: new THREE.PlaneGeometry(WING.len - 0.1, WING.h - 0.3).translate(WING.len / 2, WING.h / 2 + 0.08, 0),
    back: new THREE.PlaneGeometry(WING.len - 0.1, WING.h - 0.3).rotateY(Math.PI).translate(WING.len / 2, WING.h / 2 + 0.08, 0),
  };
  // one mesh per material per wing: the frame's six bars were six draw calls each, and the four
  // wings with their glass cost the street view 33 calls of a dozen triangles
  const frameGeo = mergeGeometries(wingGeo.frame), paneGeo = mergeGeometries([wingGeo.pane, wingGeo.back]);
  const wings = JAMMED.map((s, i) => {
    const w = new THREE.Group();
    const fr = new THREE.Mesh(frameGeo, M.brass); fr.castShadow = true; fr.receiveShadow = true; w.add(fr);
    // one wing's pane is cracked across: it took the cart
    w.add(new THREE.Mesh(paneGeo, glass));
    if (i === 1) { const crack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.006, 0.052).rotateZ(0.35).translate(0.5, 1.3, 0), M.iron); w.add(crack); }
    drum.add(w);
    return w;
  });
  const place = (k) => wings.forEach((w, i) => {
    const a = JAMMED[i], b = FOLDED[i];
    w.rotation.y = a.a + (b.a - a.a) * k;
    w.position.set(a.x + (b.x - a.x) * k, 0, a.z + (b.z - a.z) * k);
    w.updateMatrixWorld(true);
  });
  // their collision: thin boxes where the wings are now (replaced when they fold)
  let wingBVH = null;
  const wingSolids = () => {
    drum.updateMatrixWorld(true);
    const geos = wings.map((w) => { return new THREE.BoxGeometry(WING.len, WING.h, 0.08).translate(WING.len / 2, WING.h / 2, 0).applyMatrix4(w.matrixWorld).toNonIndexed(); });
    const n = geos.reduce((s, g) => s + g.attributes.position.array.length, 0), all = new Float32Array(n); let o = 0;
    for (const g of geos) { all.set(g.attributes.position.array, o); o += g.attributes.position.array.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    const list = zone.extraColliders || (zone.extraColliders = []);
    if (wingBVH) list.splice(list.indexOf(wingBVH), 1);
    wingBVH = new MeshBVH(g); list.push(wingBVH);
    if (game.world.zones.has(Z)) game.world.refreshColliders();
  };
  const open0 = flag(DOOR.flag);
  place(open0 ? 1 : 0); wingSolids();

  // ------------------------------------------------------------------ the luggage cart
  // A brass bellhop's cart: a carpeted deck on four castors, two uprights and an arched hanging
  // rail, three suitcases and a hatbox. 30 kg with its load: too heavy to carry.
  const cart = add(new THREE.Group());
  {
    const brass = (g, x, y, z) => { const m = new THREE.Mesh(g, M.brass); m.position.set(x, y, z); m.castShadow = true; cart.add(m); return m; };
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.55), M.red); deck.position.y = 0.17; deck.castShadow = true; cart.add(deck);
    brass(new THREE.BoxGeometry(1.04, 0.03, 0.59), 0, 0.14, 0);
    for (const [x, z] of [[-0.44, -0.22], [0.44, -0.22], [-0.44, 0.22], [0.44, 0.22]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14).rotateX(Math.PI / 2), M.black); w.position.set(x, 0.06, z); cart.add(w); }
    for (const x of [-0.48, 0.48]) brass(new THREE.CylinderGeometry(0.016, 0.016, 1.45, 10), x, 0.9, 0);
    const arch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.48, 1.62, 0], [-0.3, 1.78, 0], [0, 1.82, 0], [0.3, 1.78, 0], [0.48, 1.62, 0]].map((p) => new THREE.Vector3(...p))), 20, 0.016, 8);
    brass(arch, 0, 0, 0);
    brass(new THREE.CylinderGeometry(0.012, 0.012, 0.96, 8).rotateZ(Math.PI / 2), 0, 1.55, 0);
    for (const [w, h, d, x, y, rot, mat] of [[0.75, 0.22, 0.48, -0.05, 0.31, 0.05, M.red], [0.66, 0.2, 0.42, 0.0, 0.52, -0.08, M.wood], [0.5, 0.32, 0.18, 0.12, 0.78, 0.2, M.red]]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); s.position.set(x, y, 0); s.rotation.y = rot; s.castShadow = true; s.receiveShadow = true; cart.add(s);
    }
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.2, 18), M.porcelain); hat.position.set(-0.25, 0.63, 0.05); hat.castShadow = true; cart.add(hat);
    // then one mesh per material: its fourteen pieces were fourteen draw calls
    const byMat = new Map();
    for (const m of [...cart.children]) {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!byMat.has(m.material)) byMat.set(m.material, []);
      byMat.get(m.material).push(g); cart.remove(m);
    }
    for (const [mat, gs] of byMat) { const mm = new THREE.Mesh(mergeGeometries(gs), mat); mm.castShadow = true; mm.receiveShadow = true; cart.add(mm); }
  }
  let cartBVH = null;
  const cartOwn = [];     // (its own solid never hides it from your aim)
  const putCart = (k) => {
    const x = CART_IN.x + (CART_OUT.x - CART_IN.x) * k, z = CART_IN.z + (CART_OUT.z - CART_IN.z) * k, r = CART_IN.rot + (CART_OUT.rot - CART_IN.rot) * k;
    cart.position.set(x, C.y, z); cart.rotation.y = r; cart.updateMatrixWorld(true);
  };
  const cartSolid = () => {
    const g = new THREE.BoxGeometry(1.04, 1.0, 0.6).translate(0, 0.5, 0).applyMatrix4(cart.matrixWorld).toNonIndexed();
    const list = zone.extraColliders || (zone.extraColliders = []);
    if (cartBVH) list.splice(list.indexOf(cartBVH), 1);
    cartBVH = new MeshBVH(g); list.push(cartBVH);
    cartOwn.length = 0; cartOwn.push(cartBVH);
    if (game.world.zones.has(Z)) game.world.refreshColliders();
  };
  putCart(flag('hotel.cartOut') || open0 ? 1 : 0); cartSolid();
  const pullCart = (instant) => {
    let k = instant ? 1 : 0;
    if (instant) { putCart(1); cartSolid(); return; }
    if (game.audio) game.audio.play('creak', { pos: [C.x, C.y + 0.5, C.z + 1], volume: 0.7 });
    play.anims.push((dt) => { k = Math.min(1, k + dt / 1.4); const e = k * k * (3 - 2 * k); putCart(e); if (k >= 1) { cartSolid(); return false; } });
  };
  play.thing({
    id: 'hotel.cart', zone: Z, pos: [CART_IN.x, C.y + 0.8, CART_IN.z], radius: 0.7, hold: 1.0, own: cartOwn,
    enabled: () => !flag('hotel.cartOut') && !flag(DOOR.flag),
    prompt: () => (flag('hotel.cartOut') || flag(DOOR.flag) ? null : { key: 'E', text: 'Hold E: pull the luggage cart out of the door' }),
    onHold: (k) => { cart.position.z = CART_IN.z + Math.sin(k * 40) * 0.01 * k; },
    use: () => { share('hotel.cartOut', true); pullCart(false); },
  });
  shared('hotel.cartOut', (on) => { if (on) pullCart(false); });

  // ------------------------------------------------------------------ the floor bolt
  const [bx, by, bz] = HOTEL_PLACES.bolt;
  const bolt = add(new THREE.Group()); bolt.position.set(bx, by, bz);
  { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 10), M.brass); rod.position.y = 0.25; bolt.add(rod);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), M.brass); knob.position.y = 0.52; bolt.add(knob);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.02), M.brass); plate.position.set(0, 0.3, -0.03); bolt.add(plate); }
  const socket = add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 12), M.iron)); socket.position.set(bx, by + 0.004, bz);
  if (open0) bolt.position.y = by + 0.12;
  const openDoor = (instant) => {
    if (instant) { place(1); wingSolids(); bolt.position.y = by + 0.12; putCart(1); cartSolid(); return; }
    if (game.audio) game.audio.play('clank', { pos: [bx, by + 0.4, bz], volume: 0.9 });
    let k = 0;
    play.anims.push((dt) => {
      k = Math.min(1, k + dt / 1.6);
      bolt.position.y = by + 0.12 * Math.min(1, k * 4);
      place(Math.max(0, (k - 0.2) / 0.8) ** 0.8);
      if (k >= 1) { wingSolids(); return false; }
    });
  };
  play.thing({
    id: 'hotel.frontDoor', zone: Z, pos: [bx, by + 0.5, bz], radius: 0.4,
    enabled: () => flag('hotel.cartOut') && !flag(DOOR.flag),
    prompt: () => (flag(DOOR.flag) ? null : { key: 'E', text: 'Draw the floor bolt' }),
    refuse: () => { if (game.ui) game.ui.toast('The bolt draws, but the door will not turn: the luggage cart is wedged in it.', 3.5); },
    use: () => { share(DOOR.flag, true); openDoor(false); if (game.ui) game.ui.toast('The wings fold back. The street is a step away.', 3); },
  });
  shared(DOOR.flag, (on) => { if (on) openDoor(false); });

  // ------------------------------------------------------------------ the register and the photograph
  const readNote = (id, line) => {
    const first = !flag(id);
    st.setFlag(id, true);
    const n = note(id);
    if (game.ui && n) game.ui.subtitle(`${n.title}.  ${n.text}`);
    else if (game.ui && line) game.ui.subtitle(line);
    if (first && game.audio) game.audio.play('paper', { volume: 0.6 });
  };
  play.thing({
    id: 'hotel.register', zone: Z, pos: HOTEL_PLACES.register, radius: 0.35,
    prompt: () => ({ key: 'E', text: flag('hotel.note.register') ? 'Read the register again' : 'Read the register' }),
    use: () => readNote('hotel.note.register'),
  });
  play.thing({
    id: 'hotel.photo', zone: Z, pos: HOTEL_PLACES.photo, radius: 1.0,
    prompt: () => ({ key: 'E', text: 'Look at the photograph' }),
    use: () => readNote('hotel.note.photo'),
  });

  // ------------------------------------------------------------------ token t7, in the elevator car
  {
    const coin = new THREE.Mesh(M.coinGeo, M.coin);
    const glint = new THREE.Sprite(M.glint.clone()); glint.scale.setScalar(0.2);
    add(coin, 3); add(glint, 2);
    play.token({ id: 'town.t7', zone: Z, set: 'town', pos: T.tokens.t7.pos, mesh: coin, glint });
  }

  // ------------------------------------------------------------------ street <-> hotel
  // Until the town's loader switches zones by their area boxes (world.zoneAt), walking through
  // the door or the bridge door switches between the street and the hotel here.
  zone.updaters.push(() => {
    const w = game.world, p = game.player && game.player.position;
    if (!p || !w.current || (w.current.name !== 'street' && w.current.name !== Z)) return;
    const at = [p.x, p.y + 0.9, p.z];
    const inHotel = T.areas.hotel.some((b) => inBox(at, b)), inStreet = T.areas.street.some((b) => inBox(at, b));
    if (w.current.name === 'street' && inHotel && !inStreet) w.setCurrent(Z);
    else if (w.current.name === Z && inStreet && !inHotel) w.setCurrent('street');
  });
}
