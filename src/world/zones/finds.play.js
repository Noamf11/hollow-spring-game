// The finds you can take, and the salvage baskets that send them up (docs/dive.md, "Finds";
// the list is src/game/finds.js, the missions are in src/game/quests/).
//
//   a find     lies where finds.js says, as a small thing of gold, brass, silver or bronze with
//              a glint on it (you see it across a dark hall). E takes it: the flag with its id
//              is set, it goes into your net bag and is gone from where it lay.
//   a basket   a wire basket under a yellow lift bag, beside the air station of each place.
//              E sends up every find in your bag: each gets its '<id>.sent' flag and the
//              company's tally grows.
//
// The Prompter's Book (the last find) is not made here: deep.story.js stands it on its stand,
// because taking it wakes the city. It is sent up from the Deep's basket like the others.
//
// The Deep's districts are built and dropped as you swim, so the things are (re)made whenever
// their zone is there: update() looks every frame, which costs a map lookup per find.
//
// CONTRACT (main.js): new Salvage(game) once game.play and the zones exist; salvage.update(dt)
// every frame. Tests: salvage.bag() (ids taken, not sent), salvage.take(id), salvage.send(place).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchStandard } from '../../engine/materials.js';
import { FINDS, FIND, BASKETS, LAST, sentFlag, money } from '../../game/finds.js';
import { materials } from './greatHall.play.js';

const std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
const group = (...parts) => { const g = new THREE.Group(); for (const p of parts) g.add(p); return g; };
// One mesh per material: a basket is eighty bars, and each would be its own draw call.
function fuse(g) {
  g.updateMatrixWorld(true);
  const by = new Map(), inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  g.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const n of Object.keys(geo.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') geo.deleteAttribute(n);
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of by) { const m = new THREE.Mesh(mergeGeometries(geos, false), mat); m.castShadow = true; out.add(m); }
  return out;
}

