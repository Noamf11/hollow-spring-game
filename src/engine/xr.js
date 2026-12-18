// VR headsets (WebXR): the same game, seen through a headset and played with its two controllers.
//
// What changes in a headset, and why:
//   - The picture is drawn straight to the headset, once per eye, without the post effects
//     (post.js draws one flat picture; a headset needs two, 72 to 120 times a second). Tone mapping
//     and the exposure move into the materials instead: three.js applies them when it draws to the
//     headset. The exposure still follows the light, like the eye's: every half second a tiny
//     picture (32 x 16) is taken from the head and its average brightness read back two frames
//     later, when it is long done. The bloom's halo around lit lamps is drawn instead (_drawGlow).
//   - The body still walks, swims, climbs and collides as on a screen. The headset only says where
//     the head looks: the room's floor is laid at the body's feet, turned by the right stick.
//   - The screen's text (objective, place, what the trigger does, the air) is drawn on a small
//     panel that floats below the view and follows the head slowly.
//
// Controllers (the usual layout of Quest and most others):
//   left stick   walk (press it to sprint)        right stick  turn in 30 degree steps
//   right trigger  use (E)                       right grip   throw what you carry
//   A  jump / swim up (Space)                    B  crouch / dive (C)
//   left trigger  flashlight (F)                 the headset's own button leaves VR
//
// Hands (hand tracking, e.g. Quest with the controllers put down): the diver's gloves are drawn
// where the hands are, and pinches (thumb tip on a finger tip) stand in for the buttons:
//   left thumb + index   walk (or swim) where you look       right thumb + index   use (E)
//   left thumb + middle  jump / swim up (Space)              right thumb + middle  throw what you
//                                                            carry, else the flashlight (F)
//   thumb + ring finger  turn 30 degrees that way (left hand left, right hand right), or turn
//   with the body. Diving: look down and swim (the left pinch), as the body swims where it looks.
//
// Tests drive it with a headset emulator (tests/e2e/xr.js); the game never loads one itself.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { patchStandard } from './materials.js';

const SNAP = (30 * Math.PI) / 180;   // one turn of the right stick
const DEAD = 0.18;                   // stick travel ignored (sticks never rest exactly at 0)
const PROBE_EVERY = 0.5;             // seconds between exposure readings
// The glow around lit lamps, drawn in the headset in place of the screen's bloom (see _drawGlow):
// how wide the soft disc is (metres), how bright its middle (times the lamp's colour), and how
// many lamps can glow at once.
const GLOW = { size: 1.6, strength: 0.9, max: 256 };
const PANEL = { w: 1024, h: 320, metres: 0.84, dist: 1.25, drop: 0.42, follow: 2.5 };

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

// controller button -> the key it stands for (indices of the 'xr-standard' gamepad layout)
const BUTTONS = {
  right: { 0: 'KeyE', 4: 'Space', 5: 'KeyC' },
  left: { 0: 'KeyF', 3: 'ShiftLeft' },
};

// The joints of a WebXR hand in the order the browser lists them, and the bones drawn between
// them (each finger is a chain from the wrist to its tip).
const FINGER = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
export const JOINTS = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  ...['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].flatMap((f) => FINGER.map((j) => f + '-' + j))];
const CHAINS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8, 9], [0, 10, 11, 12, 13, 14], [0, 15, 16, 17, 18, 19], [0, 20, 21, 22, 23, 24]];
const BONES = CHAINS.flatMap((c) => c.slice(1).map((j, i) => [c[i], j]));
const THUMB = 4, INDEX = 9, MIDDLE = 14, RING = 19;
// thumb tip to finger tip (m): a pinch closes below `on` and opens again only above `off`, so a
// hand that trembles at the edge does not flicker between the two
const PINCH = { on: 0.018, off: 0.035 };
const pinched = (was, d) => (was ? d < PINCH.off : d < PINCH.on);
const newHand = () => ({ seen: false, pos: JOINTS.map(() => new THREE.Vector3()), rad: new Float32Array(JOINTS.length),
  index: false, middle: false, ring: false, _index: false, _middle: false, _ring: false });

