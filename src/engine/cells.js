// cells.js: draw only the parts of a big zone that can be seen from where the camera stands.
//
// A zone like the Kursaal is many rooms in one: from the portico you cannot see the stage, and
// from the stage you cannot see the cloakroom. The builder already keeps each part of the zone in
// meshes of their own (ZoneBuilder.region). Here the zone says which rooms ("cells") there are,
// which parts each room shows, and where the doorways between rooms are ("portals"). Each frame:
//   1. find the cell the camera is in (no cell: draw everything, as before);
//   2. look through each doorway of that cell that is on screen, and through the doorways of the
//      rooms behind it, each time only through the part of the screen the doorway still covers;
//   3. a part of the zone is drawn if a room that shows it was reached, and (for a room seen
//      through a doorway) if it lies in the part of the screen that doorway leaves open.
// The camera's own room is drawn as usual (three.js still skips what is off screen).
//
// This only thins out the picture the player sees. Parts not drawn still cast the sun's shadow
// (a wall out of sight still keeps the sun off the floor you can see), unless the room the camera
// is in says the part cannot shadow anything in sight (cell.shadows). Reflection photos, light
// probes and the traced view see the whole zone: they are drawn outside the player's view.
//
// Zone data (see ZoneBuilder.cell / portal):
//   zone.cells   = [{ id, box: [x0, y0, z0, x1, y1, z1], regions: [...], shadows: [...] | null }]
//                  the first cell whose box holds the camera is its room; regions: the parts it
//                  shows; shadows: the parts whose shadows can fall where it is (null: all)
//   zone.portals = [{ a, b, quad: [[x, y, z] x 4] }]   a doorway (any flat 4-cornered opening)
// Parts not named by any cell are always drawn. Small things added to the zone without a part
// (the puzzle's fuse box, the tokens, a chandelier: up to LOOSE_SIZE across) belong to the room
// they stand in, looked up every frame, so a thing that is carried or thrown goes with it.
import * as THREE from 'three';

// Hidden from the camera but still casting shadows: moved to this layer for the main pass, which
// the camera does not draw and the sun's shadow camera does.
export const SHADOW_ONLY_LAYER = 5;
const MAX_DEPTH = 6;          // doorways seen through doorways seen through...
const SHADOW_REACH = 110;    // m: how far a shadow is followed from the thing that casts it (past the shadow map's edge)
const SMALL_CASTER = 1.2, SMALL_FAR = 60;   // a caster under this radius (m) casts no shadow beyond this many radii from the eye
// At low and medium (plain shadows) sooner: a 30 cm thing casts from up to 7.5 m away. Each loose
// caster is a draw call of its own in the sun's map, and a frame on the square had a dozen of them.
const SMALL_FAR_PLAIN = 25;
const LOOSE_SIZE = 8;         // m: bigger things without a part (water, the fire curtain) are always drawn
const _v = new THREE.Vector4(), _m = new THREE.Matrix4(), _s = new THREE.Matrix4(), _sph = new THREE.Sphere(), _f = new THREE.Frustum();
const _box = new THREE.Box3(), _c = new THREE.Vector3(), _size = new THREE.Vector3();
// Tiny repeated pieces (coffer bosses, rosettes, rivets: instanced, casting no shadow) are skipped
// at low and medium where each would be smaller than this share of the screen's half-height
// (about 2.5 pixels on a laptop): from the square, the Kursaal foyer's 446 gilt bosses seen through
// its windows were 27 000 triangles of single pixels. Set by Cells (off in unit tests).
const TINY = 0.006;
let tinyOn = false;
const _bb = new THREE.Box3();
function tinyFar(m, camera) {
  let r = m.userData.hsInstR;
  if (r === undefined) {
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    let k = 0; const e = new THREE.Matrix4(), v = new THREE.Vector3();
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, e); k = Math.max(k, v.setFromMatrixScale(e).x, v.y, v.z); }
    r = m.userData.hsInstR = m.geometry.boundingSphere.radius * k;
  }
  if (!m.boundingBox) m.computeBoundingBox();
  const d = _bb.copy(m.boundingBox).applyMatrix4(m.matrixWorld).distanceToPoint(camera.position);
  return d > 0 && r / d * camera.projectionMatrix.elements[5] < TINY;
}
const CHUNK = 48;             // m: the patch of ground one shadow-only mesh covers (see shadowChunks)

