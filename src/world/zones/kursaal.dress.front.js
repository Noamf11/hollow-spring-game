// kursaal.dress.front.js: the front of house on the night of 23 March 1979, as it was left.
// The vestibule: the evening's posters in their cases (one fell out), the "Ce soir" board with a
// few letters on the floor, programmes in the rack, tickets on the kiosk's ledge and money in its
// open drawer. The foyer: the bar in the middle of the interval (glasses half drunk, the bottle in
// its ice bucket, the espresso machine), café tables with their chairs pushed back, a coat and a
// hat never collected from the cloakroom, the grand piano under its dust sheet, programmes and
// tickets carried by the draught toward the auditorium doors and soaked where the floor is wet.
// The clock over the middle arch stopped at 21:47, like every clock in the building.
//
// Places come from the architecture (FRONT_PLACES, the print panels of kursaal.front.furniture.js);
// floors are found below each thing (d.floor), so nothing hangs in the air if a floor moves.
import * as THREE from 'three';
import { FRONT_PLACES } from './kursaal.front.js';
import { wineGlass, tumbler, coupe, bottle, cupSaucer, ashtray, bowl, iceBucket, espresso, hangingCoat, hat, umbrella, piano, pianoBench, clockHands, mat4, rng, PIANO } from './kursaal.dress.kit.js';

export function dressFront(d) {
  vestibule(d.in('foyer'));   // (one area with the foyer: they are seen together, and share materials)
  foyer(d.in('foyer'));
  gallery(d);
}

// a print panel of the architecture (kursaal.front.furniture.js), by id
function panel(d, id) {
  const p = d.b.extras.find((o) => o.name === 'print:' + id);
  if (!p) throw new Error('dress: no print panel ' + id);
  return p;
}
// Fills a panel with a sheet: placed where the panel is, facing the same way; the blank panel
// is hidden (it stays in the zone, named, for whoever looks for it).
function fill(d, id, name, opts = {}) {
  const p = panel(d, id), n = new THREE.Vector3(0, 0, 1).applyQuaternion(p.quaternion);
  const pos = p.position.clone().addScaledVector(n, opts.out || 0);
  d.poster(name, pos.toArray(), n.toArray(), Object.assign({ size: opts.h }, opts));
  if (d.withPaper && !opts.keep) { p.visible = false; p.userData.print.filled = name; }
  return { p, n, pos };
}