export class XR {
  constructor(game) {
    this.game = game;
    this.session = null; this.base = null; this.target = null;
    this.supported = false; this.pending = false;
    this.yaw = 0;                    // the turn added by the right stick
    this.axes = { forward: 0, right: 0 };
    this.ev = 1;                     // exposure, from the brightness readings
    this._keys = new Set();          // keys a controller button holds down now
    this._snapReady = true; this._grip = false;
    this._probeT = 0;
    this._panelKey = ''; this.panel = null;
    this.hands = { left: newHand(), right: newHand() }; this.handMesh = null;
    const xr = typeof navigator !== 'undefined' ? navigator.xr : null;
    if (xr && xr.isSessionSupported) {
      xr.isSessionSupported('immersive-vr').then((ok) => { this.supported = !!ok; game.events.emit('xr', { supported: this.supported }); }, () => {});
    }
  }

  get active() { return !!this.session; }

  // Call from a click: browsers start a headset session only then. Resolves true once the
  // headset shows the game, false if it was refused.
  enter() {
    if (this.session || this.pending || !navigator.xr) return Promise.resolve(false);
    const g = this.game, r = g.renderer;
    this.pending = true;
    g.player.input.letGo = true;     // no pointer lock in a headset: losing it must not pause
    // asked for now, inside the click (the first await comes after)
    const asked = navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor', 'hand-tracking'] });
    return asked.then(async (s) => {
      r.xr.setReferenceSpaceType('local-floor');
      await r.xr.setSession(s);
      this.session = s; this.base = r.xr.getReferenceSpace();
      this.yaw = g.player.yaw; g.player.input.stick = this.axes;
      s.addEventListener('end', () => this._ended());
      if (g.dynres) g.dynres.setEnabled(false);   // the headset sets its own size
      this._buildPanel(); this._buildHands(); this._buildGlow();
      this.pending = false;
      g.events.emit('xr', { supported: true, active: true });
      return true;
    }).catch((e) => {
      this.pending = false; g.player.input.letGo = false;
      console.info('VR could not start:', e && e.message ? e.message : e);
      return false;
    });
  }

  exit() { if (this.session) this.session.end(); }

  _ended() {
    const g = this.game;
    for (const k of this._keys) g.player.input.key(k, false);
    this._keys.clear();
    this.session = null; this.base = null; this.target = null; this._drawn = false;
    g.player.input.letGo = false; g.player.input.stick = null;
    if (this.panel) { g.scene.remove(this.panel); this.panel.geometry.dispose(); this.panel.material.map.dispose(); this.panel.material.dispose(); this.panel = null; }
    if (this.handMesh) {
      for (const m of this.handMesh) { g.scene.remove(m); m.geometry.dispose(); }
      this.handMesh[0].material.dispose(); this.handMesh = null;
    }
    if (this.glow) { g.scene.remove(this.glow); this.glow.geometry.dispose(); this.glow.material.dispose(); this.glow = null; }
    this.hands = { left: newHand(), right: newHand() };
    if (g.dynres) g.dynres.setEnabled(g.settings.dynres !== false);
    g.camera.fov = g.settings.fov; g.resize();
    g.events.emit('xr', { supported: this.supported, active: false });
    if (g.started && !g.paused) g.pause(true);    // back on the screen: the pause menu, then a click to look
  }

  // At the start of each headset frame: three.js has just bound the headset's picture.
  frameStart() { this.target = this.game.renderer.getRenderTarget(); }

