// The story down in the Deep, and on the way into it and out of it (docs/dive.md; the missions are
// 'kursaal.breach', 'deep.finds' and 'deep.escape' in src/game/quests/). The drowned city itself is
// built and streamed elsewhere (deep.js, deep.opera.js, deep.sets.js); this file only adds what
// the story needs from it:
//   the way down   the hole in the Kursaal's orchestra pit (drawn by kursaal.play.js; the pit's
//                  boards stay solid, because its light is baked): dive to the bottom over it and
//                  you sink through, into the throat of the shaft below. Swimming back up the
//                  shaft brings you out on the pit floor beside the hole.
//   deep.entered   the first time the camera is in the Deep's water
//   air stations   DEEP.airStations, in the districts that are built ('deep.station.arrival', ...);
//                  their models only show while you are down here (the rock hides them from above)
//   the Book       the last find (src/game/finds.js LAST) on the prompter's stand at DEEP.lastFind,
//                  once its district is built: taking it sets LAST and 'deep.note.book'
//   deep.cityAwake as soon as the Book is taken, whoever took it (here, a test, the save)
//   deep.escaped   the city awake, and you back up out of the Deep and out of the water
//
// CONTRACT (main.js): new DeepStory(game) once game.dive, game.deep and the zones' play files
// exist; story.update(dt) every frame, right after game.deep.update(dt).
import * as THREE from 'three';
import { patchStandard } from '../../engine/materials.js';
import { DEEP } from './deep.layout.js';
import { KURSAAL } from '../../game/kursaal.js';
import { LAST } from '../../game/finds.js';
import { notes as DEEP_NOTES } from '../../game/quests/deep.js';

const BR = KURSAAL.breach, [BX, BY, BZ] = BR.pos, HOLE = BR.hole;
const SINK = 1.9;           // the eyes this close to the pit floor, over the hole: you sink through
const BOOK_NOTE = 'deep.note.book';

export class DeepStory {
  constructor(game) {
    this.game = game;
    this.wasInside = false;
    this.dryT = 0;
    this.stations = [];
    this.book = null;
    const built = (zone) => !!(game.deep && game.deep.streamer.entries.has(zone));
    if (game.dive) for (const s of DEEP.airStations) {
      if (!built(s.zone)) continue;        // a district not built yet has nowhere to stand one
      game.dive.station({ id: s.id, zone: s.zone, pos: [s.x, s.y, s.z], yaw: s.yaw });
      this.stations.push(s.id);
    }
    this._showStations(false);
  }

  get state() { return this.game.play && this.game.play.state; }
  flag(n) { const s = this.state; return !!(s && s.flag(n)); }
  set(n) { const s = this.state; if (s && !s.flag(n)) s.setFlag(n, true); }

  update(dt = 1 / 60) {
    const g = this.game, deep = g.deep, p = g.player, cur = g.world.current;
    if (!deep || !p) return;
    const inside = deep.inside, c = g.camera.position;
    if (inside !== this.wasInside) this._showStations(inside);
    if (g.started && !g.paused && p.enabled) {
      if (cur && cur.name === 'kursaal' && p.underwater && this._overHole(c, 1) && c.y < BY + SINK) this.descend();
      else if (this.wasInside && !inside && this._overHole(c, 1.6) && c.y < BY + 1.2) this.climbOut();
    }
    if (inside) this.set('deep.entered');
    this._book();
    if (this.flag(LAST)) this.set('deep.cityAwake');
    // out: a moment with the eyes in the air, out of the Deep (the moment the eyes leave the Deep's
    // water they are briefly above its surface, at the breach, before the Kursaal's water is felt)
    const out = !deep.inside && g.world.current && !g.world.current.deep && !p.underwater;
    this.dryT = out ? this.dryT + dt : 0;
    if (this.flag('deep.cityAwake') && !this.flag('deep.escaped') && this.dryT > 1) this.set('deep.escaped');
    this.wasInside = deep.inside;
  }

  // Over the hole drawn in the pit floor (grown by k for the way up, which is wider below).
  _overHole(c, k) {
    const dx = (c.x - BX) / (HOLE.rx * k), dz = (c.z - BZ) / (HOLE.rz * k);
    return dx * dx + dz * dz < 1;
  }

  // Through the hole: well down into the throat of the shaft under the pit (deep enough that the
  // water's lift does not carry you straight back up), the Deep built round you first.
  descend() {
    const g = this.game, m = g.player.motor, pos = [BX, BY - 5.5, BZ];
    g.deep.settle(pos[0], pos[1], pos[2]);
    if (!g.world.zones.has(DEEP.shaft.zone)) return false;
    g.world.setCurrent(DEEP.shaft.zone);
    g.world.refreshColliders();
    g.player.teleport(pos, m.yaw, Math.min(m.pitch, -0.6));
    return true;
  }

  // Up out of the throat: back on the pit floor beside the hole, the Kursaal around you again.
  climbOut() {
    const g = this.game, m = g.player.motor;
    g.world.setCurrent('kursaal');
    g.world.refreshColliders();
    g.player.teleport([BX, BY + 0.05, BZ + HOLE.rz + 0.7], m.yaw, 0.2);
    return true;
  }

  _showStations(on) {
    const d = this.game.dive;
    for (const id of this.stations) { const pl = d && d.places.get(id); if (pl && pl.group) pl.group.visible = on; }
  }

  // The Book on its stand, once the deepest district is built (it is not yet: then this waits).
  _book() {
    const g = this.game, L = DEEP.lastFind, zone = g.world.zones.get(L.zone);
    if (!zone || !g.play) return;
    if (this.book && this.book.zone === zone) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.24), patchStandard(new THREE.MeshStandardMaterial({ color: 0x5a1e16, roughness: 0.7 })));
    mesh.position.set(L.x, L.y + 1.05, L.z); mesh.rotation.set(-0.35, 0, 0);
    mesh.visible = !this.flag(LAST);
    zone.group.add(mesh);
    if (!this.book) {
      g.play.thing({
        id: LAST, zone: L.zone, pos: [L.x, L.y + 1.1, L.z], radius: 0.4,
        prompt: () => (this.flag(LAST) ? null : { key: 'E', text: 'Take the Prompter’s Book' }),
        enabled: () => !this.flag(LAST),
        use: () => {
          this.set(LAST); this.set(BOOK_NOTE);
          if (this.book) this.book.mesh.visible = false;
          const n = DEEP_NOTES.find((x) => x.id === BOOK_NOTE);
          if (n && g.ui) g.ui.subtitle(n.text, 9);
        },
      });
    }
    this.book = { zone, mesh };
  }
}
