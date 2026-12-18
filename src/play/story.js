// The story guides the player without a menu (docs/dive.md): what to do next is always on the
// screen, the place it is at is marked, Dutoit's radio repeats the advice when nothing moves for a
// minute, and walking (or diving) into a new area shows its name. The rules are in
// src/game/story/guide.js; this file puts them on the HUD.
//
// CONTRACT:
//   new Story(game, systems)   made by src/play/systems.js (game.story)
//   story.update(dt)           every frame, from systems.update
//   story.current              the open mission and step (guide.js objective()), or null
//   story.start()              where a new game begins: { zone: 'town', spawn: 'van' }
//   story.checkpoint()         where Continue resumes after a reload: standing at the last air
//                              station set up, in story order; the van if none is
import * as THREE from 'three';
import { objective, Nudge, Arrivals } from '../game/story/guide.js';
import { STATIONS, station } from '../game/story/flags.js';

const _v = new THREE.Vector3();
const NEAR = 2.5;            // metres: closer than this to the marked place, the marker goes away
const LIFT = 1.0;            // the marker floats this far above the place (most places are on the floor)

export class Story {
  constructor(game, systems) {
    this.game = game; this.sys = systems;
    this.current = null;
    this.nudge = new Nudge({ after: 60, gap: 45 });
    this.arrivals = new Arrivals({ cool: 25 });
    this.nudging = !game.test;      // tests step long stretches of time: they turn the reminders on themselves
  }

  start() { return { zone: 'town', spawn: 'van' }; }

  checkpoint() {
    const g = this.game, st = g.play && g.play.state, dive = g.dive;
    for (let n = STATIONS.length; n >= 1 && st && dive; n--) {
      const pl = dive.places.get(STATIONS[n - 1]);
      if (!pl || !st.flag(station(n))) continue;
      const d = pl.def, f = d.yaw || 0;
      // where the dive's own respawn stands you: a step back from the station, facing it
      return { zone: d.zone, spawn: { pos: [d.pos[0] + Math.sin(f) * 0.9, d.pos[1] + 0.02, d.pos[2] + Math.cos(f) * 0.9], yaw: f } };
    }
    return this.start();
  }

  update(dt) {
    const g = this.game, ui = g.ui, hud = ui && ui.hud;
    const playing = g.started && !g.paused && !(ui && ui.titleOn);
    const o = this.current = objective(this.sys.quests);
    if (!hud) return;
    hud.objective(o ? { title: o.title, text: o.text } : null);
    hud.marker(playing && o ? this._mark(o.target) : null);
    if (!playing) return;
    const line = this.nudging ? this.nudge.update(dt, o) : null;
    if (line) { ui.toast('Radio  ' + line, 8); g.events.emit('radio', { id: 'nudge', text: line }); }
    const z = g.world.current;
    const a = this.arrivals.update(dt, z ? z.name : null, g.player ? g.player.position : null, z && z.map);
    if (a) hud.place(a.title, a.sub || '', a.first, a.room);
  }

  // The marked place on the screen: { x, y } in 0..1 from the top left, whether it is in view, the
  // angle to point at when not (0 = up, clockwise), and how far it is. Null when there is none or
  // the player stands at it.
  _mark(t) {
    const g = this.game, cam = g.camera;
    if (!t || !t.pos || !cam) return null;
    _v.fromArray(t.pos); _v.y += LIFT;
    const dist = cam.position.distanceTo(_v);
    if (dist < NEAR) return null;
    _v.project(cam);
    // behind the camera the projection mirrors: point the other way, at the edge
    const behind = _v.z > 1;
    let x = behind ? -_v.x : _v.x, y = behind ? -_v.y : _v.y;
    if (behind && Math.abs(x) + Math.abs(y) < 1e-3) y = -1;        // straight behind: point down
    const inView = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.86;
    if (!inView) { const k = 1 / Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.86, 1e-6); x *= k; y *= k; }
    return { x: (x + 1) / 2, y: (1 - y) / 2, inView, angle: Math.atan2(x, y), dist };
  }
}