// ---------------------------------------------------------------- the vestibule
function vestibule(d) {
  // the posters of the last season in their cases: this spring's concert by the doors, the
  // season's programme, older bills further in; one case is empty, its poster on the floor
  fill(d, 'poster:vestibule:1', 'poster.printemps', { h: 0.95, id: 'posterPrintemps' });
  fill(d, 'poster:vestibule:2', 'poster.season', { h: 0.97 });
  fill(d, 'poster:vestibule:3', 'poster.recital', { h: 0.86 });
  fill(d, 'poster:vestibule:4', 'poster.trio', { h: 0.86 });
  fill(d, 'poster:vestibule:5', 'bill.1958', { h: 0.97, bulge: 0.6, seed: 5 });
  const empty = panel(d, 'poster:vestibule:6');
  fill(d, 'poster:vestibule:7', 'poster.operette', { h: 0.97 });
  fill(d, 'poster:vestibule:8', 'poster.printemps', { h: 0.95 });
  fill(d, 'poster:vestibule:9', 'poster.cine', { h: 0.94, peel: 0.35, corner: 2, seed: 9 });
  fill(d, 'poster:vestibule:10', 'poster.noel', { h: 0.84, peel: 0.2, corner: 3, seed: 4 });
  fill(d, 'poster:vestibule:11', 'poster.cloture', { h: 0.84 });
  // the one that slid out of its case lies curled on the floor below it
  const ex = empty.position.x + 0.45, ez = empty.position.z - 0.15;
  d.paper('poster.jazz', ex, null, ez, { yaw: 1.2, curl: 'roll', bend: 0.05, size: 0.6, id: 'fallenPoster', from: 1 });
  if (d.withPaper) { empty.userData.print.filled = null; empty.userData.print.fell = 'poster.jazz'; }

  // programmes in the rack (one pocket empty: the last copy was taken)
  const progs = ['programme.cover', 'programme.cover', 'programme.back', 'programme.cover', null, 'programme.cover'];
  progs.forEach((name, i) => {
    const id = 'programmes:' + (i + 1);
    if (name) fill(d, id, name, { out: 0.004 });
    else if (d.withPaper) panel(d, id).visible = false;
  });

  // the "Ce soir" board: the evening, in white plastic letters; three fell off and lie below
  const board = panel(d, 'ceSoir'), bn = new THREE.Vector3(0, 0, 1).applyQuaternion(board.quaternion);
  const top = board.position.clone().addScaledVector(bn, 0.001).add(new THREE.Vector3(0, 0.43, 0));
  d.letters('CONCERT DE PRI_TEMPS\nVENDREDI 23 MARS\n20 H 30\n\nORCHESTRE DU KURSAAL\nSYMPHONIE NO 2\n\nENT_ACTE  BAR DU FOYER\nLOCATIO_ OUVERTE', { pos: top.toArray(), normal: bn.toArray(), height: 0.05, seed: 23 });
  d.note('letters', top.toArray(), { id: 'ceSoirBoard', on: 'wall', walls: false });
  const head = panel(d, 'ceSoir:header'), hn = new THREE.Vector3(0, 0, 1).applyQuaternion(head.quaternion);
  d.letters('CE SOIR', { pos: head.position.clone().addScaledVector(hn, 0.001).toArray(), normal: hn.toArray(), height: 0.065, spacing: 0.2, seed: 2, tint: [0.16, 0.16, 0.22] });
  if (d.withPaper) Object.assign(panel(d, 'ceSoir').userData.print, { filled: 'letters', backing: true });   // (the board stays, behind its letters)
  const R = rng(1979);
  [['letter.N', 0.22, 0.32], ['letter.R', -0.18, 0.45], ['letter.N', 0.5, 0.62]].forEach(([name, dx, dz], i) => {
    const x = board.position.x + dx, z = board.position.z + dz;
    d.paper(name, x, null, z, { yaw: R() * 6.28, curl: 'flat', bend: 0, back: false, from: 1, res: 1 });
  });

  // the kiosk: its sign; tickets and programmes on the ledge, a stack inside; coins in the drawer
  const sign = panel(d, 'kiosk:sign'), sn = new THREE.Vector3(0, 0, 1).applyQuaternion(sign.quaternion);
  d.letters('LOCATION', { pos: sign.position.clone().addScaledVector(sn, 0.001).toArray(), normal: sn.toArray(), height: 0.11, spacing: 0.25, seed: 7, tint: [0.5, 0.12, 0.08] });
  const K = FRONT_PLACES.kiosk, kx = K.pos[0], kz = K.pos[2];
  d.paper('ticket.parterre', kx + 0.68, 1.063, kz + 0.05, { yaw: 0.3, curl: 'flat', bend: 0.002, on: 'surface', id: 'kioskTicket', res: 2 });
  d.paper('ticket.parterre', kx + 0.7, 1.064, kz - 0.12, { yaw: -0.2, curl: 'corner', bend: 0.004, on: 'surface', res: 2 });
  d.paper('ticket.balcon', kx + 0.7, 1.051, kz + 0.45, { yaw: 1.4, curl: 'u', bend: 0.003, on: 'surface', res: 2 });
  for (let i = 0; i < 4; i++) d.paper('programme.cover', kx + 0.25, 1.051 + i * 0.0015, kz + 0.42 + i * 0.006, { yaw: 1.57 + (i - 2) * 0.03, curl: 'flat', bend: 0, back: false, on: 'surface', res: 1 });
  for (let i = 0; i < 3; i++) d.paper('ticket.loge', kx + 0.15, 1.051 + i * 0.0015, kz - 0.4 + i * 0.01, { yaw: 1.5 + i * 0.1, curl: 'flat', bend: 0, back: false, on: 'surface', res: 1 });
  // the open drawer: coins in its trays (FRONT_PLACES.kiosk.drawer)
  const [dx0, dy0, dz0] = K.drawer, coin = new THREE.CylinderGeometry(0.012, 0.012, 0.002, 10).toNonIndexed();
  const coins = [];
  for (let i = 0; i < 11; i++) coins.push(coin.clone().translate(dx0 - 0.14 + R() * 0.26, dy0 - 0.05 + 0.001 + (i % 3) * 0.002, dz0 - 0.22 + R() * 0.44));
  d.put({ brass: joinAll(coins) }, new THREE.Matrix4());
  d.note('coins', [dx0, dy0 - 0.05, dz0], { id: 'kioskCoins', on: 'surface', walls: false });

  // the portico's inscription: bronze letters on the stone over the doors
  const ins = panel(d, 'portico:inscription'), inn = new THREE.Vector3(0, 0, 1).applyQuaternion(ins.quaternion);
  d.letters('KURSAAL', { pos: ins.position.clone().addScaledVector(inn, 0.004).toArray(), normal: inn.toArray(), height: 0.24, spacing: 0.55, seed: 1, tint: [0.62, 0.48, 0.3] });
  if (d.withPaper) { ins.visible = false; ins.userData.print.filled = 'letters'; }
  d.note('letters', ins.position.toArray(), { id: 'porticoLetters', on: 'wall', walls: false });

  // programmes and tickets blown in from the street and dropped on the way in
  d.scatter(['programme.cover', 'ticket.parterre', 'ticket.balcon', 'programme.back', 'programme.inner'], { x0: -6.2, z0: -71.5, x1: 6.2, z1: -66.6 }, 12,
    { seed: 31, drift: [0, -1], from: 1, avoid: [[-6.9, -69.9, -5.1, -68.1], [5.7, -69.6, 6.7, -68.4], [1.6, -71.3, 2.8, -70.7]] });
  // a forgotten umbrella by the kiosk
  const tip = new THREE.Vector3(kx + 0.82, 0, kz + 0.55), lean = new THREE.Vector3(kx + 0.64, 0.85, kz + 0.62);
  tip.y = d.floor(tip.x, tip.z, 1);
  d.put(umbrella(), leanMatrix(tip, lean));
  d.note('umbrella', tip.toArray(), { id: 'vestibuleUmbrella', on: 'floor', walls: false });
}