// ---------------------------------------------------------------- what each find looks like
// Every shape stands on y 0 at its own middle; sizes in metres (a find is small: you spot it by
// its glint and its metal, then see what it is from two steps away).
function shapes(M) {
  const cup = () => group(
    mesh(lathe([[0.0, 0], [0.09, 0], [0.085, 0.02], [0.03, 0.035], [0.022, 0.12], [0.05, 0.15], [0.105, 0.22], [0.12, 0.33], [0.115, 0.34], [0.1, 0.24], [0.0, 0.17]]), M.gold),
    ...[-1, 1].map((s) => mesh(new THREE.TorusGeometry(0.05, 0.009, 6, 14, Math.PI * 1.2).rotateZ(-Math.PI * 0.6 * s + (s < 0 ? Math.PI : 0)), M.gold, s * 0.135, 0.27, 0)));
  const medal = () => group(
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 24), M.gold, 0, 0.006, 0),
    mesh(new THREE.BoxGeometry(0.05, 0.004, 0.12), M.ribbon, 0, 0.004, -0.09));
  const nymph = () => group(      // a small bronze figure on a round foot, an arm raised with a shell
    mesh(lathe([[0, 0], [0.13, 0], [0.13, 0.04], [0.06, 0.06], [0.05, 0.3], [0.075, 0.42], [0.085, 0.5], [0.06, 0.62], [0.035, 0.7], [0.03, 0.74], [0.055, 0.78], [0.06, 0.84], [0.04, 0.9], [0, 0.92]], 14), M.bronze),
    mesh(new THREE.CapsuleGeometry(0.02, 0.26, 3, 8).rotateZ(-0.5), M.bronze, 0.1, 0.78, 0),
    mesh(new THREE.SphereGeometry(0.06, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI), M.bronze, 0.17, 0.95, 0));
  const baton = () => group(
    mesh(new THREE.CylinderGeometry(0.004, 0.008, 0.42, 8).rotateZ(Math.PI / 2), M.silver, 0, 0.012, 0),
    mesh(new THREE.SphereGeometry(0.016, 10, 8).scale(1.6, 1, 1), M.cork, -0.22, 0.016, 0));
  const violin = () => group(     // the case, lid a hand open, the scroll showing
    mesh(new THREE.CapsuleGeometry(0.12, 0.52, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.42, 1), M.caseBlack, 0, 0.055, 0),
    mesh(new THREE.BoxGeometry(0.5, 0.012, 0.012), M.silver, 0, 0.108, 0.115),
    ...[-0.18, 0.18].map((x) => mesh(new THREE.BoxGeometry(0.03, 0.02, 0.014), M.gold, x, 0.07, 0.124)));
  const lyre = () => group(
    mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 20), M.caseBlack, 0, 0.025, 0),
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), M.gold, 0, 0.1, 0),
    mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 20, Math.PI * 1.25).rotateZ(Math.PI * 0.875 + Math.PI / 2 + Math.PI * 0.5), M.gold, 0, 0.27, 0),
    mesh(new THREE.BoxGeometry(0.2, 0.014, 0.014), M.gold, 0, 0.36, 0),
    ...[-0.045, -0.015, 0.015, 0.045].map((x) => mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.2, 4), M.silver, x, 0.26, 0)));
  const mask = () => group(
    mesh(new THREE.SphereGeometry(0.12, 18, 12, 0, Math.PI).scale(0.85, 1.15, 0.55).rotateX(-Math.PI / 2), M.gold, 0, 0.0, 0),
    ...[-0.04, 0.04].map((x) => mesh(new THREE.SphereGeometry(0.022, 8, 6).scale(1.3, 0.3, 0.8), M.voidBlack, x, 0.058, -0.03)),
    mesh(new THREE.TorusGeometry(0.035, 0.008, 5, 12, Math.PI).rotateX(-Math.PI / 2), M.voidBlack, 0, 0.05, 0.075));
  const tiara = () => group(
    mesh(new THREE.TorusGeometry(0.085, 0.006, 6, 24, Math.PI * 1.3).rotateX(Math.PI / 2).rotateY(Math.PI * 0.85), M.silver, 0, 0.01, 0),
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((a) => mesh(new THREE.ConeGeometry(0.012, 0.05 + 0.03 * Math.cos(a * 1.6), 5), M.silver, Math.sin(a) * 0.085, 0.04 + 0.015 * Math.cos(a * 1.6), -Math.cos(a) * 0.085)),
    mesh(new THREE.OctahedronGeometry(0.014), M.gem, 0, 0.1, -0.085));
  const sax = () => group(
    mesh(new THREE.CylinderGeometry(0.014, 0.03, 0.46, 12).rotateZ(Math.PI / 2), M.brass, 0, 0.05, 0),
    mesh(new THREE.TorusGeometry(0.06, 0.03, 8, 14, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), M.brass, 0.23, 0.05, 0.06),
    mesh(lathe([[0.03, 0], [0.035, 0.08], [0.07, 0.17], [0.075, 0.18]], 14).rotateZ(Math.PI / 2), M.brass, 0.23, 0.05, 0.12),
    mesh(new THREE.CylinderGeometry(0.006, 0.012, 0.12, 8).rotateZ(1.1), M.brass, -0.27, 0.085, 0));
  const wand = () => group(
    mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.34, 8).rotateZ(Math.PI / 2), M.caseBlack, 0, 0.01, 0),
    ...[-0.19, 0.19].map((x) => mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.045, 8).rotateZ(Math.PI / 2), M.silver, x, 0.01, 0)));
  const record = () => group(
    mesh(new THREE.BoxGeometry(0.42, 0.02, 0.42), M.caseBlack, 0, 0.01, 0),
    mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.006, 32), M.gold, 0, 0.024, 0),
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.008, 20), M.ribbon, 0, 0.025, 0));
  const bell = () => group(
    mesh(lathe([[0.1, 0], [0.095, 0.02], [0.07, 0.07], [0.06, 0.13], [0.04, 0.165], [0, 0.175]], 18), M.brass),
    mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.13, 10), M.wood, 0, 0.235, 0));
  const puppet = () => group(     // fallen on its back, strings loose, the porcelain face up
    mesh(new THREE.CapsuleGeometry(0.035, 0.12, 3, 8).rotateZ(Math.PI / 2), M.cloth, 0, 0.04, 0),
    mesh(new THREE.SphereGeometry(0.045, 12, 10), M.porcelain, -0.14, 0.05, 0),
    ...[[0.14, 0.05, 0.3], [0.14, -0.05, -0.3], [-0.03, 0.08, 1.2], [-0.03, -0.08, -1.2]].map(([x, z, a]) => mesh(new THREE.CapsuleGeometry(0.012, 0.11, 2, 6).rotateZ(Math.PI / 2).rotateY(a), M.cloth, x, 0.02, z)),
    mesh(new THREE.BoxGeometry(0.16, 0.012, 0.03), M.wood, 0.02, 0.012, 0.16), mesh(new THREE.BoxGeometry(0.03, 0.012, 0.16), M.wood, 0.02, 0.014, 0.16));
  return {
    'find.greatHall.swimCup': cup, 'find.greatHall.spaMedal': medal, 'find.greatHall.bronzeNymph': nymph,
    'find.kursaal.baton': baton, 'find.kursaal.violin': violin, 'find.kursaal.goldLyre': lyre, 'find.kursaal.tragedyMask': mask,
    'find.deep.operaTiara': tiara, 'find.deep.saxophone': sax, 'find.deep.magicWand': wand, 'find.deep.goldRecord': record,
    'find.deep.ringBell': bell, 'find.deep.puppet': puppet,
  };
}