// The shadow maps are drawn with one draw call per mesh, and a zone's still architecture is many
// meshes (one per material per room part): over a hundred calls a frame for the sun alone. For a
// shadow only the shape counts, not the material, so the still, solid meshes of a zone are copied
// once into shape-only meshes, one per room part, per kind of face culling and per CHUNK x CHUNK m
// of ground, and those are drawn into the shadow maps in their place (Cells._chunks). They follow
// the same rules as the meshes they stand for: a patch casts only if its room part would, and only
// if its shadow can reach the view. They live on SHADOW_ONLY_LAYER and are hidden outside the
// view's own passes, so light probes, reflections, the traced view and the bake never see them.
// plain: leave out the triangles of small pieces (geometry.userData.smallTris, from the kit), as
// low and medium quality do.
// Also left out where shadows are plain: thin triangles, the bevelled edges and corners of the
// kit's boxes (a box with bevels is 44 triangles, without them 12). They are under a texel of the
// sun's map wide (2048 texels over 68 m at medium), so the shadow looks the same without them.
const THIN = 0.025;           // m: a triangle narrower than this (twice its area over its longest side)
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
function thin(v) {
  const a = _e1.subVectors(v[1], v[0]).cross(_e2.subVectors(v[2], v[0])).length();
  const l = Math.max(v[0].distanceToSquared(v[1]), v[1].distanceToSquared(v[2]), v[2].distanceToSquared(v[0]));
  return a < THIN * Math.sqrt(l);
}
// An outdoor zone's two cells (town.layout.js cellSplitY: `low` under 4 m, `high` above) share
// their stand-ins: a roof's shadow falls on the street even when the roof itself is out of view,
// and one patch is one draw call instead of two.
const TOGETHER = { low: 'outdoor', high: 'outdoor' };
// At low and medium the stand-ins are also coarsened (vertex clustering): every corner inside the
// same SHADOW_CELL-sized box of space becomes one, at the average of the corners it replaces, and
// the triangles that shrink to nothing go: a cornice's finest mouldings and a column's fluting,
// which the sun's map at medium cannot tell apart anyway. The average keeps a flat wall flat, and at
// an outer edge it lies inside the stone, so a wall never shades itself. (10 cm was tried: iron bars
// thinner than that lost their shadows, as at the buvette's door. 5 cm kept every shadow in the
// town's pictures and took 12 000 to 40 000 triangles off each view.)
const SHADOW_CELL = 0.05;
export function clusterTris(pos, cell) {
  const keys = new Map(), sum = [], id = new Int32Array(pos.length / 3);
  for (let i = 0, n = pos.length / 3; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const k = Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
    let j = keys.get(k);
    if (j === undefined) { j = keys.size; keys.set(k, j); sum.push(0, 0, 0, 0); }
    sum[j * 4] += x; sum[j * 4 + 1] += y; sum[j * 4 + 2] += z; sum[j * 4 + 3]++;
    id[i] = j;
  }
  const out = [], seen = new Set();
  for (let t = 0; t < id.length; t += 3) {
    const a = id[t], b = id[t + 1], c = id[t + 2];
    if (a === b || b === c || a === c) continue;
    // the same three corners in the same turn once only (front and back are kept apart)
    const r = a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b], k = r.join(',');
    if (seen.has(k)) continue; seen.add(k);
    for (const j of r) out.push(sum[j * 4] / sum[j * 4 + 3], sum[j * 4 + 1] / sum[j * 4 + 3], sum[j * 4 + 2] / sum[j * 4 + 3]);
  }
  return new Float32Array(out);
}