// ---------------------------------------------------------------- the foyer
function foyer(d) {
  const R = rng(2147);
  // the clock over the middle arch: hands at 21:47, its hour marks
  const clock = panel(d, 'foyer:clock'), cn = new THREE.Vector3(0, 0, 1).applyQuaternion(clock.quaternion);
  d.put(clockHands(0.62), faceMatrix(clock.position.clone().addScaledVector(cn, 0.004), cn));
  d.note('clockHands', clock.position.toArray(), { id: 'foyerClock', on: 'wall', walls: false });
  Object.assign(clock.userData.print, { filled: 'clock 21:47', backing: true });   // (its face is the dial)

  // signs over the cloakroom and the bar, old posters on the walls
  fill(d, 'foyer:cloakroomSign', 'sign.vestiaire', { h: 0.3 });
  const bar = panel(d, 'foyer:barSign'), barN = new THREE.Vector3(0, 0, 1).applyQuaternion(bar.quaternion);
  d.letters('BAR - CAFE - GLACES', { pos: bar.position.clone().addScaledVector(barN, 0.006).toArray(), normal: barN.toArray(), height: 0.09, spacing: 0.3, seed: 11, tint: [0.95, 0.72, 0.36] });
  if (d.withPaper) { bar.visible = false; bar.userData.print.filled = 'letters'; }
  fill(d, 'poster:foyer:1', 'bill.1912', { h: 0.66, id: 'bill1912' });
  // the second case: photographs of great nights pinned on its cream mount
  const ph = panel(d, 'poster:foyer:2'), pn = new THREE.Vector3(0, 0, 1).applyQuaternion(ph.quaternion), pc = ph.position;
  d.poster('photo.facade1912', [pc.x, pc.y + 0.17, pc.z + 0.003], pn.toArray(), { rot: 0.02 });
  d.poster('photo.orchestra1958', [pc.x - 0.09, pc.y - 0.12, pc.z + 0.003], pn.toArray(), { rot: -0.03, id: 'photoOrchestra' });
  d.poster('photo.postcard', [pc.x + 0.15, pc.y - 0.2, pc.z + 0.003], pn.toArray(), { rot: 0.08 });
  if (d.withPaper) Object.assign(ph.userData.print, { filled: 'photos', backing: true });   // (the mount the photos are pinned to)
  d.poster('poster.theDansant', [11.69, 1.55, -83.0], [-1, 0, 0], { peel: 0.25, corner: 1, seed: 3 });
  d.poster('notice.avis', [6.25, 1.55, -85.99], [0, 0, 1], { id: 'noticeAvis' });
  d.poster('sign.fumer', [-6.25, 1.95, -85.99], [0, 0, 1]);

  bar_(d, R);
  cafe(d, R);
  cloakroom(d, R);
  pianoUnderSheet(d, R);

  // the draught from the front doors carried programmes and tickets toward the auditorium
  // doors; along the north wall the floor is wet and they lie soaked (the puddles)
  const avoid = [
    [-2.4, -86.2, 2.4, -78.5], [-5.4, -86.2, 5.4, -83.3], [-5.4, -83.6, -2.9, -77.9], [2.9, -83.6, 5.4, -77.9],   // the stair
    [-8.3, -81.8, -5.5, -79.4],                       // the piano's dais
    [-11.8, -82.3, -9.9, -76.0], [9.9, -82.3, 11.8, -76.0],   // the counters
    [-1.0, -75.1, 1.8, -72.8],                         // the fallen chandelier
    ...[[-3.6, -77.1], [3.6, -77.1], [-9, -77.1], [9, -77.1], [-9, -83], [9, -83], [-9, -73], [9, -73]].map(([x, z]) => [x - 0.65, z - 0.65, x + 0.65, z + 0.65]),
  ];
  const wet = (x, z) => (z < -82.4 ? 0.85 : 0);
  d.scatter(['programme.cover', 'programme.inner', 'ticket.parterre', 'ticket.balcon', 'ticket.loge', 'programme.back', 'cloak.103'], { x0: -11.3, z0: -85.8, x1: 11.3, z1: -72.6 }, 34,
    { seed: 47, drift: [0, -1], from: 1.2, avoid, wet });
}

