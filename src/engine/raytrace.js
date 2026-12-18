// raytrace.js: the ray-traced view.
//
// When you stand still for a moment, the picture turns into a path-traced one: light really
// bounces from surface to surface (several times), shadows have true soft edges, mirrors and
// polished floors reflect what is really there, and the pool bends the light like water does.
// The moment the view moves (or something in the room changes), the normal drawn picture is back.
//
// How it works:
//   1. A copy of the room the path tracer understands (raytrace/scene.js): proxies of every
//      visible mesh, plain physical materials, blocks of water, the sun, the lamps that are on,
//      the flashlight, and a picture of the sky.
//   2. three-gpu-pathtracer (vendor/three-gpu-pathtracer) traces it: every frame a few more
//      rays per pixel are added to a running average ("samples"), in tiles, at a fraction of the
//      screen's resolution (Settings: Ray tracing resolution).
//   3. A small filter (RESOLVE below) smooths the noise of the first samples, guided by how far
//      away each pixel is, so it does not smear across edges.
//   4. post.js lays that picture over the drawn one (post.overlay) before exposure, bloom, tone
//      mapping and the film look, so both pictures get exactly the same treatment.
//
// Modes (Settings: Ray tracing): off; "When still" (the default); "Always" (also while moving:
// slow and noisy). Photo mode (P) freezes the player and traces at full resolution until P again.
//
// Nothing of this exists until it is first used: the library is loaded and the room copied the
// first time the picture is wanted. With ray tracing off it costs nothing.
//
// Debug (tests, screenshots): window.__game.raytrace({ samples }) traces the current view now.
import * as THREE from 'three';
import { RTScene, CHANGE, rippleNormalData } from './raytrace/scene.js';

const REST = 0.25;            // seconds the view and the room must be still before tracing starts
const FADE_SAMPLES = 12;      // samples per pixel before the traced picture fades in (with the filter)
const FADE_TIME = 0.5;        // seconds of the fade
const MAX_STILL = 1024;       // samples after which "When still" stops: the noise is gone by then
const MAX_PHOTO = 4096;
const PROBE_TIME = 1.0;       // seconds of tracing after which the speed is judged (see _judgeSpeed)
const SLOW = 6;               // seconds to the fade-in that count as too slow for this computer
const BOUNCES = 5;            // light bounces per path (diffuse and glossy)
const GLASS_BOUNCES = 8;      // extra passes through glass and water (a pool needs four: in, out, and back)
const SKY_SIZE = 512;         // the sky picture light is sampled from (width; height is half)
const BACKGROUND_SIZE = 1024; // the sky seen through the windows
const SKY_CAP = 4;            // the sky light is held to this many times its average (see _captureSky)