function shadowChunks(zone, plain = false) {
  const chunks = [], members = [];
  if (!zone.full) return { chunks, members };
  zone.group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(zone.group.matrixWorld).invert(), mm = new THREE.Matrix4();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], bins = new Map();
  for (const m of zone.full.children) {
    const mat = m.material, geo = m.geometry, pos = geo && geo.attributes.position;
    // only the kit's merged, still, solid pieces: no cut-outs (leaves), nothing that moves
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.castShadow || !pos || geo.index || Array.isArray(mat)) continue;
    if (!m.name.startsWith(zone.name + ':') || mat.alphaTest > 0 || mat.alphaMap || mat.alphaToCoverage || mat.transparent || mat.displacementMap || mat.clippingPlanes || m.customDepthMaterial || m.morphTargetInfluences) continue;
    mm.multiplyMatrices(inv, m.matrixWorld);
    members.push(m);
    const small = plain && geo.userData.smallTris && geo.userData.smallTris.length * 3 === pos.count ? geo.userData.smallTris : null;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      if (small && small[i / 3]) continue;
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, i + k).applyMatrix4(mm);
      if (plain && thin(v)) continue;
      const cx = Math.floor((v[0].x + v[1].x + v[2].x) / 3 / CHUNK), cz = Math.floor((v[0].z + v[1].z + v[2].z) / 3 / CHUNK);
      const rg = m.userData.region || '';
      const key = `${TOGETHER[rg] || rg}|${mat.side}|${mat.shadowSide}|${cx}|${cz}`;
      let b = bins.get(key);
      if (!b) bins.set(key, (b = { pos: [], members: new Set(), side: mat.side, shadowSide: mat.shadowSide }));
      for (const p of v) b.pos.push(p.x, p.y, p.z);
      b.members.add(m);
    }
  }
  const mats = new Map();
  for (const [key, b] of bins) {
    const g = new THREE.BufferGeometry(), attr = new THREE.BufferAttribute(plain ? clusterTris(b.pos, SHADOW_CELL) : new Float32Array(b.pos), 3);
    g.setAttribute('position', attr); g.computeBoundingSphere();
    attr.onUpload(function () { this.array = null; });   // (the graphics card keeps it; the bounds are already known)
    const mk = b.side + '|' + b.shadowSide;
    if (!mats.has(mk)) mats.set(mk, new THREE.MeshBasicMaterial({ side: b.side, shadowSide: b.shadowSide, colorWrite: false }));
    const c = new THREE.Mesh(g, mats.get(mk));
    c.name = 'shadow:' + zone.name + ':' + key;
    c.layers.set(SHADOW_ONLY_LAYER); c.castShadow = true; c.receiveShadow = false; c.visible = false;
    c.matrixAutoUpdate = false;
    c.userData.shadowChunk = true; c.userData.members = [...b.members];
    zone.group.add(c); chunks.push(c);
  }
  for (const m of members) m.userData.inShadowChunk = true;
  // and the same for repeated small things drawn as instances (a fence's spears, lace, bosses)
  if (plain) zone.full.traverse((m) => {
    if (!m.isInstancedMesh || !m.castShadow) return;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const d = g.boundingBox.getSize(_size), e = [d.x, d.y, d.z].sort((a, b) => b - a);
    if (e[0] * e[1] < 0.15) m.castShadow = false;   // the kit's size rule (world/kit/builder.js bigDims)
  });
  return { chunks, members };
}

// Whether any of a flat polygon is in the view through vp (projection x view): it is clipped
// against the near plane and the four sides of the view. (screenRect clips at the near plane only,
// so a wall beside and behind the camera can stretch its rect across the whole screen.)
export function onScreen(quad, vp) {
  let poly = quad.map((p) => new THREE.Vector4(p[0], p[1], p[2], 1).applyMatrix4(vp));
  const sides = [(v) => v.w - 1e-3, (v) => v.w + v.x, (v) => v.w - v.x, (v) => v.w + v.y, (v) => v.w - v.y];
  for (const f of sides) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = f(a), db = f(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) out.push(a.clone().lerp(b, da / (da - db)));
    }
    poly = out;
    if (!poly.length) return false;
  }
  return true;
}

// The part of the screen ([x0, y0, x1, y1] in -1..1) a flat polygon covers, seen through the
// matrix vp (projection x view). Corners behind the camera are first cut off at the near plane.
export function screenRect(quad, vp) {
  const pts = quad.map((p) => _v.set(p[0], p[1], p[2], 1).applyMatrix4(vp).clone());
  // clip against w > eps (in front of the camera): a doorway around the camera covers the screen
  const eps = 1e-3, clipped = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length], ia = a.w > eps, ic = c.w > eps;
    if (ia) clipped.push(a);
    if (ia !== ic) { const t = (eps - a.w) / (c.w - a.w); clipped.push(a.clone().lerp(c, t)); }
  }
  if (!clipped.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of clipped) {
    if (p.w <= eps) return [-1, -1, 1, 1];   // (rounding: grazing the camera's own plane)
    const x = p.x / p.w, y = p.y / p.w;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}