// The bar: the interval had just begun. Glasses on the counter, some drunk, one knocked over;
// the bottle in its ice bucket; coffee cups; the menu card; bottles on the shelves behind and
// the espresso machine on the back bar.
function bar_(d, R) {
  const [x0, y, z0, x1, , z1] = FRONT_PLACES.bar.top;
  const cx = (x0 + x1) / 2;
  const on = (parts, x, z, rotY = 0, id = null, kind = 'glass', yy = y) => { d.put(parts, [x, yy, z, rotY]); d.note(kind, [x, yy, z], { id, on: 'surface', size: [0.08, 0.2, 0.08] }); };
  on(wineGlass(), cx - 0.12, -81.5); on(wineGlass(), cx + 0.1, -81.3); on(coupe(), cx - 0.05, -80.6); on(coupe(), cx + 0.15, -80.75);
  on(tumbler(), cx - 0.14, -79.6); on(tumbler(), cx + 0.08, -78.2);
  // one wine glass on its side, rolled against the bottle's bucket
  d.put(wineGlass(), mat4(cx + 0.05, y + 0.035, -79.95, 0, 0.9, Math.PI / 2)); d.note('glass', [cx + 0.05, y, -79.95], { on: 'surface' });
  on(iceBucket(), cx, -79.6, 0.4, 'iceBucket', 'iceBucket');
  on(bottle(0.31), cx + 0.16, -78.9, 0, 'barBottle', 'bottle');
  on(ashtray(), cx - 0.1, -78.75, 0, null, 'ashtray');
  on(cupSaucer(), cx + 0.12, -77.6, 2.2, null, 'cup'); on(cupSaucer(), cx - 0.12, -77.45, 0.6, null, 'cup');
  d.paper('menu.bar', cx - 0.05, y, -80.15, { yaw: 1.4, curl: 'flat', bend: 0.002, on: 'surface', id: 'barMenu', res: 2 });
  d.paper('programme.inner', cx + 0.02, y, -81.9 + 0.15, { yaw: 1.2, curl: 'tent', bend: 0.03, on: 'surface', res: 4 });
  d.paper('ticket.parterre', cx + 0.2, y, -78.4, { yaw: 0.4, curl: 'flat', bend: 0.002, on: 'surface', res: 1 });
  // the back bar: the espresso machine (1958), cups stacked on it, glasses upside down
  const BB = FRONT_PLACES.bar.backBar, bbx = (BB[0] + BB[3]) / 2 + 0.02, bby = BB[1];
  d.put(espresso(), [bbx, bby, -79.15, -Math.PI / 2]); d.note('espresso', [bbx, bby, -79.15], { id: 'espresso', on: 'surface', size: [0.56, 0.62, 0.42], rotY: -Math.PI / 2 });
  for (let i = 0; i < 6; i++) on(cupSaucer(false), bbx - 0.08 + (i % 2) * 0.13, -78.55 + Math.floor(i / 2) * 0.12, R() * 6, null, 'cup', bby);
  for (let i = 0; i < 8; i++) {
    const g = i % 2 ? tumbler() : wineGlass(), z = -81.9 + i * 0.16;
    d.put(g, mat4(bbx, bby + (i % 2 ? 0.095 : 0.195), z, Math.PI, 0, 0));
    d.note('glass', [bbx, bby, z], { on: 'surface' });
  }
  // bottles on the glass shelves (a few gone, one fallen over)
  const shelfX = 11.56;
  [[1.468, -82.0, 8], [1.968, -81.9, 6], [1.468, -78.7, 7], [1.968, -78.6, 5], [2.468, -78.5, 3]].forEach(([sy, sz, n], k) => {
    for (let i = 0; i < n; i++) {
      if (R() < 0.18) continue;
      const z = sz + i * 0.3 + (R() - 0.5) * 0.05, h = [0.26, 0.3, 0.33, 0.29][(i + k) % 4];
      if (k === 1 && i === 2) { d.put(bottle(h), mat4(shelfX, sy + 0.037, z, 0, 0.1, Math.PI / 2)); d.note('bottle', [shelfX, sy, z], { on: 'surface' }); continue; }
      on(bottle(h), shelfX + (R() - 0.5) * 0.06, z, 0, null, 'bottle', sy);
    }
  });
  // stools along the counter, one knocked over
  const sx = x0 - 0.42;
  d.model('metal_stool_01', sx - 0.05, null, -80.6, { rotY: 0.3, from: 1, solid: true, loose: true });
  fallen(d, 'metal_stool_01', sx - 0.55, -78.5, 0.7, 'side', { from: 1, loose: true });
}

