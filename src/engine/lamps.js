// Lamps: the hanging globe lamps of every loaded zone, and the few real lights that make them shine.
//
// A hall has dozens of lamps, but every real light costs the graphics card work on every pixel.
// So there is a small, FIXED set of point lights (Q.lamps of them, see quality.js). Each frame
// they are handed to the lamps that matter most right now: switched on, bright, and close to the
// camera. Far lamps still glow (their globe is emissive, and the bloom pass gives it a halo); they
// just stop lighting the walls around them. The count never changes, because changing the number
// of lights makes three.js rebuild every shader (see AGENTS.md). Unused lights get intensity 0.
//
// Switching on is not instant. An old incandescent bulb needs a moment, and a hall full of them
// comes on in a wave from the switch outward (the "cascade"), each globe stuttering once or twice
// before it settles. One lamp per zone never quite recovers and flickers now and then.
import * as THREE from 'three';
import { clamp } from '../util.js';

const WARM = 0.55;          // seconds a bulb takes to warm up
const GLOW = 9;             // globe brightness when fully on (emissive intensity of materials.lampOn)

// Small deterministic noise in 0..1, so the same lamp always flickers the same way.
const hash = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// A whole number from every letter of a name (FNV-1a), so two zones whose names have the same
// length still get different lamps.
const nameNumber = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return h; };
// A lamp that already has a real light keeps it unless another one matters this much more. Without
// this, two lamps at about the same distance swap the light back and forth as you walk, and the
// wall between them flickers.
const KEEP = 1.25;