// The basket: a wire cage 0.6 m square on four feet, a yellow lift bag folded on its rim, the
// line to the surface going up from its ring (a real diver's lift bag fills from your regulator).
function basketMesh(M) {
  const g = new THREE.Group(), w = 0.3, h = 0.42, r = 0.008;
  const bar = (x0, y0, z0, x1, y1, z1) => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), M.wire);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(m);
  };
  for (const y of [0.06, 0.06 + h / 2, 0.06 + h]) { bar(-w, y, -w, w, y, -w); bar(w, y, -w, w, y, w); bar(w, y, w, -w, y, w); bar(-w, y, w, -w, y, -w); }
  for (const [x, z] of [[-w, -w], [w, -w], [w, w], [-w, w]]) bar(x, 0, z, x, 0.06 + h, z);
  for (let k = -2; k <= 2; k++) { bar(k * 0.1, 0.06, -w, k * 0.1, 0.06, w); bar(-w, 0.06, k * 0.1, w, 0.06, k * 0.1); bar(k * 0.1, 0.06, -w, k * 0.1, 0.06 + h, -w); bar(k * 0.1, 0.06, w, k * 0.1, 0.06 + h, w); bar(-w, 0.06, k * 0.1, -w, 0.06 + h, k * 0.1); bar(w, 0.06, k * 0.1, w, 0.06 + h, k * 0.1); }
  const bag = mesh(new THREE.SphereGeometry(0.2, 14, 10).scale(1, 1.25, 1), M.liftBag, 0, 0.06 + h + 0.62, 0); g.add(bag);
  for (const [x, z] of [[-w, -w], [w, -w], [w, w], [-w, w]]) bar(x, 0.06 + h, z, 0, 0.06 + h + 0.42, 0);
  bar(0, 0.06 + h + 0.85, 0, 0, 0.06 + h + 4.5, 0);          // the line up
  const tag = mesh(new THREE.BoxGeometry(0.16, 0.1, 0.004), M.tag, 0, 0.06 + h - 0.08, w + 0.012); g.add(tag);
  return fuse(g);
}

export class Salvage {
  constructor(game) {
    this.game = game;
    const P = materials(game);
    this.M = {
      gold: std({ color: 0xe6b24a, metalness: 1, roughness: 0.22, emissive: 0x3a2608, emissiveIntensity: 0.7 }),
      brass: std({ color: 0xc89a3c, metalness: 1, roughness: 0.3, emissive: 0x2a1c06, emissiveIntensity: 0.6 }),
      silver: std({ color: 0xd8dde2, metalness: 1, roughness: 0.2, emissive: 0x1c2024, emissiveIntensity: 0.6 }),
      bronze: std({ color: 0x7a5a34, metalness: 1, roughness: 0.42, emissive: 0x14100a, emissiveIntensity: 0.6 }),
      gem: std({ color: 0x9fd8ff, metalness: 0.2, roughness: 0.05, emissive: 0x2a4a66, emissiveIntensity: 1.2 }),
      caseBlack: std({ color: 0x15130f, roughness: 0.55 }), voidBlack: std({ color: 0x050505, roughness: 0.9 }),
      ribbon: std({ color: 0x7c1d22, roughness: 0.8 }), cork: std({ color: 0xb89a6a, roughness: 0.9 }),
      cloth: std({ color: 0x5b2f3c, roughness: 0.95 }), porcelain: P.porcelain, wood: std({ color: 0x4a3524, roughness: 0.8 }),
      wire: std({ color: 0x565c60, metalness: 0.9, roughness: 0.5 }),
      liftBag: std({ color: 0xe0b020, roughness: 0.6, emissive: 0x3a2c04, emissiveIntensity: 0.5 }),
      tag: std({ color: 0xd9d2bc, roughness: 0.9 }),
    };
    this.glint = P.glint;
    this.shapes = shapes(this.M);
    this.finds = FINDS.filter((f) => f.id !== LAST).map((f) => ({ f, zone: null, obj: null, thing: null }));
    this.baskets = Object.entries(BASKETS).map(([place, b]) => ({ place, b, zone: null, obj: null, thing: null }));
    this.time = 0;
  }

  get state() { return this.game.play && this.game.play.state; }
  flag(n) { const s = this.state; return !!(s && s.flag(n)); }
  set(n) { const g = this.game; if (this.flag(n)) return; if (g.net) g.net.share(n, true); else this.state.setFlag(n, true); }

  // Taken, not sent yet. place: only the finds that go up from that basket (default: all).
  bag(place) { return FINDS.filter((f) => (!place || f.basket === place) && this.flag(f.id) && !this.flag(sentFlag(f.id))).map((f) => f.id); }