// Café tables between the bar and the stair: two or three chairs each, pushed back or turned as
// people got up; a cup, glasses, a programme on each table.
function cafe(d, R) {
  const tables = [[6.4, -82.4], [7.1, -79.7], [6.5, -75.9]];
  tables.forEach(([x, z], i) => {
    const y = d.floor(x, z, 1);
    d.model('round_wooden_table_02', x, y, z, { rotY: i, solid: true, loose: true, id: 'cafeTable' + (i + 1) });
    const ty = y + (d.index ? d.index.round_wooden_table_02.max[1] : 0.75);   // on its top
    const at = (dx, dz) => [x + dx, ty, z + dz];
    const things = [[wineGlass(), 0.14, -0.08, 'glass'], [cupSaucer(), -0.16, 0.06, 'cup'], [ashtray(), 0.02, 0.18, 'ashtray'], [tumbler(), -0.05, -0.2, 'glass']];
    things.slice(0, 2 + (i % 2) * 2).forEach(([g, dx, dz, kind]) => { d.put(g, [...at(dx, dz), R() * 6]); d.note(kind, at(dx, dz), { on: 'prop' }); });
    d.paper(i === 1 ? 'programme.inner' : 'programme.cover', x - 0.08, ty, z + 0.02, { yaw: R() * 6, curl: i === 1 ? 'tent' : 'u', bend: 0.02, on: 'prop', res: 3 });
    // chairs round it, turned out as their sitters stood up
    const n = i === 2 ? 2 : 3;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 0.9 + 0.4, r = 0.62 + R() * 0.25;
      const cx = x + Math.sin(a) * r, cz = z + Math.cos(a) * r;
      const face = Math.atan2(x - cx, z - cz) + (R() - 0.5) * 0.9;
      if (i === 0 && k === 2) { fallen(d, 'painted_wooden_chair_01', cx + Math.sin(a) * 0.25, cz + Math.cos(a) * 0.25, face, 'back', { from: 1, loose: true }); continue; }
      d.model('painted_wooden_chair_01', cx, null, cz, { rotY: face, from: 1, loose: true });
    }
  });
}