// Software renderers (no graphics card): far too slow to trace while playing.
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export class RayTrace {
  constructor(game) {
    this.game = game;
    this.state = 'idle';       // idle -> loading -> ready (or failed)
    this.mix = 0;              // how much of the traced picture is shown, 0..1
    this.photo = false;
    this.forced = null;        // { samples, scale } while the debug API holds the view
    this.still = 0;            // seconds the view and the room have been still
    this.dirty = true;         // the traced picture is of an older view: start again when still
    this.perFrame = 1;         // tiles traced per frame (adapted to the frame time)
    this._baseDt = 1 / 60;     // frame time without tracing
    this._cam = new Float64Array(32); this._camSet = false;
    this._structT = 0;
    this._probe = null;        // measuring the speed during the first second of tracing
    this.skyCapK = SKY_CAP;
    this.stats = { buildMs: 0, tris: 0, meshes: 0, materials: 0, textures: 0, lights: 0, restarts: 0, refits: 0, rebuilds: 0 };
    if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => this._key(e));
  }

  get samples() { return this.pt ? this.pt.samples : 0; }

  // ---- what is wanted right now --------------------------------------------------------------
  _want() {
    const g = this.game;
    if (this.forced) return 'forced';
    if (this.state === 'failed') return null;
    if (this.photo) return 'photo';
    const s = g.settings && g.settings.raytrace;
    if (!s || s === 'off') return null;
    if (!g.started || g.paused) return null;           // title screen and menus: the drawn picture
    if (g.post && g.post.fx.underwater > 0) return null;  // (the traced copy has no under-water look)
    return s === 'always' ? 'always' : 'still';
  }

  // P: photo mode. Only while playing (not in a menu, not while typing somewhere).
  // Enter, in photo mode: keep the picture as a file.
  _key(e) {
    if ((e.code !== 'KeyP' && e.code !== 'Enter') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, g = this.game;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!g.started || g.paused) return;
    if (e.code === 'Enter') { if (this.photo) this.savePhoto(); return; }
    this.setPhoto(!this.photo);
  }

  // Saving works where the page may download files: the GitHub copy, or a local one. The hosted
  // page runs in a sandboxed frame that allows no downloads, so there it is not offered.
  static canSave() {
    try { return typeof window !== 'undefined' && window.self === window.top && typeof document.createElement('a').download === 'string'; } catch (e) { return false; }
  }

  // The picture as it is on the screen (drawn once more, and read at once, before the browser
  // clears it), as a PNG named after the moment.
  savePhoto() {
    const g = this.game;
    if (!RayTrace.canSave() || !g.canvas || !g.canvas.toBlob) return false;
    g.render();
    const d = new Date(), two = (n) => String(n).padStart(2, '0');
    const name = `hollow-spring-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.png`;
    g.canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }, 'image/png');
    this.saved = name;
    return true;
  }

  setPhoto(on) {
    const p = this.game.player;
    if (on === this.photo) return;
    this.photo = on;
    if (on) { this._playerWas = p ? p.enabled : true; if (p) p.enabled = false; this.dirty = true; }
    else if (p) p.enabled = this._playerWas !== false;
    this.still = 0;
  }

  // ---- every frame (Game.render, before post.render) -------------------------------------------
  frame(dt = 1 / 60) {
    let want = this._want();
    if (!want) { this._hide(); this._baseDt += (dt - this._baseDt) * 0.05; return; }
    const moved = this._cameraMoved();
    // the debug view (render() below) lasts until the camera moves
    if (want === 'forced' && moved) { this.release(); want = this._want(); if (!want) return; }
    let world = 0;
    if (this.state === 'ready' && want !== 'forced') {
      world = this.rts.check();
      this._structT -= dt;
      if (this._structT <= 0) { this._structT = 0.5; if (this.rts.structureChanged()) world |= CHANGE.GEOMETRY; }
    }
    if (moved || world) { this.still = 0; this.dirty = true; } else this.still += dt;
    const rest = want === 'photo' || want === 'forced' ? 0 : REST;
    if (want !== 'always' && this.still < rest) { this._hide(); this._baseDt += (dt - this._baseDt) * 0.05; return; }
    if (this.state === 'idle') this.prepare();
    if (this.state !== 'ready') { this._status(want === 'photo' ? 'Photo · ray tracing · preparing' : 'Ray tracing · preparing'); return; }
    if (this.dirty) this._restart(want);
    this._trace(dt, want);
    this._show(dt, want);
  }

  // Did the camera move since the last frame? (Tiny steps of a view settling count as still.)
  _cameraMoved() {
    const c = this.game.camera, a = c.matrixWorld.elements, b = c.projectionMatrix.elements, s = this._cam;
    let moved = !this._camSet;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(a[i] - s[i]) > 2e-5) moved = true;
      if (Math.abs(b[i] - s[16 + i]) > 1e-6) moved = true;
    }
    if (moved) { for (let i = 0; i < 16; i++) { s[i] = a[i]; s[16 + i] = b[i]; } this._camSet = true; }
    return moved;
  }

  _hide() {
    this.mix = 0;
    if (this.game.post && this.game.post.overlay) this.game.post.overlay = null;
    this._status(null);
  }

  _status(text) {
    const hud = this.game.ui && this.game.ui.hud;
    if (hud && typeof hud.status === 'function') hud.status(text);
  }

  // ---- getting ready (once) ------------------------------------------------------------------
  // Loads the library, copies the room, builds the search tree and starts compiling the tracing
  // shader. The shader compiles in the background where the browser can (most can); the room
  // copy and the tree are built here, in one go (about a second for the whole hall).
  prepare() {
    if (this._ready) return this._ready;
    this.state = 'loading';
    const ready = (async () => {
      const g = this.game, r = g.renderer;
      const why = this.unsupported();
      if (why) { this._fail(why); return false; }
      // (photo mode and the debug view were asked for outright: they trace whatever the speed)
      if (this.isSoftware() && g.settings.rtAuto !== false && !this.forced && !this.photo) {
        this._autoOff('Ray tracing is off: this computer draws without a graphics card. Settings can turn it back on.');
        return false;
      }
      let lib;
      try { lib = await import('three-gpu-pathtracer'); } catch (e) { this._fail('the ray tracer could not be loaded (' + (e && e.message) + ')'); return false; }
      const t0 = performance.now();
      this.lib = lib;
      const pt = (this.pt = new lib.PathTracingRenderer(r));
      // Where the browser cannot compile shaders in the background, three.js says so in the
      // console every time it is asked to; there the shader simply compiles at its first use.
      if (!r.extensions.has('KHR_parallel_shader_compile')) pt.compileMaterial = () => Promise.resolve();
      // Without float blending the running average is kept by ping-ponging two pictures instead.
      pt.alpha = !r.extensions.get('EXT_float_blend');
      pt.tiles.set(2, 2);
      const m = pt.material;
      m.bounces = BOUNCES; m.transmissiveBounces = GLASS_BOUNCES;
      // Rough reflections of reflections are mostly noise: blur them a little (0 = exact).
      m.filterGlossyFactor = 0.5;
      m.environmentIntensity = 1; m.backgroundAlpha = 1;
      this._ripple = this._rippleTexture();
      this.rts = new RTScene(g, { rippleMap: this._ripple });
      g.scene.updateMatrixWorld();
      this.rts.build();
      this.gen = this._generator(lib);
      this._captureSky();
      this._upload(this._generate(), CHANGE.GEOMETRY | CHANGE.MATERIAL);
      this._lights();
      this._resolveSetup();
      this.stats.buildMs = Math.round(performance.now() - t0);
      this.stats.rebuilds++;
      this.state = 'ready'; this.dirty = true;
      return true;
    })().catch((e) => { this._fail(String(e && e.stack || e)); return false; });
    // A switch-off before the first wait (no graphics card) runs before this line: then nothing
    // was built and nothing is kept, so turning ray tracing back on in Settings prepares afresh.
    this._ready = this.state === 'idle' ? null : ready;
    return ready;
  }

  // Why this browser cannot trace, or null.
  unsupported() {
    const r = this.game.renderer;
    if (!r || !r.capabilities.isWebGL2) return 'WebGL 2 is needed';
    if (!r.extensions.get('EXT_color_buffer_float')) return 'this graphics card cannot draw into float pictures';
    return null;
  }

  isSoftware() {
    try {
      const gl = this.game.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return SOFTWARE.test(String(name));
    } catch (e) { return false; }
  }

  _fail(why) {
    this.state = 'failed'; this._hide();
    console.warn('Hollow Spring: ray tracing is not available: ' + why);
    if (!this._told && this.game.ui) { this._told = true; this.game.ui.toast('Ray tracing is not available here', 4); }
  }

  // Turns ray tracing off by itself, says so once, and remembers it (the player can turn it back
  // on in Settings, and then it stays on: rtAuto is false from then on).
  _autoOff(text) {
    const g = this.game;
    if (this.state === 'loading') { this.state = 'idle'; this._ready = null; }   // nothing was built
    this._hide();
    g.applySettings({ raytrace: 'off', rtAuto: false });
    if (g.ui) g.ui.toast(text, 6);
  }

  // ---- starting the picture over -------------------------------------------------------------
  _restart(want) {
    const g = this.game, pt = this.pt;
    g.scene.updateMatrixWorld();
    const ch = this.rts.sync();
    if (ch & (CHANGE.GEOMETRY | CHANGE.TRANSFORM | CHANGE.MATERIAL)) {
      // a new set of meshes: a new generator (nothing of the old merge can be reused anyway)
      if (ch & CHANGE.GEOMETRY) { this.gen = this._generator(this.lib); this.stats.rebuilds++; } else this.stats.refits++;
      this._upload(this._generate(), ch);
    }
    if (ch & CHANGE.SKY) this._captureSky();
    this._lights();
    const scale = want === 'photo' ? 1 : want === 'forced' ? this.forced.scale : this.scale();
    const w = Math.max(16, Math.round(g.post.w * scale)), h = Math.max(16, Math.round(g.post.h * scale));
    pt.setSize(w, h);
    // tiles of about 120 000 pixels: small enough that one fits in a frame next to the game
    const n = Math.max(1, Math.min(4, Math.round(Math.sqrt(w * h / 120000))));
    if (pt.tiles.x !== n) pt.tiles.set(n, n);
    g.camera.updateMatrixWorld();
    pt.setCamera(g.camera);
    pt.reset();
    if (this.resolveRT.width !== w || this.resolveRT.height !== h) this.resolveRT.setSize(w, h);
    this._resolved = -1;
    this.dirty = false; this.stats.restarts++;
    if (want !== 'always') this.mix = 0;
  }

  scale() {
    const s = Number(this.game.settings.rtScale);
    return Number.isFinite(s) ? Math.min(1, Math.max(0.25, s)) : 0.5;
  }

  // The merged geometry of the room. Its list of material groups is cleared first: the generator
  // adds one group per mesh on every call without removing the old ones, so after many refits
  // (things moving) the list would grow without end, and every update with it.
  _generate() {
    this.gen.geometry.clearGroups();
    return this.gen.generate();
  }

  // Hands the generator's result to the tracing shader (what three-gpu-pathtracer's own
  // WebGLPathTracer does; that class is not used because it is deprecated in this version and
  // says so in the console).
  _upload(res, ch) {
    const m = this.pt.material, r = this.game.renderer, geo = res.geometry;
    // The material table reads `iridescenceThicknessRange`, which three.js r187 renamed (reading
    // the old name prints a warning): give each traced material the old name as a plain value.
    for (const x of res.materials) if (x && !Object.prototype.hasOwnProperty.call(x, 'iridescenceThicknessRange')) {
      Object.defineProperty(x, 'iridescenceThicknessRange', { value: [x.iridescenceThicknessMinimum ?? 100, x.iridescenceThicknessMaximum ?? 400], writable: true, configurable: true });
    }
    if (res.bvhChanged) {
      m.bvh.updateFrom(res.bvh);
      m.attributesArray.updateFrom(geo.attributes.normal, geo.attributes.tangent, geo.attributes.uv, geo.attributes.color);
    }
    if (res.needsMaterialIndexUpdate) m.materialIndexAttribute.updateFrom(geo.attributes.materialIndex);
    if (res.needsMaterialIndexUpdate || ch & (CHANGE.MATERIAL | CHANGE.GEOMETRY)) {
      const textures = uniqueTextures(res.materials), size = Math.min(1024, (this.game.Q && this.game.Q.tex) || 512);
      m.textures.setTextures(r, textures, size, size);
      m.materials.updateFrom(res.materials, textures);
      this.stats.materials = new Set(res.materials).size; this.stats.textures = textures.length;
    }
    this.stats.tris = geo.index ? geo.index.count / 3 : 0;
    this.stats.meshes = this.rts.entries.length;
  }

  _lights() {
    const m = this.pt.material, lights = this.rts.makeLights(this.game.camera.position);
    m.lights.updateFrom(lights, []);
    if (!this._ies) { m.iesProfiles.setTextures(this.game.renderer, []); this._ies = true; }
    this.stats.lights = lights.length;
  }

  // ---- tracing ---------------------------------------------------------------------------------
  _trace(dt, want) {
    const pt = this.pt;
    const max = want === 'photo' ? MAX_PHOTO : want === 'forced' ? this.forced.samples : MAX_STILL;
    if (pt.samples >= max) return;
    // As much tracing per frame as keeps the game responsive: more while frames stay quick,
    // less when they slow down. Photo mode may take longer frames (nothing moves).
    const allowed = want === 'photo' ? 1 / 12 : Math.max(1 / 30, this._baseDt * 1.6);
    const tiles = pt.tiles.x * pt.tiles.y;
    if (dt > allowed) this.perFrame = Math.max(1, Math.floor(this.perFrame * 0.7));
    else if (dt < allowed * 0.8) this.perFrame = Math.min(tiles * 8, this.perFrame + 1);
    const before = pt.samples;
    for (let i = 0; i < this.perFrame && pt.samples < max; i++) { pt.update(); if (pt.isCompiling) break; }
    if (pt.samples !== before) this._judgeSpeed(dt, want);
    if (Math.floor(pt.samples) !== this._resolved && pt.samples >= 1) this._resolve();
  }

  // The first second of tracing tells how fast this computer is. If the picture would take more
  // than SLOW seconds to fade in, tracing goes off by itself (once; only while the player has
  // not chosen a mode in Settings).
  _judgeSpeed(dt, want) {
    const g = this.game;
    if (want !== 'still' && want !== 'always') return;
    if (this._judged || g.settings.rtAuto === false) return;
    const p = this._probe || (this._probe = { t: 0, s0: this.pt.samples });
    p.t += dt;
    if (p.t < PROBE_TIME) return;
    this._judged = true;
    const rate = (this.pt.samples - p.s0) / p.t;
    if (rate * SLOW < FADE_SAMPLES) this._autoOff('Ray tracing is off: this graphics card is too slow for it. Settings can turn it back on.');
  }

  _show(dt, want) {
    const g = this.game, pt = this.pt, s = Math.floor(pt.samples);
    const need = want === 'still' ? FADE_SAMPLES : 1;
    const ready = s >= need && this._resolved >= 1;
    if (want === 'still') this.mix = ready ? Math.min(1, this.mix + dt / FADE_TIME) : 0;
    else if (ready) this.mix = 1;
    g.post.overlay = this.mix > 0 ? { texture: this.resolveRT.texture, mix: this.mix } : null;
    const n = s === 1 ? '1 sample' : s + ' samples';
    this._status(want === 'photo' ? `Photo · ray tracing · ${n} · ${RayTrace.canSave() ? 'Enter saves · ' : ''}P to leave` : want === 'forced' ? null : `Ray tracing · ${n}`);
  }

  // ---- the sky ----------------------------------------------------------------------------------
  // The path tracer lights the room with a picture of the sky all around (the parts of the sky
  // that are brightest are sampled most). The game's sky is a shader on a big box (env.js); it is
  // photographed in six directions and unrolled into that picture. Twice: without the sun's disc
  // for the light (the sun is its own light, and a tiny very bright spot in the picture would
  // only add noise), and with it for what you see through the windows.
  // The ray tracer's search tree over every triangle. Its depth stays at the library's 40: the
  // graphics card walks it with a fixed-size stack, and a deeper tree could overflow that. In the
  // biggest scenes a few branches reach 40 (tiny details beside whole buildings) and end there
  // with a few triangles more per leaf: correct, a hair slower. That was printed as a warning on
  // every build; it is expected here, so it is not printed.
  _generator(lib) {
    const gen = new lib.PathTracingSceneGenerator(this.rts.root);
    gen.bvhOptions = { verbose: false };
    return gen;
  }

  _captureSky() {
    const g = this.game, r = g.renderer, sky = g.env && g.env.sky;
    if (!sky) return;
    if (!this._sky) {
      const scene = new THREE.Scene(), mesh = new THREE.Mesh(sky.geometry, sky.material);
      mesh.scale.setScalar(4000); mesh.frustumCulled = false; scene.add(mesh);
      const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
      const cam = new THREE.CubeCamera(1, 10000, cube);
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { tCube: { value: cube.texture } }, depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        // the path tracer's own layout of a sky picture (equirectUvToDirection in its shaders)
        fragmentShader: `uniform samplerCube tCube; varying vec2 vUv;
          void main() {
            float theta = (vUv.x - 0.5) * 6.28318530718, phi = (1.0 - vUv.y) * 3.14159265359;
            vec3 d = vec3(sin(phi) * cos(theta), cos(phi), sin(phi) * sin(theta));
            gl_FragColor = vec4(textureCube(tCube, d).rgb, 1.0);
          }`,
      }));
      quad.frustumCulled = false;
      const qs = new THREE.Scene(); qs.add(quad);
      const envRT = new THREE.WebGLRenderTarget(SKY_SIZE, SKY_SIZE / 2, { type: THREE.FloatType, depthBuffer: false, generateMipmaps: false });
      const bgRT = new THREE.WebGLRenderTarget(BACKGROUND_SIZE, BACKGROUND_SIZE / 2, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      bgRT.texture.wrapS = THREE.RepeatWrapping;
      this._sky = { scene, cam, qs, envRT, bgRT, ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), data: new Float32Array(SKY_SIZE * SKY_SIZE / 2 * 4) };
    }
    const S = this._sky, u = sky.material.uniforms, disc = u.showSunDisc.value;
    const prevTarget = r.getRenderTarget(), prevClear = r.autoClear;
    r.autoClear = true;
    try {
      u.showSunDisc.value = 0;
      S.cam.update(r, S.scene);
      r.setRenderTarget(S.envRT); r.render(S.qs, S.ortho);
      r.readRenderTargetPixels(S.envRT, 0, 0, SKY_SIZE, SKY_SIZE / 2, S.data);
      u.showSunDisc.value = 1;
      S.cam.update(r, S.scene);
      r.setRenderTarget(S.bgRT); r.render(S.qs, S.ortho);
    } finally {
      u.showSunDisc.value = disc;
      r.setRenderTarget(prevTarget); r.autoClear = prevClear;
    }
    // The glow around the sun is a hundred times brighter than the rest of the sky. Left as it
    // is, nearly every ray sent to look for sky light would go toward that small bright patch,
    // which inside the hall is mostly behind a wall: the open sky overhead would be found only by
    // luck, as bright specks. The sun's light is already its own light, so the glow is held to a
    // few times the sky's average (the light lost is a few percent).
    const d = S.data.slice(), cap = this.skyCap(d);
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      if (l > cap) { const k = cap / l; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    }
    const tex = new THREE.DataTexture(d, SKY_SIZE, SKY_SIZE / 2, THREE.RGBAFormat, THREE.FloatType);
    tex.flipY = false; tex.needsUpdate = true;
    const m = this.pt.material;
    m.envMapInfo.updateFrom(tex);
    tex.dispose();
    m.backgroundMap = S.bgRT.texture;
  }

  // SKY_CAP times the average brightness of the sky above the horizon.
  skyCap(d) {
    const W = SKY_SIZE, H = SKY_SIZE / 2;
    let sum = 0, wsum = 0;
    for (let y = H / 2; y < H; y++) {
      const w = Math.sin(Math.PI * (1 - (y + 0.5) / H));   // rows near the zenith cover less sky
      for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * w; wsum += w; }
    }
    return Math.max(1e-3, sum / Math.max(1e-6, wsum)) * this.skyCapK;
  }

  // ---- the ripples on traced water ---------------------------------------------------------------
  _rippleTexture() {
    const s = this.game.water && this.game.water.slopes;
    const img = s && s.image;
    const size = 256;
    const data = img && img.data ? rippleNormalData(img.data, img.width, size) : flatNormals(size);
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    t.name = 'rt-ripples'; t.needsUpdate = true;
    return t;
  }

  // ---- from the traced average to the picture ----------------------------------------------------
  // RESOLVE: a filter over the running average. Each pixel becomes a weighted mean of its
  // neighbours: weights fall with distance on screen, with difference in brightness (in stops:
  // noise is a matter of ratios) and with difference in depth (taken from the drawn picture of the
  // same view, so the filter stops at the edges of things). It is strong at a few samples and
  // fades away as the samples make the picture clean by themselves.
  _resolveSetup() {
    this.resolveRT = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this._rq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tPT: { value: null }, tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uSize: { value: new THREE.Vector2() },
        uSigma: { value: 1 }, uSpatial: { value: 2 }, uClamp: { value: 8 } },
      depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: RESOLVE,
    }));
    this._rq.frustumCulled = false;
    this._rs = new THREE.Scene(); this._rs.add(this._rq);
    this._ro = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  _resolve() {
    const g = this.game, r = g.renderer, u = this._rq.material.uniforms, pt = this.pt, n = Math.max(1, Math.floor(pt.samples));
    const T = g.post.targets;
    u.tPT.value = pt.target.texture;
    u.tDepth.value = T && T.scene ? T.scene.depthTexture : null;
    u.uProjInv.value.copy(g.camera.projectionMatrixInverse);
    u.uSize.value.set(pt.target.width, pt.target.height);
    // strong at first, weaker as the samples add up, but never quite gone: a room lit mostly by
    // light that has bounced (most rooms) stays grainy for hundreds of samples
    u.uSigma.value = Math.max(0.35, 1.6 / Math.pow(n, 0.25));             // in stops
    u.uSpatial.value = Math.max(0.9, 2.6 * Math.pow(16 / Math.max(16, n), 0.25));   // in pixels
    u.uClamp.value = 4 + n / 64;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.resolveRT); r.render(this._rs, this._ro);
    r.setRenderTarget(prev);
    this._resolved = n;
  }

  // ---- debug: trace the current view now ---------------------------------------------------------
  // Renders `samples` samples per pixel (scale = fraction of the screen resolution) and keeps the
  // view until the camera moves or raytrace(false) is called. Returns some numbers.
  async render({ samples = 64, scale = 0.5 } = {}) {
    const g = this.game;
    this.forced = { samples, scale };
    const ok = await this.prepare();
    if (!ok || this.state !== 'ready') { this.forced = null; return { ok: false, state: this.state }; }
    const t0 = performance.now();
    g.camera.updateMatrixWorld();
    this._cameraMoved();
    this._restart('forced');
    const pt = this.pt;
    let k = 0;
    while (pt.samples < samples) {
      pt.update();
      if (pt.isCompiling) { await new Promise((res) => setTimeout(res, 50)); continue; }
      // now and then, wait for the graphics card to catch up (one pixel read), so the queue of
      // work does not grow without end in a software renderer
      if (++k % 8 === 0) { r1(g.renderer, pt.target); await new Promise((res) => setTimeout(res, 0)); }
    }
    this._resolve();
    this.mix = 1; this.still = 1; this.dirty = false;
    g.post.overlay = { texture: this.resolveRT.texture, mix: 1 };
    return { ok: true, samples: pt.samples, ms: Math.round(performance.now() - t0), size: [pt.target.width, pt.target.height], ...this.stats };
  }

  release() { this.forced = null; this._hide(); }
}