  // Before the player's update: the head's direction steers the body, the controllers press keys.
  update(dt) {
    const g = this.game, inp = g.player.input, m = g.player.motor;
    // where the head looked in the last frame drawn
    if (this._drawn) {
      g.renderer.xr.getCamera().getWorldDirection(_d);
      m.yaw = Math.atan2(-_d.x, -_d.z);
      m.pitch = Math.asin(THREE.MathUtils.clamp(_d.y, -1, 1));
    }
    const ax = this.axes; ax.forward = 0; ax.right = 0;
    const want = new Set();
    let throwNow = false;
    this._readHands();
    for (const src of this.session.inputSources) {
      const gp = src.gamepad; if (!gp || src.hand) continue;   // hands: their pinches, below
      const side = src.handedness === 'left' ? 'left' : 'right';
      const sx = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0, sy = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
      if (side === 'left') {
        if (Math.hypot(sx, sy) > DEAD) { ax.forward = -sy; ax.right = sx; }
      } else {
        // snap turn: once per push, again only after the stick came back to the middle
        if (this._snapReady && Math.abs(sx) > 0.6) { this.yaw -= Math.sign(sx) * SNAP; this._snapReady = false; }
        else if (Math.abs(sx) < 0.3) this._snapReady = true;
        const grip = !!(gp.buttons[1] && gp.buttons[1].pressed);
        if (grip && !this._grip) throwNow = true;
        this._grip = grip;
      }
      const map = BUTTONS[side];
      for (const i in map) if (gp.buttons[i] && gp.buttons[i].pressed) want.add(map[i]);
    }
    const L = this.hands.left, R = this.hands.right;
    if (L.index) { ax.forward = 1; ax.right = 0; }
    if (L.middle) want.add('Space');
    if (R.index) want.add('KeyE');
    if (R.middle && !R._middle) { if (g.play && g.play.carried) throwNow = true; else want.add('KeyF'); }
    R._middle = R.middle;
    // a turn per ring pinch, like one push of the right stick
    if (L.ring && !L._ring) this.yaw += SNAP;
    if (R.ring && !R._ring) this.yaw -= SNAP;
    L._ring = L.ring; R._ring = R.ring;
    // press and release through the same path as the keyboard (presses count once, holds hold)
    for (const k of want) if (!this._keys.has(k)) inp.key(k, true);
    for (const k of this._keys) if (!want.has(k)) inp.key(k, false);
    this._keys = want;
    if (throwNow && g.play && g.play.carried) g.play.throw();
    this._probeT += dt;
  }

  // Draws the frame to the headset.
  render(scene, camera) {
    const g = this.game, r = g.renderer;
    // lay the room's floor at the body's feet (the body's eye, less the standing eye height, so
    // crouching and swimming still lower the view), turned by the right stick
    _p.set(camera.position.x, camera.position.y - TUNING.player.eyeHeight, camera.position.z);
    _q.setFromAxisAngle(_up, this.yaw);
    _m.compose(_p, _q, _one).invert().decompose(_p, _q, _s);
    r.xr.setReferenceSpace(this.base.getOffsetReferenceSpace(new XRRigidTransform({ x: _p.x, y: _p.y, z: _p.z }, { x: _q.x, y: _q.y, z: _q.z, w: _q.w })));
    this._readProbe();
    if (this._probeT >= PROBE_EVERY && !(this.probe && this.probe.wait >= 0)) { this._probeT = 0; this._probe(scene); }
    this._updatePanel(g.dt || 1 / 72);
    this._drawHands();
    this._drawGlow();
    const tm = r.toneMapping, tme = r.toneMappingExposure, cs = r.outputColorSpace;
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = this.ev * (g.settings.exposure || 1);   // (the setting is already a multiplier)
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.xr.enabled = true;
    try { r.setRenderTarget(this.target); r.render(scene, camera); this._drawn = true; }
    finally { r.xr.enabled = false; r.toneMapping = tm; r.toneMappingExposure = tme; r.outputColorSpace = cs; }
  }

