// framestats.js: how fast the game really runs, from the time between frames the browser shows.
//
// Pure arithmetic (no three.js, no page), so Node can test it. The frame-rate meter (F3, see
// ui/fpsmeter.js) shows these numbers, so a player can tell us what their computer really does.
//
//   push(ms)   the time since the previous frame, in milliseconds
//   fps        frames shown in the last full second
//   avg        average milliseconds per frame over that second
//   worst      the longest frame of that second: a single stutter shows up here even when the
//              average looks fine
export class FrameStats {
  constructor(windowMs = 1000) {
    this.windowMs = windowMs;
    this.fps = 0; this.avg = 0; this.worst = 0;
    this._n = 0; this._sum = 0; this._max = 0;
  }

  // Returns true when a second has been completed (the shown numbers changed).
  push(ms) {
    if (!(ms > 0) || !Number.isFinite(ms)) return false;
    // A gap longer than a few seconds is not a frame: the tab was hidden or the computer slept.
    if (ms > 5000) { this._n = 0; this._sum = 0; this._max = 0; return false; }
    this._n++; this._sum += ms; this._max = Math.max(this._max, ms);
    if (this._sum < this.windowMs - 0.5) return false;   // (sixty frames of 1000/60 ms add up to a hair under 1000)
    this.fps = Math.round(this._n * 1000 / this._sum);
    this.avg = this._sum / this._n;
    this.worst = this._max;
    this._n = 0; this._sum = 0; this._max = 0;
    return true;
  }
}