const meet = (a, b) => { const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; return r[0] < r[2] && r[1] < r[3] ? r : null; };
const FULL = [-1, -1, 1, 1];

// The view through a part of the screen: the camera's frustum narrowed to rect.
function frustumOf(rect, vp) {
  const hx = (rect[2] - rect[0]) / 2, hy = (rect[3] - rect[1]) / 2, cx = (rect[0] + rect[2]) / 2, cy = (rect[1] + rect[3]) / 2;
  // clip x' = (x - cx w) / hx: the rect becomes the whole screen
  _s.set(1 / hx, 0, 0, -cx / hx, 0, 1 / hy, 0, -cy / hy, 0, 0, 1, 0, 0, 0, 0, 1);
  return new THREE.Frustum().setFromProjectionMatrix(_m.multiplyMatrices(_s, vp));
}

// Whether point p stands in the opening itself (within d of its plane, inside its outline give or
// take d): then the opening covers the whole screen, whichever way the camera looks.
function inDoorway(quad, p, d = 0.4) {
  const [a, b, , c] = quad.map((q) => new THREE.Vector3(...q));
  const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
  if (Math.abs(n.dot(p.clone().sub(a))) > d) return false;
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
  for (const q of quad) { lo.min(new THREE.Vector3(...q)); hi.max(new THREE.Vector3(...q)); }
  return p.x > lo.x - d && p.x < hi.x + d && p.y > lo.y - d && p.y < hi.y + d && p.z > lo.z - d && p.z < hi.z + d;
}

// Which cell holds point p (the first that does), or null.
export function cellAt(cells, p) {
  for (const c of cells) { const b = c.box; if (p.x >= b[0] && p.x <= b[3] && p.y >= b[1] && p.y <= b[4] && p.z >= b[2] && p.z <= b[5]) return c; }
  return null;
}

// The rooms reached from the camera's room: cell id -> list of screen rects (FULL for its own).
// A camera outside every cell stands in the zone's `outside` cell when the zone names one
// (zone.outside = { cell, regions, far }): from the town square the Kursaal is seen as from its own
// forecourt, but only its outer skin (`regions`) is drawn as usual, and its doors and windows
// only open within `far` metres. From further away the rooms behind them are a dark gap behind
// grimy glass, and drawing the foyer for that would cost the square a third of its budget.
// (A zone without `outside`: everything is drawn, as before.)
const _q = new THREE.Vector3();
const portalDist = (p, at) => { _q.set(0, 0, 0); for (const c of p.quad) { _q.x += c[0] / 4; _q.y += c[1] / 4; _q.z += c[2] / 4; } return _q.distanceTo(at); };
export function reach(zone, camera) {
  let start = cellAt(zone.cells, camera.position), outside = null;
  if (!start && zone.outside) { outside = zone.outside; start = zone.cells.find((c) => c.id === outside.cell) || null; }
  if (!start) return null;
  const vp = _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).clone();
  const seen = new Map([[start.id, [FULL]]]);
  const queue = [{ id: start.id, rect: FULL, depth: 0, via: null }];
  while (queue.length) {
    const q = queue.shift();
    if (q.depth >= MAX_DEPTH) continue;
    for (const p of zone.portals) {
      if (p === q.via || (p.a !== q.id && p.b !== q.id)) continue;
      const other = p.a === q.id ? p.b : p.a;
      if (outside && q.depth === 0 && portalDist(p, camera.position) > outside.far) continue;
      const r0 = q.depth === 0 && inDoorway(p.quad, camera.position) ? FULL : screenRect(p.quad, vp), r = r0 && meet(r0, q.rect);
      if (!r) continue;
      const list = seen.get(other) || [];
      // already seen through a wider opening: nothing new behind this one
      if (list.some((o) => o[0] <= r[0] && o[1] <= r[1] && o[2] >= r[2] && o[3] >= r[3])) continue;
      list.push(r); seen.set(other, list);
      queue.push({ id: other, rect: r, depth: q.depth + 1, via: p });
    }
  }
  return { start, seen, vp, outside };
}

