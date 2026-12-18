// World: keeps track of the rooms ("zones") that exist, which one the player is in, and
// the things the lighting needs to know about them (stained windows, pools, lamps).
import * as THREE from 'three';
import { GU, setWear } from '../engine/materials.js';
import { Cells } from '../engine/cells.js';

// Is p inside one of the zone's area boxes (or, for a zone without any, inside its bounds)?
function inZone(z, p) {
  if (!z.areas) return z.bounds.containsPoint(p);
  for (const b of z.areas) if (p.x >= b[0] && p.x <= b[3] && p.y >= b[1] && p.y <= b[4] && p.z >= b[2] && p.z <= b[5]) return true;
  return false;
}

export class World {
  constructor(game) {
    this.game = game;
    this.zones = new Map();
    this.current = null;
    this.colliders = [];     // BVHs the player can touch right now
    this.ladders = [];       // ladders of the zones near the player (src/player/motor.js)
    this.lamps = [];         // every lamp in every loaded zone
    this.waters = [];        // every body of water
    this.cells = new Cells(game);   // big zones: draw only the rooms the camera can see into
  }

  add(zone) {
    this.zones.set(zone.name, zone);
    this.game.scene.add(zone.group);
    zone.group.updateMatrixWorld(true);
    for (const l of zone.lamps) { l.zone = zone.name; this.lamps.push(l); }
    for (const w of zone.waters) { w.zone = zone.name; this.waters.push(w); }
    this.cells.addZone(zone);
    return zone;
  }

  // Takes a zone out again (the Deep's districts come and go as the player swims, see
  // src/world/zones/deep.js). Its meshes leave the scene; freeing their memory is the caller's job.
  remove(name) {
    const z = this.zones.get(name);
    if (!z) return null;
    this.zones.delete(name);
    this.game.scene.remove(z.group);
    const keep = (l) => l.zone !== name;
    this.lamps = this.lamps.filter(keep); this.waters = this.waters.filter(keep);
    if (this.current === z) this.current = null;
    this.refreshColliders();
    return z;
  }

  // Makes `name` the current zone: only it and its neighbors are drawn and collided with.
  setCurrent(name) {
    const z = this.zones.get(name);
    if (!z || this.current === z) return;
    this.current = z;
    const near = new Set([name, ...z.neighbors]);
    for (const [n, zone] of this.zones) zone.group.visible = near.has(n);
    this._hideRooms(z);
    if (this.game.camera) this._drawNear(this.game.camera.position);
    this.refreshColliders();
    // Tell the shaders about this zone's stained windows (up to 3).
    for (let i = 0; i < 3; i++) {
      const s = z.stains[i];
      GU.uStainS.value[i] = s ? s.style : 0;
      if (s) { GU.uStainP.v[i].copy(s.P); GU.uStainU.v[i].copy(s.U); GU.uStainV.v[i].copy(s.V); }
    }
    // and about its wear painted by the shaders: dust, algae, old flood lines (none if it has none)
    setWear(z.wear || null);
    // and how hazy its air is: the light shafts' density (post.js). A zone may ask for its own
    // (zone.haze); the others keep the game's.
    const fx = this.game.post && this.game.post.fx;
    if (fx) { if (this.haze === undefined) this.haze = fx.volDensity; fx.volDensity = z.haze ?? this.haze; }
    this.game.events.emit('zone', z);
  }

  // The collision meshes of the current zone and its neighbors, plus the extra solids that play
  // props add later (a valve riser, a switch box: see src/play/play.js solids()), plus the heavy
  // loose things you can stand on (crates, tables: zone.movers, kept by src/physics/dynamics.js).
  // The list is refilled in place: the player and the ball physics may hold on to it, and a new
  // array would leave them testing against the old walls.
  refreshColliders() {
    const z = this.current; this.colliders.length = 0; this.ladders.length = 0;
    if (!z) return;
    const near = new Set([z.name, ...z.neighbors]);
    for (const [n, zone] of this.zones) if (near.has(n)) this.colliders.push(zone.bvh, ...(zone.extraColliders || []), ...(zone.movers || []));
    for (const [n, zone] of this.zones) if (near.has(n)) this.ladders.push(...(zone.ladders || []));
  }

  // Which zone contains this point? A zone that names its area boxes (zone.areas: [[x0, y0, z0,
  // x1, y1, z1], ...]) is tested by them: outdoors the zones wrap round each other (the baths'
  // outside round the Great Hall), so the box round all of a zone's walls would claim its
  // neighbours' ground. The current zone is asked first, so a point on a shared edge keeps it.
  zoneAt(p) {
    if (this.current && inZone(this.current, p)) return this.current;
    for (const z of this.zones.values()) if (z !== this.current && inZone(z, p)) return z;
    return this.current;
  }

  // The air's velocity (m/s) at p, from the wind of the zone p is in (see src/engine/wind.js).
  windAt(p, out) {
    const z = this.zoneAt(p);
    if (!z || !z.wind) { out.x = out.y = out.z = 0; return out; }
    return z.wind.at(p, out);
  }

  // Outdoors the player walks from one zone into the next without a loading door: each frame the
  // zone under the camera becomes the current one (its neighbours are drawn and solid with it).
  // A zone without area boxes is only entered by a teleport or a bookmark, as before.
  follow(p) {
    if (!this.current || !this.current.areas) return;
    const z = this.zoneAt(p);
    if (z && z !== this.current && z.areas) this.setCurrent(z.name);
  }

  // Some neighbours are only drawn from close by: the Great Hall from the square only within a few
  // metres of its open north door (zone.drawNear: { zone name: (camera position) => bool }). The
  // rest of the time its walls stand between, and drawing the whole hall would cost the square's
  // budget for nothing.
  _drawNear(p) {
    const z = this.current, rules = z && z.drawNear;
    if (!rules) return;
    // (a rule may answer 'shadow': the zone is not drawn, but its shadows still fall: see cells.js)
    for (const [n, near] of Object.entries(rules)) { const o = this.zones.get(n); if (!o) continue; const v = near(p, this.game); o.group.visible = !!v; o.shadowOnly = v === 'shadow'; }
  }

  // A neighbour's rooms that cannot be seen from here: from the square, the Kursaal's auditorium,
  // stage and fly tower stand behind its foyer's walls (zone.hideFrom: { zone name: [regions] },
  // the regions the kit's builder put its meshes in). They come back when that zone is current.
  _hideRooms(z) {
    for (const o of this.zones.values()) o.shadowOnly = false;
    for (const m of this._hidden || []) m.visible = true;
    this._hidden = [];
    for (const [n, regions] of Object.entries(z.hideFrom || {})) {
      const o = this.zones.get(n); if (!o) continue;
      o.group.traverse((m) => { if (m.isMesh && m.visible && regions.includes(m.userData.region)) { m.visible = false; this._hidden.push(m); } });
    }
  }

  update(dt, time) {
    const cam = this.game.camera;
    if (cam) { this.follow(cam.position); this._drawNear(cam.position); }
    // the wind first: whatever moves in it this frame (cloth, lamps, leaves, paper) reads it
    for (const z of this.zones.values()) if (z.group.visible && z.wind) z.wind.step(time);
    for (const z of this.zones.values()) if (z.group.visible) for (const u of z.updaters) u(dt, time, this.game);
  }
}
