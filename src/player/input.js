// Input: keyboard and mouse.
//
// Keys are read by their PLACE on the keyboard (KeyboardEvent.code), not by the letter printed on
// them, so WASD sits under the same fingers on a French or German keyboard too.
//   W A S D / arrows  move          Space   jump (swim up)        Shift  sprint
//   C / left Ctrl     crouch (dive) E       use / interact         F      flashlight
//   Esc               pause         mouse   look around
// (Ctrl works, but Ctrl+W closes the browser tab in most browsers, so C is the safer crouch.)
//
// Mouse look uses "pointer lock": the browser hides the cursor and reports raw movement. Some
// pages (for example a game embedded in another site) are not allowed to lock the pointer. Then we
// fall back to dragging: hold a mouse button and move the mouse to look.
//
// Tests and the debug console inject input through key(code, down) and mouse(dx, dy): the same
// path real events take.
//
// Input only counts while you are in control of the body (isControlling(), set by the player).
// While a debug camera or a cutscene has the camera, mouse movement and new key presses are
// dropped, not saved up: otherwise a whole cutscene's worth of mouse movement would turn the view
// at once when control comes back, and a Space pressed during it would make you jump. Keys held
// down still count as held (so a key you keep holding goes on working afterwards).

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Keys the game uses: the browser should not also scroll the page or move a focused button.
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'ControlLeft', 'KeyE', 'KeyF']);
// [coop] Tab is held for the list of who is here (src/net/): it must not move the focus to a button
GAME_KEYS.add('Tab');
// [/coop]

export class Input {
  constructor(game, element = game.canvas) {
    this.game = game;
    this.el = element;
    this.down = new Set();        // keys held now
    this.pressed = new Set();     // keys that went down since the last frame
    this.released = new Set();    // ...and up
    this.dx = 0; this.dy = 0;     // mouse movement since the last frame (pixels)
    this.locked = false;          // pointer lock active
    this.dragging = false;        // fallback: looking by dragging with a button held
    this.lockFailed = false;      // the last request for pointer lock was refused
    this.lockBlocked = false;     // ...and it will always be (sandboxed frame): never ask again
    this.lockFailures = 0;        // refusals in a row since the last time the lock worked
    this._lastTry = -Infinity;
    this._promised = true;        // the last request answered with a promise (modern browsers)
    this._wasLocked = false;
    this.letGo = false;           // the game let the mouse go on purpose (a talk): losing the lock is no pause
    this.stick = null;            // { forward, right } from a VR controller's stick, or null
    // Is the player steering the body right now? The player replaces this (see player.js).
    this.isControlling = () => true;
    this._axes = { forward: 0, right: 0 }; this._mouse = { dx: 0, dy: 0 };
    this._off = [];
    if (typeof window !== 'undefined' && typeof document !== 'undefined') this._listen();
  }

  // ---- what the game reads -------------------------------------------------------------
  held(...codes) { for (const c of codes) if (this.down.has(c)) return true; return false; }
  tapped(...codes) { for (const c of codes) if (this.pressed.has(c)) return true; return false; }
  // Movement keys as two numbers: forward (-1..1) and right (-1..1). The same object is reused
  // every frame (pass your own `out` to keep one).
  axes(out = this._axes) {
    out.forward = (this.held('KeyW', 'ArrowUp') ? 1 : 0) - (this.held('KeyS', 'ArrowDown') ? 1 : 0);
    out.right = (this.held('KeyD', 'ArrowRight') ? 1 : 0) - (this.held('KeyA', 'ArrowLeft') ? 1 : 0);
    // a headset controller's stick adds its own (src/engine/xr.js sets `stick` while in VR)
    const st = this.stick;
    if (st && this.isControlling()) { out.forward = Math.max(-1, Math.min(1, out.forward + st.forward)); out.right = Math.max(-1, Math.min(1, out.right + st.right)); }
    return out;
  }
  // Mouse movement since last frame, then forget it.
  takeMouse(out = this._mouse) { out.dx = this.dx; out.dy = this.dy; this.dx = 0; this.dy = 0; return out; }
  // Called by the player at the end of each frame: presses are only "new" for one frame.
  endFrame() { this.pressed.clear(); this.released.clear(); }
  // Forget everything that happened but was not used yet (presses, mouse movement); keys held
  // down stay held. Used when control of the body comes back.
  flush() { this.pressed.clear(); this.released.clear(); this.dx = 0; this.dy = 0; }
  clear() { this.down.clear(); this.flush(); this.dragging = false; }

  // ---- injection (real events and tests both come through here) --------------------------
  key(code, isDown) {
    if (isDown) { if (!this.down.has(code)) { this.down.add(code); if (this.isControlling()) this.pressed.add(code); } }
    else if (this.down.has(code)) { this.down.delete(code); this.released.add(code); }
  }
  mouse(dx, dy) { if (this.isControlling()) { this.dx += dx; this.dy += dy; } }