  // Where each tracked hand's joints are this frame (in the room laid at the body's feet, i.e. the
  // game's own coordinates) and which pinches it makes. A hand the headset lost is not drawn and
  // lets go of everything.
  _readHands() {
    const r = this.game.renderer, frame = r.xr.getFrame(), space = r.xr.getReferenceSpace();
    const H = this.hands; H.left.seen = H.right.seen = false;
    if (frame && space && frame.getJointPose) {
      for (const src of this.session.inputSources) {
        if (!src.hand) continue;
        const h = H[src.handedness === 'left' ? 'left' : 'right'];
        let all = true;
        for (let i = 0; i < JOINTS.length && all; i++) {
          const js = src.hand.get(JOINTS[i]), pose = js && frame.getJointPose(js, space);
          if (!pose) { all = false; break; }
          const t = pose.transform.position;
          h.pos[i].set(t.x, t.y, t.z); h.rad[i] = pose.radius || 0.008;
        }
        h.seen = all;
        if (!all) continue;
        h._index = pinched(h._index, h.pos[THUMB].distanceTo(h.pos[INDEX]));
        h.middle = pinched(h.middle, h.pos[THUMB].distanceTo(h.pos[MIDDLE]));
        h.ring = pinched(h.ring, h.pos[THUMB].distanceTo(h.pos[RING]));
        // some browsers also report the index pinch as the hand's select button
        const gp = src.gamepad;
        h.index = h._index || !!(gp && gp.buttons[0] && gp.buttons[0].pressed);
      }
    }
    for (const h of [H.left, H.right]) if (!h.seen) { h.index = h.middle = h.ring = h._index = false; }
  }