const r1 = (renderer, target) => { const px = new Float32Array(4); renderer.readRenderTargetPixels(target, 0, 0, 1, 1, px); };

function flatNormals(size) {
  const d = new Uint8Array(size * size * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = 128; d[i + 1] = 128; d[i + 2] = 255; d[i + 3] = 255; }
  return d;
}

// The textures used by the traced materials, once per picture (and color space), in the order
// three-gpu-pathtracer expects (its getTextures: by uuid, newest first).
export function uniqueTextures(materials) {
  const seen = new Set(), out = [];
  for (const m of new Set(materials)) {
    for (const k in m) {
      const v = m[k];
      if (!v || !v.isTexture) continue;
      const h = v.source.uuid + ':' + v.colorSpace;
      if (seen.has(h)) continue;
      seen.add(h); out.push(v);
    }
  }
  return out.sort((a, b) => (a.uuid < b.uuid ? 1 : a.uuid > b.uuid ? -1 : 0));
}

const RESOLVE = /* glsl */ `
uniform sampler2D tPT, tDepth; uniform mat4 uProjInv; uniform vec2 uSize; uniform float uSigma, uSpatial, uClamp;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// one pixel of the running average; a rare broken one (negative, or not a number at all) would
// spread through the filter and the bloom after it, so it counts as black
vec3 px(ivec2 q) {
  vec3 c = texelFetch(tPT, q, 0).rgb;
  return all(greaterThanEqual(c, vec3(0.0))) && all(lessThan(c, vec3(65000.0))) ? c : vec3(0.0);
}
float viewZ(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return -v.z / v.w;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = ivec2(uSize) - 1;
  // a lone pixel far brighter than all around it is a "firefly" (a rare lucky path, such as
  // sunlight bounced off one bright patch): until enough samples have averaged it out, it is held
  // to a few times its neighbours' brightness
  float around = 0.0, mid = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    float l = lum(px(clamp(p + ivec2(x, y), ivec2(0), hi)));
    if (x != 0 || y != 0) around += l; else mid = l;
  }
  around /= 8.0;
  float cap = uClamp * around + 0.02;
  // what the pixel is compared with: the brightness of its little neighbourhood rather than its
  // own (a noisy pixel compared with itself would refuse every neighbour and stay noisy)
  float guide = log2((min(mid, cap) + 8.0 * around) / 9.0 + 1e-3);
  float z0 = viewZ((vec2(p) + 0.5) / uSize);
  vec3 sum = vec3(0.0); float ws = 0.0;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), hi);
    vec3 c = px(q);
    float l = lum(c);
    if (l > cap) { c *= cap / l; l = cap; }
    float dl = log2(l + 1e-3) - guide;
    float z = viewZ((vec2(q) + 0.5) / uSize);
    float w = exp(-float(x * x + y * y) / (2.0 * uSpatial * uSpatial))
            * exp(-dl * dl / (2.0 * uSigma * uSigma))
            * exp(-abs(z - z0) / (0.02 * z0 + 0.005));
    sum += c * w; ws += w;
  }
  gl_FragColor = vec4(max(sum / max(ws, 1e-6), 0.0), 1.0);
}`;