  // ---- pointer lock ------------------------------------------------------------------
  // Must be called from inside a click (browsers refuse otherwise). Never throws: if the lock is
  // refused (sandboxed frame, too soon after Esc, old browser), drag-to-look takes over.
  lock() {
    const el = this.el;
    if (!el || typeof el.requestPointerLock !== 'function' || this.locked || this.lockBlocked) return;
    if (this._sandboxed()) { this.lockBlocked = true; this.lockFailed = true; return; }
    this._lastTry = now();
    try {
      const p = el.requestPointerLock();
      this._promised = !!(p && typeof p.catch === 'function');
      if (this._promised) p.catch((e) => this._refused(e));
    } catch (e) { this._promised = true; this._refused(e); }
  }
  // A page inside a sandboxed frame without 'allow-pointer-lock' can never lock the pointer, and
  // the browser writes an error in the console every time it is asked. When we can see our own
  // frame (same site), look at its sandbox list before asking at all.
  _sandboxed() {
    try {
      const f = typeof window !== 'undefined' && window.frameElement;
      return !!(f && f.sandbox && f.sandbox.length > 0 && !f.sandbox.contains('allow-pointer-lock'));
    } catch (e) { return false; }
  }
  _refused(e) {
    this.lockFailed = true; this.lockFailures++;
    // Refused because of a sandbox (the reason says so): that will never change, stop asking.
    if (e && /sandbox/i.test(String(e.message || e))) this.lockBlocked = true;
  }
  // A click on the game while it runs unlocked asks for the lock again, but not if it was just
  // refused twice in a row (each refusal can put an error in the console), and at most once a
  // second. Resuming from the pause menu always asks (that is an explicit request).
  _autoRetry() { return !this.lockBlocked && this.lockFailures < 2 && now() - this._lastTry > 1000; }
  // Keyboard focus on the game (and so on its frame, when it is inside another page).
  focus() {
    // Browsers refuse (with a console error) to move focus into a frame outside a click or key press.
    if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.isActive) return;
    try { if (this.el && this.el.focus) this.el.focus({ preventScroll: true }); else if (typeof window !== 'undefined') window.focus(); } catch (e) { /* nothing to focus */ }
  }
  unlock() {
    try { if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch (e) { /* nothing to undo */ }
    this.dragging = false;
  }

  // ---- browser events -----------------------------------------------------------------
  _on(target, type, fn, opts) { target.addEventListener(type, fn, opts); this._off.push(() => target.removeEventListener(type, fn, opts)); }

  _active() { const g = this.game; return g.started && !g.paused; }

  _listen() {
    const g = this.game, el = this.el;
    const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
    this._on(window, 'keydown', (e) => {
      if (typing(e)) return;
      if (e.code === 'Escape') { if (this._active()) g.pause(true); return; }
      if (!this._active()) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.key(e.code, true);
    });
    // Key releases always count (even while paused), so no key can get stuck "down".
    this._on(window, 'keyup', (e) => { this.key(e.code, false); });
    // Switching to another window: let go of everything.
    this._on(window, 'blur', () => this.clear());

    this._on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      if (this.locked) { this.lockFailed = false; this.lockFailures = 0; this.dragging = false; this.dx = 0; this.dy = 0; }
      // Losing the lock while playing (Esc, alt-tab) means "I want to stop for a moment".
      if (this._wasLocked && !this.locked && this._active() && !this.letGo) g.pause(true);
      this._wasLocked = this.locked;
    });
    // (Browsers that answer with a promise also send this event; the promise already counted it.)
    this._on(document, 'pointerlockerror', () => { if (this._promised) this.lockFailed = true; else this._refused(null); });

    this._on(document, 'mousemove', (e) => {
      if (!this._active() || !this.isControlling()) return;
      if (!this.locked && !(this.dragging && e.buttons)) return;
      const mx = e.movementX || 0, my = e.movementY || 0;
      // Some browsers report one huge jump when the lock starts: ignore impossible movements.
      if (Math.abs(mx) > 500 || Math.abs(my) > 500) return;
      this.mouse(mx, my);
    });
    if (el) {
      this._on(el, 'mousedown', (e) => {
        // Give the game the keyboard. The preventDefault below (no text selection while dragging)
        // also cancels the browser's own "click moves the focus here", and when the game is shown
        // inside another page (a frame, as on the hosted page) the keys would then keep going to
        // that page: you could look around but never walk.
        this.focus();
        if (!this._active() || this.locked) return;
        // A click on the game while it is running but not locked: try again (we are inside a
        // click now, which is what browsers want), and meanwhile let the drag do the looking.
        this.dragging = true;
        if (this._autoRetry()) this.lock();
        e.preventDefault();
      });
      this._on(el, 'contextmenu', (e) => { if (this._active()) e.preventDefault(); });
    }
    this._on(window, 'mouseup', () => { this.dragging = false; });
  }

  dispose() { for (const f of this._off) f(); this._off = []; }
}