  // The gloves: a ball at every joint and a rod along every bone, both hands in two draw calls.
  _buildHands() {
    const g = this.game;
    // dark neoprene diving gloves (a standard material, so it is lit like everything else)
    const mat = patchStandard(new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.6, metalness: 0 }));
    const joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), mat, 2 * JOINTS.length);
    const bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), mat, 2 * BONES.length);
    for (const m of [joints, bones]) {
      m.name = 'xr.hands'; m.frustumCulled = false; m.visible = false;
      m.raycast = () => {};          // the aim must look past your own hands
      g.scene.add(m);
    }
    this.handMesh = [joints, bones];
  }

  _drawHands() {
    if (!this.handMesh) return;
    const [J, B] = this.handMesh;
    let any = false;
    ['left', 'right'].forEach((side, s) => {
      const h = this.hands[side];
      any = any || h.seen;
      for (let i = 0; i < JOINTS.length; i++) {
        if (h.seen) _m.compose(h.pos[i], _q.identity(), _s.setScalar(h.rad[i] * 1.1)); else _m.makeScale(0, 0, 0);
        J.setMatrixAt(s * JOINTS.length + i, _m);
      }
      for (let i = 0; i < BONES.length; i++) {
        const [a, b] = BONES[i];
        if (h.seen) {
          _d.subVectors(h.pos[b], h.pos[a]);
          const len = _d.length(), rr = Math.min(h.rad[a], h.rad[b]) * (a === 0 ? 1.25 : 0.95);   // the palm's rods thicker, so they close into a palm
          _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / (len || 1)));
          _p.addVectors(h.pos[a], h.pos[b]).multiplyScalar(0.5);
          _m.compose(_p, _q, _s.set(rr, len, rr));
        } else _m.makeScale(0, 0, 0);
        B.setMatrixAt(s * BONES.length + i, _m);
      }
    });
    J.instanceMatrix.needsUpdate = B.instanceMatrix.needsUpdate = true;
    J.visible = B.visible = any;
  }

  // The exposure, as the post effects work it out on a screen (key / average brightness, held
  // between evMin and evMax), from a tiny picture taken where the head looks. It is read back two
  // frames after it was drawn, when the chip has long finished it, so reading costs no wait.
  _probe(scene) {
    const g = this.game, r = g.renderer;
    if (!this.probe) {
      this.probe = { rt: new THREE.WebGLRenderTarget(32, 16, { type: THREE.FloatType, depthBuffer: true }), cam: new THREE.PerspectiveCamera(90, 2, 0.05, 60), buf: new Float32Array(32 * 16 * 4), wait: -1 };
    }
    const P = this.probe;
    r.xr.getCamera().matrixWorld.decompose(P.cam.position, P.cam.quaternion, _s);
    P.cam.updateMatrixWorld();
    const prev = r.getRenderTarget();
    r.setRenderTarget(P.rt); r.render(scene, P.cam); r.setRenderTarget(prev);
    P.wait = 2;
  }

  _readProbe() {
    const P = this.probe, r = this.game.renderer, fx = this.game.post.fx;
    if (!P || P.wait < 0 || --P.wait > 0) return;
    P.wait = -1;
    r.readRenderTargetPixels(P.rt, 0, 0, 32, 16, P.buf);
    let sum = 0, n = 0;
    for (let i = 0; i < P.buf.length; i += 4) {
      const l = 0.2126 * P.buf[i] + 0.7152 * P.buf[i + 1] + 0.0722 * P.buf[i + 2];
      if (Number.isFinite(l)) { sum += Math.log(Math.max(l, 1e-4)); n++; }
    }
    if (!n) return;
    const want = THREE.MathUtils.clamp(Math.pow(fx.key / Math.max(Math.exp(sum / n), 1e-4), fx.adapt), fx.evMin, fx.evMax);
    this.ev += (want - this.ev) * 0.45;   // eyes adapt over a second or two, not at once
  }

  // ---- the floating panel: the screen's words, where a headset can show them -----------------
  // Lamps glow in the headset too. On the screen the bloom pass gives every lit globe a soft halo;
  // the headset has no post effects (see the top), so the halos are drawn here instead: a soft disc
  // per lit lamp, all in ONE draw call, added on top of the picture. The disc sits at the globe's
  // middle and the globe's own front hides its centre, so it shows as a ring of light around the
  // glass, and a wall in between hides it like it would hide the lamp.
  _buildGlow() {
    const n = GLOW.max, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    // Our own small shader, not PointsMaterial: in the emulated headset PointsMaterial drew nothing
    // (the cause was not found), while this one does. The disc's size follows the eye's own
    // projection, its picture height and the distance. The soft edge is in the alpha, so the tone
    // mapping sees the lamp's colour and the disc only fades it.
    const mat = new THREE.ShaderMaterial({
      uniforms: { uSize: { value: GLOW.size }, uHalf: { value: 900 } },
      vertexShader: `attribute vec3 aColor; uniform float uSize, uHalf; varying vec3 vColor;
        void main() { vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(uSize * abs(projectionMatrix[1][1]) * uHalf / max(-mv.z, 0.05), 1000.0); }`,
      fragmentShader: `varying vec3 vColor;
        void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d); if (r2 > 1.0) discard;
          gl_FragColor = vec4(vColor, exp(-3.4 * sqrt(r2)) * (1.0 - r2));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glow = new THREE.Points(geo, mat);
    this.glow.name = 'xr.glow'; this.glow.frustumCulled = false; this.glow.renderOrder = 999;
    this.game.scene.add(this.glow);
  }

  _drawGlow() {
    const G = this.glow, lamps = this.game.lamps; if (!G || !lamps) return;
    const pos = G.geometry.attributes.position, col = G.geometry.attributes.aColor;
    // (half the height of one eye's picture, in pixels: the disc's size on screen depends on it)
    const eyes = this.game.renderer.xr.getCamera().cameras;
    if (eyes.length && eyes[0].viewport.w > 0) G.material.uniforms.uHalf.value = eyes[0].viewport.w / 2;
    let n = 0;
    for (const l of lamps.known) {
      if (n >= GLOW.max) break;
      const k = l.shown || 0;
      if (k < 0.01 || !l.mesh.parent || l.mesh.parent.visible === false) continue;
      pos.setXYZ(n, l.pos.x, l.pos.y, l.pos.z);
      // (the lamp's colour, leaning warm like its globe; a flickering lamp's halo flickers with it)
      col.setXYZ(n, (l.color.r * 0.5 + 0.5) * k * GLOW.strength, (l.color.g * 0.5 + 0.38) * k * GLOW.strength, (l.color.b * 0.5 + 0.21) * k * GLOW.strength);
      n++;
    }
    G.geometry.setDrawRange(0, n);
    if (n) { pos.needsUpdate = true; col.needsUpdate = true; }
    this.glowCount = n;
  }

  _buildPanel() {
    const c = document.createElement('canvas'); c.width = PANEL.w; c.height = PANEL.h;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.metres, (PANEL.metres * PANEL.h) / PANEL.w), mat);
    mesh.name = 'xr.panel'; mesh.renderOrder = 1000; mesh.frustumCulled = false;
    mesh.userData.lightmap = false;
    this.panel = mesh; this._panelCtx = c.getContext('2d'); this._panelYaw = null; this._panelKey = '';
    this.game.scene.add(mesh);
  }

  _panelText() {
    const hud = this.game.ui && this.game.ui.hud;
    if (!hud) return null;
    const obj = hud._obj ? [hud.objTitle.textContent, hud.objText.textContent] : null;
    // the screen says which key; the headset says which button
    const btn = this.hands.right.seen ? 'Pinch' : 'Trigger';    // with hands, the right thumb and index
    const prompt = hud._prompt ? hud._prompt.replace(/^E(\s)/, btn + '$1').replace(/^Hold E(\s)/, 'Hold ' + btn.toLowerCase() + '$1') : '';
    const toast = hud._toast ? hud._toast.parts.join('   ') : '';
    const sub = hud._sub ? hud._sub.text : '';
    const b = hud._breath();
    return { place: hud.placeText || '', obj, prompt, toast, sub, air: b.show ? b.value : -1 };
  }

  _updatePanel(dt) {
    const P = this.panel; if (!P) return;
    const t = this._panelText(); if (!t) return;
    const key = JSON.stringify([t.place, t.obj, t.prompt, t.toast, t.sub, t.air < 0 ? -1 : Math.round(t.air * 40)]);
    if (key !== this._panelKey) { this._panelKey = key; this._drawPanel(t); }
    // below the view, turning after the head slowly (reading it must not chase the eyes)
    const cam = this.game.renderer.xr.getCamera();
    cam.getWorldDirection(_d);
    const yaw = Math.atan2(-_d.x, -_d.z);
    if (this._panelYaw === null) this._panelYaw = yaw;
    let dy = yaw - this._panelYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this._panelYaw += dy * Math.min(1, dt * PANEL.follow);
    cam.matrixWorld.decompose(_p, _q, _s);
    P.position.set(_p.x - Math.sin(this._panelYaw) * PANEL.dist, _p.y - PANEL.drop, _p.z - Math.cos(this._panelYaw) * PANEL.dist);
    P.rotation.set(-0.3, this._panelYaw, 0, 'YXZ');
    P.visible = key !== JSON.stringify(['', null, '', '', '', -1]);
  }

  _drawPanel(t) {
    const x = this._panelCtx, W = PANEL.w, H = PANEL.h;
    x.clearRect(0, 0, W, H);
    const lines = [];
    if (t.place) lines.push(['36px Georgia, serif', '#f8efdc', t.place]);
    if (t.obj) { lines.push(['22px Georgia, serif', '#d9c7a0', t.obj[0].toUpperCase()]); lines.push(['28px Georgia, serif', '#f3ead7', t.obj[1]]); }
    if (t.sub) lines.push(['italic 26px Georgia, serif', '#f3ead7', t.sub]);
    if (t.toast) lines.push(['26px Georgia, serif', '#f3ead7', t.toast]);
    if (t.prompt) lines.push(['bold 28px Georgia, serif', '#ffffff', t.prompt]);
    if (!lines.length && t.air < 0) return;
    x.fillStyle = 'rgba(8, 10, 12, 0.55)';
    x.beginPath(); x.roundRect ? x.roundRect(8, 8, W - 16, H - 16, 18) : x.rect(8, 8, W - 16, H - 16); x.fill();
    let y = 54; x.textAlign = 'center';
    for (const [font, color, text] of lines.slice(0, 6)) { x.font = font; x.fillStyle = color; x.fillText(String(text).slice(0, 70), W / 2, y); y += 44; }
    if (t.air >= 0) {
      x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(W / 2 - 200, H - 40, 400, 10);
      x.fillStyle = t.air < 0.3 ? '#e0614a' : '#cfe7f0'; x.fillRect(W / 2 - 200, H - 40, 400 * t.air, 10);
    }
    this.panel.material.map.needsUpdate = true;
  }
}
