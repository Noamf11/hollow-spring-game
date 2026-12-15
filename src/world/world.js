// World: keeps track of the rooms ("zones") that exist, which one the player is in, and
// the things the lighting needs to know about them (stained windows, pools, lamps).
import * as THREE from 'three';
import { GU } from '../engine/materials.js';

export class World {
  constructor(game) {
    this.game = game;
    this.zones = new Map();
    this.current = null;
    this.colliders = [];     // BVHs the player can touch right now
    this.lamps = [];         // every lamp in every loaded zone
    this.waters = [];        // every body of water
  }

  add(zone) {
    this.zones.set(zone.name, zone);
    this.game.scene.add(zone.group);
    zone.group.updateMatrixWorld(true);
    for (const l of zone.lamps) { l.zone = zone.name; this.lamps.push(l); }
    for (const w of zone.waters) { w.zone = zone.name; this.waters.push(w); }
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
    this.refreshColliders();
    // Tell the shaders about this zone's stained windows (up to 3).
    for (let i = 0; i < 3; i++) {
      const s = z.stains[i];
      GU.uStainS.value[i] = s ? s.style : 0;
      if (s) { GU.uStainP.value[i].copy(s.P); GU.uStainU.value[i].copy(s.U); GU.uStainV.value[i].copy(s.V); }
    }
    this.game.events.emit('zone', z);
  }

  // The collision meshes of the current zone and its neighbors, plus the extra solids that play
  // props add later (a valve riser, a switch box: see src/play/play.js solids()), plus the heavy
  // loose things you can stand on (crates, tables: zone.movers, kept by src/physics/dynamics.js).
  // The list is refilled in place: the player and the ball physics may hold on to it, and a new
  // array would leave them testing against the old walls.
  refreshColliders() {
    const z = this.current; this.colliders.length = 0;
    if (!z) return;
    const near = new Set([z.name, ...z.neighbors]);
    for (const [n, zone] of this.zones) if (near.has(n)) this.colliders.push(zone.bvh, ...(zone.extraColliders || []), ...(zone.movers || []));
  }

  // Which zone contains this point? (Zones are boxes that do not overlap much.)
  zoneAt(p) {
    if (this.current && this.current.bounds.containsPoint(p)) return this.current;
    for (const z of this.zones.values()) if (z.bounds.containsPoint(p)) return z;
    return this.current;
  }

  // The air's velocity (m/s) at p, from the wind of the zone p is in (see src/engine/wind.js).
  windAt(p, out) {
    const z = this.zoneAt(p);
    if (!z || !z.wind) { out.x = out.y = out.z = 0; return out; }
    return z.wind.at(p, out);
  }

  update(dt, time) {
    // the wind first: whatever moves in it this frame (cloth, lamps, leaves, paper) reads it
    for (const z of this.zones.values()) if (z.group.visible && z.wind) z.wind.step(time);
    for (const z of this.zones.values()) if (z.group.visible) for (const u of z.updaters) u(dt, time, this.game);
  }
}
