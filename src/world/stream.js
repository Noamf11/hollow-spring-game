// stream.js: zones that come and go with distance, built a slice at a time.
//
// A big world cannot be built all at once: the Deep under the Kursaal is half a kilometre across.
// So each part of it (a zone) is built only when the player comes near, and thrown away again
// when the player has gone far enough, for long enough. Building a district takes far longer than
// one frame, so a zone's builder is a generator function: it `yield`s between pieces (a row of
// boxes, a facade, the merging of one material), and the streamer runs it for a few milliseconds
// each frame, then lets the frame go on. The player never sees a stall; the zone simply appears,
// out in the dark where the water has not yet let the eye reach.
//
// No three.js in here (Node tests it, tests/unit/stream.test.js). What a zone IS (meshes, a
// collision tree) is the builder's business; the streamer only hands it over to `onLoad` and back
// to `onUnload`.
//
// CONTRACT
//   const s = new Streamer({ load, unload, linger, sliceMs, now })
//     load: start building within this many metres of a zone's area; unload: forget it beyond this
//     many metres, once it has stayed beyond for `linger` seconds; sliceMs: building time per frame;
//     now(): a clock in milliseconds (performance.now in the browser).
//   s.register(name, { area: {x0,x1,y0,y1,z0,z1}, build: () => generator returning the zone,
//                      onLoad(zone), onUnload(zone) })
//   s.update(x, y, z, dt)      decide what to load and unload, then build for up to sliceMs
//   s.loadNow(name)            build a zone to the end right now (tests, bookmarks); returns it
//   s.unloadNow(name)
//   s.state(name)              'none' | 'queued' | 'building' | 'loaded'
//   s.zone(name)               the built zone, or null
//   s.stats                    { sliceMs (this frame), maxSliceMs, slices, loads, unloads, log: [...] }
// Several zones may wait; the nearest is built first, one at a time (two half-built districts
// help nobody). A zone the player turns away from while it is being built is finished anyway: it
// is nearly always wanted again soon.

const dist = (b, x, y, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1), Math.max(b.z0 - z, 0, z - b.z1));

export class Streamer {
  constructor({ load = 55, unload = 85, linger = 6, sliceMs = 4, now = () => (globalThis.performance ? performance.now() : Date.now()) } = {}) {
    this.load = load; this.unload = unload; this.linger = linger; this.sliceMs = sliceMs; this.now = now;
    this.entries = new Map();
    this.job = null;            // { e, gen } the zone being built
    this.stats = { sliceMs: 0, maxSliceMs: 0, slices: 0, loads: 0, unloads: 0, log: [] };
    this.paused = false;        // true while the zones' shared things (materials) are not ready yet
  }

  register(name, { area, build, onLoad = null, onUnload = null }) {
    this.entries.set(name, { name, area, build, onLoad, onUnload, st: 'none', zone: null, away: 0, d: Infinity, buildMs: 0 });
    return this;
  }

  state(name) { const e = this.entries.get(name); return e ? e.st : 'none'; }
  zone(name) { const e = this.entries.get(name); return e && e.st === 'loaded' ? e.zone : null; }
  loaded() { return [...this.entries.values()].filter((e) => e.st === 'loaded').map((e) => e.name); }

  update(x, y, z, dt) {
    for (const e of this.entries.values()) {
      e.d = dist(e.area, x, y, z);
      if (e.st === 'none' && e.d < this.load) e.st = 'queued';
      else if (e.st === 'queued' && e.d > this.unload) e.st = 'none';
      else if (e.st === 'loaded') {
        e.away = e.d > this.unload ? e.away + dt : 0;
        if (e.away >= this.linger) this.unloadNow(e.name);
      }
    }
    this.stats.sliceMs = 0;
    if (this.paused) return;
    this._work();
  }

  // Build for up to sliceMs. A generator step that runs long is not cut short (it cannot be), so
  // builders keep their steps small: a few milliseconds each.
  _work() {
    const t0 = this.now();
    while (this.now() - t0 < this.sliceMs) {
      if (!this.job) {
        let best = null;
        for (const e of this.entries.values()) if (e.st === 'queued' && (!best || e.d < best.d)) best = e;
        if (!best) break;
        best.st = 'building'; best.buildMs = 0;
        this.job = { e: best, gen: best.build() };
      }
      const s0 = this.now();
      const r = this.job.gen.next();
      this.job.e.buildMs += this.now() - s0;
      this.stats.slices++;
      if (r.done) this._finish(this.job.e, r.value);
    }
    const ms = this.now() - t0;
    this.stats.sliceMs = ms; if (ms > this.stats.maxSliceMs) this.stats.maxSliceMs = ms;
  }

  _finish(e, zone) {
    this.job = null;
    e.zone = zone; e.st = 'loaded'; e.away = 0;
    this.stats.loads++; this.stats.log.push({ t: this.now(), what: 'load', zone: e.name, buildMs: Math.round(e.buildMs) });
    if (e.onLoad) e.onLoad(zone);
  }

  loadNow(name) {
    const e = this.entries.get(name);
    if (!e) throw new Error('no streamed zone ' + name);
    if (e.st === 'loaded') return e.zone;
    let gen;
    if (this.job && this.job.e === e) gen = this.job.gen;
    else { gen = e.build(); e.buildMs = 0; }
    e.st = 'building';
    const s0 = this.now();
    let r = gen.next();
    while (!r.done) r = gen.next();
    e.buildMs += this.now() - s0;
    if (this.job && this.job.e === e) this.job = null;
    this._finish(e, r.value);
    return e.zone;
  }

  unloadNow(name) {
    const e = this.entries.get(name);
    if (!e || e.st !== 'loaded') return false;
    const z = e.zone;
    e.zone = null; e.st = 'none'; e.away = 0;
    this.stats.unloads++; this.stats.log.push({ t: this.now(), what: 'unload', zone: name });
    if (e.onUnload) e.onUnload(z);
    return true;
  }
}
