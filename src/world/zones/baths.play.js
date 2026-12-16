// What you can do on the roofs of the baths (zone `baths`): two of the town's eight brass tokens,
// and the steam that still rises through the broken dome's wire mesh.
//   town.t4 on the rim of the broken dome (its kerb, y 6.0): reach it from the roof or step up
//   town.t5 on the water tank's lid (y 7.4): one long climb from the roof (+2.0)
// Tokens are counted as one set, "town", across the P2 zones (docs/town.md); each one's mesh
// belongs to the zone it lies in.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { materials } from './greatHall.play.js';

const Z = 'baths';
const D = T.roofs.steamWing.domes;

export function playBaths(play, zone, game) {
  const M = materials(game);
  const add = (o, layer = 0) => { if (layer) o.traverse((c) => c.layers.set(layer)); zone.group.add(o); return o; };
  zone.title ??= 'the roofs of the baths';

  for (const n of ['t4', 't5']) {
    const def = T.tokens[n];
    const coin = new THREE.Mesh(M.coinGeo, M.coin);
    const glint = new THREE.Sprite(M.glint.clone()); glint.scale.setScalar(0.2);
    add(coin, 3); add(glint, 2);
    play.token({ id: 'town.' + n, zone: def.zone, set: 'town', pos: def.pos, mesh: coin, glint });
  }

  // Steam out of the broken dome: a few soft cards, crossed, drifting up and turning slowly. One
  // mesh (one draw call); the picture scrolls so the puffs seem to rise.
  const mat = game.mats.bathSteam;
  if (mat) {
    const geos = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.PlaneGeometry(2.6 - i * 0.3, 3.2 + i * 0.4);
      g.translate((i - 1.5) * 0.35, 1.6 + i * 0.5, (i % 2) * 0.3 - 0.15).rotateY((i * Math.PI) / 4);
      geos.push(g);
    }
    const steam = new THREE.Mesh(mergeQuads(geos), mat);
    steam.name = 'baths:steam'; steam.renderOrder = 7; steam.castShadow = false; steam.receiveShadow = false;
    steam.position.set(D.x, T.roofs.steamWing.y - 0.4, D.z[1]);
    add(steam);
    if (mat.map) { mat.map.wrapT = THREE.RepeatWrapping; }
    zone.updaters.push((dt, time) => {
      steam.rotation.y = time * 0.05;
      const s = 1 + 0.06 * Math.sin(time * 0.7);
      steam.scale.set(s, 1 + 0.08 * Math.sin(time * 0.43 + 1), s);
      if (mat.map) mat.map.offset.y = -time * 0.04;
      mat.opacity = 0.26 + 0.08 * Math.sin(time * 0.31);
    });
  }
}

// Joins plane geometries into one (positions, normals, uvs; all are indexed planes).
function mergeQuads(geos) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const g of geos) {
    const base = pos.length / 3;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    for (const i of g.index.array) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}