  take(id) {
    const f = FIND[id], g = this.game;
    if (!f || this.flag(id)) return false;
    this.set(id);
    if (g.audio) g.audio.play('pickup', { pos: f.lies.pos, volume: 0.8 });
    if (g.ui) g.ui.toast(`${f.name}: ${f.value} francs. Into the net bag; send it up from the salvage basket.`, 5);
    return true;
  }

  send(place) {
    const g = this.game, ids = this.bag(place);
    if (!ids.length) { if (g.ui) g.ui.toast('Nothing in your net bag to send up yet.', 3); return 0; }
    let sum = 0;
    for (const id of ids) { this.set(sentFlag(id)); sum += FIND[id].value; }
    const b = BASKETS[place];
    if (g.audio && b) g.audio.play('token', { pos: b.at.pos, volume: 1 });
    const m = money({ flag: (n) => this.flag(n) });
    if (g.ui) g.ui.toast(`Sent up: ${ids.length === 1 ? FIND[ids[0]].name : ids.length + ' finds'}, ${sum} francs. The company’s tally: ${m.earned} francs.`, 6);
    const e = this.baskets.find((x) => x.place === place); if (e) e.lift = 1;
    return ids.length;
  }

  update(dt = 1 / 60) {
    const g = this.game;
    if (!g.play || !g.world) return;
    this.time += dt;
    for (const e of this.finds) {
      const zone = g.world.zones.get(e.f.zone);
      if (zone !== e.zone) { e.zone = zone || null; e.obj = zone ? this._lay(e.f, zone) : null; }
      if (e.obj) {
        e.obj.visible = !this.flag(e.f.id);
        if (e.obj.visible) e.obj.userData.glint.material.opacity = 0.55 + 0.45 * Math.sin(this.time * 2.3 + e.obj.position.x);
      }
      if (zone && !e.thing) {
        const f = e.f, [x, y, z] = f.lies.pos;
        e.thing = g.play.thing({
          id: f.id, zone: f.zone, pos: [x, y + 0.2, z], radius: 0.75,
          prompt: () => (this.flag(f.id) ? null : { key: 'E', text: `Take ${f.name.replace(/^(The|A) /, (m) => m.toLowerCase())}` }),
          enabled: () => !this.flag(f.id),
          use: () => this.take(f.id),
        });
      }
    }
    for (const e of this.baskets) {
      const zone = g.world.zones.get(e.b.at.zone);
      if (zone !== e.zone) { e.zone = zone || null; e.obj = zone ? this._stand(e, zone) : null; }
      if (e.obj && e.lift > 0) {          // the bag jerks up the line and settles back
        e.lift = Math.max(0, e.lift - dt * 0.7);
        e.obj.position.y = e.b.at.pos[1] + Math.sin((1 - e.lift) * Math.PI) * 0.35;
      }
      if (zone && !e.thing) {
        const [x, y, z] = e.b.at.pos, place = e.place;
        e.thing = g.play.thing({
          id: e.b.id, zone: e.b.at.zone, pos: [x, y + 0.5, z], radius: 1.0,
          prompt: () => {
            const n = this.bag(place).length;
            return { key: 'E', text: n ? `Send up ${n === 1 ? 'the find' : n + ' finds'} in the salvage basket` : 'The salvage basket (nothing to send up yet)' };
          },
          use: () => this.send(place),
        });
      }
    }
  }

  _lay(f, zone) {
    const make = this.shapes[f.id]; if (!make) return null;
    const o = fuse(make()), [x, y, z] = f.lies.pos;
    o.position.set(x, y, z);
    if (f.lies.face) {          // on a wall: its top towards the room, its length hanging down
      const n = new THREE.Vector3().fromArray(f.lies.face), down = new THREE.Vector3(0, -1, 0);
      o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(n, down), n, down));
    } else o.rotation.y = (x * 1.7 + z * 0.9) % 6.28;
    o.traverse((c) => c.layers.set(3));
    const glint = new THREE.Sprite(this.glint.clone()); glint.scale.setScalar(0.32);
    const box = new THREE.Box3().setFromObject(o);
    glint.position.set(0, (f.lies.face ? 0.08 : box.max.y - y) + 0.05, 0); glint.layers.set(2);
    o.add(glint); o.userData.glint = glint;
    o.visible = !this.flag(f.id);
    zone.group.add(o);
    return o;
  }

  _stand(e, zone) {
    const o = basketMesh(this.M), [x, y, z] = e.b.at.pos;
    o.position.set(x, y, z); o.traverse((c) => c.layers.set(3));
    zone.group.add(o);
    return o;
  }
}