// The cloakroom: one coat still on its hook, a hat on the counter with its ticket, the bowl of
// numbered tickets, a suitcase behind the counter, gloves.
function cloakroom(d, R) {
  const [cx0, y, cz0, cx1, , cz1] = FRONT_PLACES.cloakroom.top, cx = (cx0 + cx1) / 2;
  void cz0; void cz1;
  // the coat on hook 1.85 m: hung from its loop, its back to the wall (the wall faces +x)
  const hx = FRONT_PLACES.cloakroom.hooks[0] + 0.062;
  d.put(hangingCoat(1.05, 7), [hx, 1.84, -81.13, Math.PI / 2]);
  d.note('coat', [hx, 1.84, -81.13], { id: 'cloakCoat', on: 'hook', size: [0.5, 1.05, 0.25], walls: false });
  // its owner's hat on the counter, and the ticket that would have fetched both (number 47)
  d.put(hat(), [cx + 0.05, y, -80.35, 0.5]); d.note('hat', [cx + 0.05, y, -80.35], { id: 'cloakHat', on: 'surface', size: [0.34, 0.13, 0.38] });
  d.paper('cloak.47', cx - 0.13, y, -80.05, { yaw: 0.4, curl: 'flat', bend: 0.002, on: 'surface', id: 'cloakTicket47', res: 1 });
  // the bowl of numbered tickets, a few spilled on the counter
  d.put(bowl(), [cx - 0.02, y, -78.6, 0]); d.note('bowl', [cx - 0.02, y, -78.6], { id: 'ticketBowl', on: 'surface', size: [0.22, 0.08, 0.22] });
  const nums = ['cloak.12', 'cloak.103', 'cloak.117', 'cloak.208', 'cloak.233', 'cloak.12'];
  nums.forEach((n, i) => d.paper(n, cx - 0.02 + (R() - 0.5) * 0.1, y + 0.016 + i * 0.003, -78.6 + (R() - 0.5) * 0.1, { yaw: R() * 6, curl: 'u', bend: 0.006, on: 'prop', res: 1 }));
  ['cloak.208', 'cloak.117'].forEach((n, i) => d.paper(n, cx + 0.1 + i * 0.06, y, -78.25 - i * 0.07, { yaw: R() * 6, curl: 'flat', bend: 0.002, on: 'surface', res: 1 }));
  // behind the counter: the suitcase someone checked in and never came back for
  d.model('vintage_suitcase', -11.25, null, -79.9, { rotY: Math.PI / 2 + 0.08, part: 0, from: 1, solid: true, loose: true, id: 'suitcase' });
  // an umbrella hooked over the counter's front edge
  const tip = new THREE.Vector3(cx1 + 0.3, 0, -77.6); tip.y = d.floor(tip.x, tip.z, 1);
  d.put(umbrella(), leanMatrix(tip, new THREE.Vector3(cx1 + 0.04, 0.96, -77.66)));
  d.note('umbrella', tip.toArray(), { id: 'cloakUmbrella', on: 'floor', walls: false });
}

// The grand piano on its dais, under the dust sheet put over it for the summer it never had; the
// bench pushed in, music on it and on the dais.
function pianoUnderSheet(d, R) {
  const P = FRONT_PLACES.piano, [px, py, pz] = P.pos, rot = P.rotY;
  const M = new THREE.Matrix4().makeRotationY(rot).setPosition(px, py, pz);
  const g = piano();
  d.put({ clothLinen: g.clothLinen, black: g.black, brass: g.brass }, M);
  // solid: the case (as a box round the outline), the bench
  solidBox(d, M, -PIANO.W / 2, 0, -1.05, PIANO.W / 2, PIANO.top, 0.58);
  d.note('piano', [px, py, pz], { id: 'piano', on: 'floor', size: [PIANO.W, PIANO.top, PIANO.L], rotY: rot });
  const bl = new THREE.Vector3(0.05, 0, 0.85).applyMatrix4(M);
  d.put(pianoBench(), [bl.x, py, bl.z, rot]);
  solidBox(d, new THREE.Matrix4().makeRotationY(rot).setPosition(bl.x, py, bl.z), -0.38, 0, -0.18, 0.38, 0.5, 0.18);
  d.note('bench', [bl.x, py, bl.z], { id: 'pianoBench', on: 'floor', size: [0.76, 0.5, 0.36], rotY: rot });
  d.paper('music.page', bl.x + 0.05, py + 0.5, bl.z, { yaw: rot + 0.2, curl: 'u', bend: 0.006, on: 'prop', res: 3 });
  d.paper('music.folder', bl.x - 0.12, py + 0.5015, bl.z + 0.02, { yaw: rot - 0.1, curl: 'flat', bend: 0.002, on: 'prop', res: 2 });
  for (const [lx, lz] of [[-0.7, 0.95], [0.85, 0.75]]) {
    const p = new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
    d.paper('music.page', p.x, null, p.z, { yaw: R() * 6, curl: 'wave', bend: 0.01, from: 1, res: 4 });
  }
}