// What to do with each mesh of a zone in this frame: 'shadow' (only its shadow), 'off' (neither)
// or 'noshadow' (drawn, but its shadow cannot fall anywhere in sight). Meshes drawn as usual, and
// those of parts no cell names, are left out.
export function decide(zone, camera, out = new Map()) {
  out.clear();
  const R = reach(zone, camera);
  if (!R) return out;
  const { start, seen, vp, outside } = R;
  const own = outside ? new Set(outside.regions) : null;   // outside: only the outer skin is drawn as usual
  const named = zone._cellRegions || (zone._cellRegions = new Set(zone.cells.flatMap((c) => c.regions)));
  // (outside, only the outer skin's shadows can fall where the camera sees: the rooms' own fall
  // inside their walls)
  const shadows = own || (start.shadows ? new Set(start.shadows) : null);
  // per region: the screen rects it may show through (null = drawn as usual)
  const rects = new Map();
  for (const c of zone.cells) {
    const list = seen.get(c.id);
    if (!list) continue;
    for (const rg of c.regions) {
      if (c === start && (!own || own.has(rg))) { rects.set(rg, null); continue; }
      if (c === start) continue;
      if (rects.has(rg) && rects.get(rg) === null) continue;
      // a part the zone marks as only worth drawing through a big enough opening (zone.minRect:
      // region -> share of the screen): seen through a far doorway it is a few dark pixels
      const min = zone.minRect && zone.minRect[rg];
      const use = min ? list.filter((r) => (r[2] - r[0]) * (r[3] - r[1]) / 4 >= min) : list;
      if (!use.length) continue;
      rects.set(rg, (rects.get(rg) || []).concat(use));
    }
  }
  const frusta = new Map();
  // seen through one of these screen rects? Both the ball and the box round a mesh hold all of
  // it, so it is only skipped when one of them lies outside every rect's view.
  const through = (list) => {
    for (const r of list) {
      const key = r.join(',');
      let f = frusta.get(key); if (!f) frusta.set(key, (f = frustumOf(r, vp)));
      if (f.intersectsSphere(_sph) && f.intersectsBox(_box)) return true;
    }
    return false;
  };
  for (const m of zone.cullables) {
    const rg = m.userData.region;
    if (!named.has(rg)) continue;
    if (tinyOn && m.isInstancedMesh && !m.castShadow && tinyFar(m, camera)) { out.set(m, 'off'); continue; }
    let draw = false;
    if (rects.has(rg)) {
      const list = rects.get(rg);
      if (list === null) draw = true;
      else {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        if (m.isInstancedMesh) { if (!m.boundingSphere) m.computeBoundingSphere(); if (!m.boundingBox) m.computeBoundingBox(); }
        _sph.copy(m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
        _box.copy(m.isInstancedMesh ? m.boundingBox : m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
        draw = through(list);
      }
    }
    const casts = !shadows || shadows.has(rg);
    if (!draw) out.set(m, casts ? 'shadow' : 'off');
    else if (!casts && m.castShadow) out.set(m, 'noshadow');
  }
  // small things without a part: drawn with the room they stand in (their shadows are too small
  // to matter from another room)
  for (const o of looseOf(zone)) {
    if (!o.visible) continue;
    _box.makeEmpty().expandByObject(o);
    if (_box.isEmpty() || _box.getSize(_size).length() > (zone._moving.has(o) ? MOVING_SIZE : LOOSE_SIZE)) continue;
    const c = cellAt(zone.cells, _box.getCenter(_c));
    if (!c || c === start) continue;
    const list = seen.get(c.id);
    _box.getBoundingSphere(_sph);
    if (!list || !through(list)) out.set(o, 'off');
  }
  return out;
}

// The zone's own children that belong to no part (cached until children are added or removed).
// The things that move in the wind (the 'motion' group: curtains, ropes, hanging signs) are added
// one by one later, and that group spans the whole zone: each of them counts on its own, and as
// a curtain hangs in one room, a bigger one still goes with its room (MOVING_SIZE).
const MOVING_SIZE = 18;
function looseOf(zone) {
  const kids = zone.group.children;
  const mo = zone._motion !== undefined ? zone._motion : (zone._motion = kids.find((o) => o.name === 'motion') || null);
  const n = kids.length + (mo ? mo.children.length * 1000 : 0);
  if (!zone._loose || zone._looseN !== n) {
    zone._looseN = n;
    const free = (o) => o !== zone.full && o !== zone.proxy && !has(o, (c) => c.userData.region || c.isLight);
    zone._moving = new Set(mo ? mo.children.filter(free) : []);
    zone._loose = kids.filter((o) => o !== mo && free(o)).concat([...zone._moving]);
  }
  return zone._loose;
}
// (a thing holding a light is left alone: hiding a light changes how many lights there are, and
// three.js then rebuilds every shader)
const has = (o, test) => { let r = false; o.traverse((c) => { if (test(c)) r = true; }); return r; };

// Wraps the drawing of the player's view (Post.render) so that, for that one frame, only what
// decide() leaves in is drawn. That covers every pass of the view: the water's mirror, the scene,
// the water, the dust, and the sun's shadow map (drawn in whichever of them comes first). Light
// probes and reflection photos are drawn outside it and still see the whole zone.
export class Cells {
  constructor(game) {
    this.game = game; this.zones = []; this.enabled = true; this.shadowCull = true; this._out = new Map(); this._done = [];
    // At low and medium the shadow stand-ins leave out small pieces (see shadowChunks): the sun's
    // map then draws the walls, roofs and cornices and not every baluster, which kept a view near
    // the Kursaal's portico at 776 000 triangles where medium allows 600 000.
    this.plainShadows = !!(game.Q && game.Q.detail === 0);
    tinyOn = this.plainShadows;
    if (!game.post) return;
    const post = game.post, render = post.render.bind(post);
    post.render = (scene, camera, opts) => {
      this._apply(camera);
      try { render(scene, camera, opts); } finally { this._restore(); }
    };
    if (game.env) game.env.sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
  }

  addZone(zone) {
    if (!zone.cells || !zone.cells.length) return;
    zone.cullables = [];
    const keep = (o) => { if (o.isMesh && o.userData.region) zone.cullables.push(o); };
    zone.full.traverse(keep);
    for (const e of zone.group.children) if (e !== zone.full && e !== zone.proxy) e.traverse(keep);
    this.zones.push(zone);
  }

  _apply(camera) {
    if (!this.enabled) return;
    camera.updateMatrixWorld();
    this._cullNow = false;
    this._shadowCull(camera);
    for (const z of this.zones) {
      if (!z.group.visible) continue;
      decide(z, camera, this._out);
      for (const [m, how] of this._out) {
        this._done.push(m, m.layers.mask, m.visible, m.castShadow);
        if (how === 'noshadow') m.castShadow = false;
        // (a piece that casts no shadow anyway is simply hidden)
        else if (how === 'off' || !m.castShadow || !m.layers.isEnabled(0)) m.visible = false;
        else m.layers.set(SHADOW_ONLY_LAYER);
      }
    }
    // A neighbour that cannot be seen from where the camera looks but still throws its shadows into
    // sight (zone.shadowOnly, set by a zone's drawNear rule: the street seen from the baths'
    // entrance hall while looking north, its sun shadows falling in through the street door).
    const world = this.game.world;
    if (world && world.zones) for (const z of world.zones.values()) {
      if (!z.group.visible || !z.shadowOnly) continue;
      z.group.traverse((m) => {
        if (!m.isMesh || !m.visible || m.userData.shadowChunk) return;
        this._done.push(m, m.layers.mask, m.visible, m.castShadow);
        if (m.castShadow && m.layers.isEnabled(0)) m.layers.set(SHADOW_ONLY_LAYER); else m.visible = false;
      });
    }
    this._chunks(camera);
  }

  // Makes the shape-only stand-ins of every zone (while loading: a big zone takes a moment).
  prepare() {
    const world = this.game.world;
    if (!world || !world.zones || this.chunks === false) return;
    for (const z of world.zones.values()) if (!z._shadow) z._shadow = shadowChunks(z, this.plainShadows);
  }

  // The shape-only stand-ins (shadowChunks) take the place of their meshes in the shadow maps for
  // this frame: a patch is drawn if any of its meshes would still cast a shadow after the rooms
  // had their say (decide), and if its own shadow can reach the view.
  _chunks(camera) {
    const g = this.game, world = g.world;
    if (!world || !world.zones || this.chunks === false) return;
    // the flashlight's shadow camera looks at what the view draws, plus the stand-ins
    const spot = g.player && g.player.flashlight && g.player.flashlight.light;
    if (spot && spot.shadow) spot.shadow.camera.layers.mask = camera.layers.mask | (1 << SHADOW_ONLY_LAYER);
    for (const z of world.zones.values()) {
      if (!z.group.visible) continue;
      if (!z._shadow) z._shadow = shadowChunks(z, this.plainShadows);
      if (!z._shadow.chunks.length || (z.full && !z.full.visible)) continue;
      for (const c of z._shadow.chunks) {
        let on = false;
        for (const m of c.userData.members) if (m.visible && m.castShadow) { on = true; break; }
        if (on && this._cullNow && this._misses(c, camera)) on = false;
        if (on) { this._done.push(c, c.layers.mask, c.visible, c.castShadow); c.visible = true; }
      }
      for (const m of z._shadow.members) if (m.castShadow) { this._done.push(m, m.layers.mask, m.visible, m.castShadow); m.castShadow = false; }
    }
  }

  _restore() {
    const d = this._done;
    // backwards: a mesh changed twice (its room, then its shadow) gets its first state back last
    for (let i = d.length - 4; i >= 0; i -= 4) { d[i].layers.mask = d[i + 1]; d[i].visible = d[i + 2]; d[i].castShadow = d[i + 3]; }
    d.length = 0;
  }

  // Shadows that cannot be seen. The sun's shadow map covers about 90 m round the player, and
  // everything in it is drawn into it every frame: half of that lies behind the camera. A thing
  // whose shadow (its ball, swept away from the sun as far as the map reaches) misses the view
  // altogether is left out of the map for this frame. (The light shafts and the water's glitter
  // only ask the map about places in view, so they lose nothing either.)
  _shadowCull(camera) {
    const g = this.game, env = g.env, world = g.world;
    if (!env || !world || !world.zones || !this.shadowCull) return;
    const sun = env.sunDir;
    if (!sun || sun.y <= 0.01 || !env.sun.castShadow) return;
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _f.setFromProjectionMatrix(_m);
    this._sun = sun;
    for (const z of world.zones.values()) {
      if (!z.group.visible) continue;
      const n = z.group.children.length;
      // (the meshes a shape-only stand-in draws for are left to it, see _chunks)
      if (!z._casters || z._castersN !== n) { z._castersN = n; z._casters = []; z.group.traverse((o) => { if (o.isMesh && o.castShadow && !o.userData.inShadowChunk && !o.userData.shadowChunk) z._casters.push(o); }); }
      for (const m of z._casters) {
        if (!m.castShadow || !m.visible) continue;
        if (this._misses(m, camera)) { this._done.push(m, m.layers.mask, m.visible, m.castShadow); m.castShadow = false; }
      }
    }
    this._cullNow = true;
  }

  // Whether the shadow of mesh m misses the view: its ball, swept away from the sun as far as a
  // shadow is followed, is wholly outside one side of the view; or it is small and far away.
  _misses(m, camera) {
    let bs;
    if (m.isInstancedMesh) { if (!m.boundingSphere) m.computeBoundingSphere(); bs = m.boundingSphere; }
    else { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); bs = m.geometry.boundingSphere; }
    if (!bs) return false;
    _sph.copy(bs).applyMatrix4(m.matrixWorld);
    const r = _sph.radius, c = _sph.center;
    _c.copy(c).addScaledVector(this._sun, -SHADOW_REACH);
    for (const p of _f.planes) { if (p.distanceToPoint(c) < -r && p.distanceToPoint(_c) < -r) return true; }
    // a small thing far away: its shadow is a few pixels, not worth a draw
    return r < SMALL_CASTER && c.distanceTo(camera.position) > r * (this.plainShadows ? SMALL_FAR_PLAIN : SMALL_FAR);
  }
}