export class Lamps {
  constructor(game) {
    this.game = game;
    this.lights = [];
    const n = game.Q.lamps;
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffc98a, 0, 16, 2);
      l.name = 'lamp' + i; l.castShadow = false;
      game.scene.add(l);
      this.lights.push(l);
    }
    this.known = new Set();
    this._v = new THREE.Vector3();
    this._active = [];             // reused every frame (no garbage for the collector)
    this.changed = new Set();      // zones whose light changed (bounce light is re-baked when they settle)
  }

  // Registers the lamps of a newly added zone. Each lamp object comes from b.lamp() in builder.js.
  addZone(zone) {
    const zn = nameNumber(zone.name);
    zone.lamps.forEach((l, i) => {
      if (this.known.has(l)) return;
      this.known.add(l);
      l.seed = hash(i * 7919 + zn);
      l.target = l.on ? 1 : 0; l.level = l.on ? 1 : 0; l.at = 0; l.age = 0;
      l.tired = false;
      l.baseMat = l.mesh.material;
    });
    // the one tired lamp: picked from the zone's name, so it is the same lamp every visit
    if (zone.lamps.length > 3) zone.lamps[Math.floor(hash(zn ^ 0x5bd1e995) * zone.lamps.length)].tired = true;
  }

  // Forgets the lamps of a zone that was taken away (a district of the Deep left behind).
  removeZone(zone) {
    for (const l of zone.lamps) { this.known.delete(l); if (l.onMat) l.onMat.dispose(); }
  }

  // The glowing globe material is first drawn when someone throws a switch. Building its shader
  // then would freeze the game for a moment right at the nicest point, so build it while loading:
  // at the first update, which runs before the loading screen goes away. Not earlier, because the
  // shader depends on things set up late in loading (the room's reflection picture).
  _precompile() {
    if (this._compiled || !this.game.renderer || !this.game.camera) return;
    this._compiled = true;
    const tmp = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 4, 3), this.game.mats.lampOn.clone());
    tmp.add(m);
    // Compiled while drawing into a small picture of the same kind as the HDR picture the scene is
    // really drawn into: a shader for the screen itself would differ (three.js adds the conversion
    // to screen colours, sRGB, only when drawing to the screen), and the real target does not exist
    // yet at this point of loading.
    const r = this.game.renderer, prev = r.getRenderTarget(), post = this.game.post;
    const rt = post && post._rt ? post._rt(4, 4, { depth: true }) : null;
    try { if (rt) r.setRenderTarget(rt); r.compile(tmp, this.game.camera, this.game.scene); } catch (e) { /* only a speed-up */ }
    r.setRenderTarget(prev);
    if (rt) rt.dispose();
    m.geometry.dispose();
  }

  lampsOf(zone, group) { const z = this.game.world.zones.get(zone); return z ? z.lamps.filter((l) => !group || l.group === group) : []; }
  // (for puzzles that ask "are the stage lamps on?")
  isOn(zone, group) { const ls = this.lampsOf(zone, group); return ls.length > 0 && ls.every((l) => l.target === 1); }

  // Switch a group of lamps. With `from` (a point), they come on one after another, nearest first,
  // `stagger` seconds apart. With instant: true they jump to the end state (loading a save).
  set(zone, group, on, { from = null, stagger = 0.1, instant = false } = {}) {
    const ls = this.lampsOf(zone, group);
    const now = this.game.time;
    if (from) { const f = new THREE.Vector3().fromArray(from); ls.sort((a, b) => a.pos.distanceToSquared(f) - b.pos.distanceToSquared(f)); }
    ls.forEach((l, i) => {
      l.target = on ? 1 : 0;
      l.at = instant ? now : now + (on ? i * stagger : i * stagger * 0.35);   // switching off is quicker
      if (instant) { l.level = l.target; l.age = WARM; }
      else l.age = 0;
      l.on = on;
    });
    this.changed.add(zone);
    // the bounce light is redone once EVERY wave still running has settled, so keep the later end
    this._settleAt = Math.max(this._settleAt || 0, now + ls.length * stagger + WARM + 0.3);
    this._refresh(ls);
  }

  update(dt) {
    if (!this._compiled) this._precompile();
    this._step(dt);
  }

  // Paint the lamps and hand out the lights right now, without the shader warm-up: used while
  // loading, so a saved "lamps on" is in the picture the bounce light is baked from. (The warm-up
  // waits for the first real update, when the reflection picture exists: the shader depends on it.)
  paintNow() { this._step(0); }
  // The bounce light was just baked with the lamps as they are: no re-bake needed for them.
  forgetChanges() { this.changed.clear(); this._settleAt = 0; }

  _step(dt) {
    const t = this.game.time, cam = this.game.camera.position;
    const active = this._active; active.length = 0;
    for (const l of this.known) {
      // 1. Level of each lamp: waiting for its turn, warming up (with a stutter), or settled.
      if (t >= l.at && l.level !== l.target) {
        l.age += dt;
        if (l.target === 1) {
          const k = clamp(l.age / WARM, 0, 1);
          // two short dips while the filament heats up, at places that differ per lamp
          const d1 = Math.abs(k - (0.25 + l.seed * 0.2)) < 0.06 ? 0.15 : 1, d2 = Math.abs(k - (0.6 + l.seed * 0.15)) < 0.05 ? 0.45 : 1;
          l.level = k >= 1 ? 1 : k * k * d1 * d2;
        } else {
          l.level = Math.max(0, l.level - dt * 6);
        }
      }
      // the tired lamp: now and then a quick dip
      let shown = l.level;
      if (l.tired && l.level === 1) {
        const s = Math.sin(t * 0.7 + l.seed * 40) * Math.sin(t * 2.3 + l.seed * 9);
        if (s > 0.93) shown *= 0.25 + 0.5 * hash(Math.floor(t * 24));
      }
      l.shown = shown;
      this._paint(l, shown);
      // Scored by the steady level, not the flicker: a tired lamp's dip must not hand its light away.
      if (shown > 0.001 && l.mesh.parent && l.mesh.parent.visible !== false) {
        const d2 = l.pos.distanceToSquared(cam);
        l.score = (l.level * l.power) / (1 + d2 / (l.range * l.range * 0.25)) * (l.lit ? KEEP : 1) * (l.priority || 1);   // [attendant] a lantern counts extra
        active.push(l);
      }
      l.lit = false;
    }
    // 2. Hand the real lights to the lamps that matter most.
    active.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.lights.length; i++) {
      const L = this.lights[i], l = active[i];
      if (!l) { L.intensity = 0; continue; }
      l.lit = true;
      L.position.copy(l.pos); L.color.copy(l.color);
      L.distance = l.range; L.intensity = l.power * l.shown;
    }
    // 3. When a switching wave has settled, let the bounce light catch up.
    if (this._settleAt && t > this._settleAt) {
      this._settleAt = 0;
      for (const z of this.changed) if (this.game.gi) this.game.gi.request(z);
      this.changed.clear();
    }
  }

  // The globe: shared "off" material while dark, its own glowing copy while lit (the glow level
  // differs per lamp during a cascade, so they cannot share one).
  _paint(l, level) {
    if (level <= 0.001) { if (l.mesh.material !== l.baseMat) l.mesh.material = l.baseMat; return; }
    if (!l.onMat) { l.onMat = this.game.mats.lampOn.clone(); l.onMat.emissive.copy(l.color).lerp(new THREE.Color(0xffc36a), 0.5); }
    l.onMat.emissiveIntensity = GLOW * level;
    if (l.mesh.material !== l.onMat) l.mesh.material = l.onMat;
  }

  _refresh(ls) { for (const l of ls) this._paint(l, l.level); }
}