// ---------------------------------------------------------------- the galleries
function gallery(d) {
  d.in('foyer');
  // the east gallery: a console under the mirror with a vase of flowers long dead, a sofa
  d.model('classicconsole_01', 11.38, null, -81.1, { rotY: -Math.PI / 2, from: 7, solid: true, id: 'galleryConsole' });
  const ct = d.floor(11.38, -81.1, 7) + 0.95;
  d.model('ceramic_vase_01', 11.42, ct, -81.45, { on: 'prop', loose: true });
  d.paper('programme.cover', 11.35, ct, -80.7, { yaw: 1.2, curl: 'u', bend: 0.01, on: 'prop', res: 3 });
  d.model('sofa_01', 11.32, null, -77.6, { rotY: -Math.PI / 2, from: 7, solid: true });
  // the small bar on the gallery: two glasses and the bottle they came from
  const [gx0, gy, gz0, gx1] = FRONT_PLACES.galleryBar.top, gx = (gx0 + gx1) / 2;
  void gz0;
  for (const [p, dz, kind] of [[coupe(), -74.9, 'glass'], [coupe(), -74.6, 'glass'], [bottle(0.3), -74.2, 'bottle']]) { d.put(p, [gx, gy, dz, 0]); d.note(kind, [gx, gy, dz], { on: 'surface' }); }
  // programmes dropped along the galleries (out of the walking line by the west wall)
  d.scatter(['programme.cover', 'ticket.balcon', 'programme.back'], { x0: -11.6, z0: -84.5, x1: -11.0, z1: -79.5 }, 3, { seed: 5, from: 7 });
  d.scatter(['programme.cover', 'ticket.balcon', 'programme.inner'], { x0: 9.9, z0: -84.5, x1: 10.8, z1: -76.5 }, 4, { seed: 6, from: 7 });
}

// ---------------------------------------------------------------- helpers
// A model knocked over: on its back ('back': its back on the floor) or its side ('side'), its feet
// toward `yaw`; lifted so its lowest corner touches the floor.
export function fallen(d, name, x, z, yaw, how, { from = 40, loose = false, id = null, y = null } = {}) {
  const rot = how === 'back' ? [-Math.PI / 2, yaw, 0] : how === 'up' ? [Math.PI, yaw, 0] : [0, yaw, Math.PI / 2];
  const info = d.index ? d.index[name] : null;
  let lift = 0.2;
  if (info) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ'));
    const o = [(info.min[0] + info.max[0]) / 2, info.min[1], (info.min[2] + info.max[2]) / 2];
    let lo = Infinity;
    for (const cx of [info.min[0], info.max[0]]) for (const cy of [info.min[1], info.max[1]]) for (const cz of [info.min[2], info.max[2]]) lo = Math.min(lo, new THREE.Vector3(cx - o[0], cy - o[1], cz - o[2]).applyMatrix4(m).y);
    lift = -lo;
  }
  const fy = y ?? d.floor(x, z, from);
  return d.model(name, x, fy + lift, z, { rot, loose, id, on: 'floor', restY: fy });
}
// a matrix standing a thing on its tip at `tip` and leaning its top (local +y) toward `top`
export function leanMatrix(tip, top) {
  const up = new THREE.Vector3().subVectors(top, tip).normalize();
  const side = new THREE.Vector3().crossVectors(up, new THREE.Vector3(0, 1, 0));
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const fwd = new THREE.Vector3().crossVectors(side, up).normalize();
  return new THREE.Matrix4().makeBasis(side, up, fwd).setPosition(tip.x, tip.y, tip.z);
}
// a matrix putting a face drawn in its xy plane (facing +z) at pos, facing n, upright
export function faceMatrix(pos, n) {
  const N = n.clone().normalize(), up = new THREE.Vector3(0, 1, 0);
  const X = new THREE.Vector3().crossVectors(up, N).normalize(), Y = new THREE.Vector3().crossVectors(N, X);
  return new THREE.Matrix4().makeBasis(X, Y, N).setPosition(pos.x, pos.y, pos.z);
}
// an invisible solid box in a frame M (the player bumps into the piano, not into its sheet's folds)
export function solidBox(d, M, x0, y0, z0, x1, y1, z1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed().applyMatrix4(M);
  d.b.col.push(new Float32Array(g.attributes.position.array));
}
function joinAll(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  return out;
}
