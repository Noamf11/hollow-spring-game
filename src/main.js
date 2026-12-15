// Hollow Spring: start-up and the main loop.
//
// The loop does the same two things about 60 times a second:
//   update(dt): move everything forward by dt seconds (player, water, lamps, clock)
//   render():   draw the picture
import * as THREE from 'three';
import { makeQuality } from './engine/quality.js';
import { buildTextures } from './engine/textures/library.js';
import { createMaterials, GU } from './engine/materials.js';
import { Environment } from './engine/env.js';
import { Post } from './engine/post.js';
import { HDRPresenter } from './engine/hdr.js';
import { RayTrace } from './engine/raytrace.js';
import { GI } from './engine/gi.js';
import { Lightmaps } from './engine/lightmaps.js';
import { EnvProbe } from './engine/envprobe.js';
import { warmUp } from './engine/warmup.js';
import { World } from './world/world.js';
import { buildGreatHall } from './world/zones/greatHall.js';
import { Deep } from './world/zones/deep.js';   // [deep] the drowned city under the Kursaal, streamed
import { installDebug } from './debug/debug.js';
import { Water } from './engine/water.js';
import { Dust } from './engine/dust.js';
import { Air } from './engine/air.js';
import { Lamps } from './engine/lamps.js';
import { Motion } from './engine/motion.js';
import { Play } from './play/play.js';
import { Dynamics } from './physics/dynamics.js';
import { playGreatHall } from './world/zones/greatHall.play.js';
import { Systems } from './play/systems.js';     // [systems] quests and journal (J), map (M), helper (Q)
import { Player } from './player/player.js';
import { Audio } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { FpsMeter } from './ui/fpsmeter.js';
import { DynRes } from './engine/dynres.js';
import { Net } from './net/net.js';      // [coop] playing together
import { Hiding } from './play/hide.js';              // [attendant]
import { Attendant } from './actors/attendant.js';   // [attendant]
import { Dive } from './play/dive.js';               // [dive] air, air stations, blackout, respawn
import { Hunt } from './actors/creature.js';         // [hunt] the scare director and the Understudy
import { storage } from './storage.js';
import { createEvents, nextFrame } from './util.js';
import { TUNING } from './tuning.js';

// Options can come from the address: ?q=high&w=960&h=540 (local testing) or #test (hosted page).
const params = new URLSearchParams(location.search);
const hash = location.hash.replace('#', '');
const TEST = params.has('test') || hash === 'test';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.events = createEvents();
    this.time = 0;
    this.test = TEST;
    this.testSave = TEST && params.get('save') === '1';   // testing: save and load the game as in play
    this.freeCam = TEST;
    if (params.has('gib')) this.giBounces = Number(params.get('gib'));   // testing: fewer light bounces = faster start
    this.lmWanted = params.get('lm') !== '0';   // testing: lm=0 ignores the baked light (live bounce light only)
    this.paused = false; this.started = false;
    // Player settings, remembered between visits. The address can override quality for testing.
    // raytrace: 'off' | 'still' | 'always' (see engine/raytrace.js); rtScale: its resolution;
    // rtAuto: true until the player picks a mode, and only then may the game switch it off by
    // itself on a computer that is too slow for it.
    this.settings = Object.assign({ quality: TEST ? 'low' : 'high', exposure: 1, lens: 1, fov: TUNING.player.fov, sensitivity: 1, volume: 0.8, music: 0.6, invertY: false, spooky: 'normal', headBob: 1, hdr: 'auto', hdrPeak: 4,
      raytrace: TEST ? 'off' : 'still', rtScale: 0.5, rtAuto: true, fpsMeter: false, dynres: true },
      TEST ? {} : storage.get('settings', {}));
    if (params.get('q')) this.settings.quality = params.get('q');
    // Until the player picks a ray tracing mode (rtAuto), it follows the quality: "when still" on
    // high and ultra, off on low and medium. Measured (tools/perf.js --rtframe): the first stop
    // copies the whole room (1.7 s in the great hall, 3.6 s in the Kursaal on our test machine),
    // and every later stop starts the traced picture over (0.3 s), then the graphics card traces
    // flat out while you stand. On an ordinary laptop that is a freeze at every pause.
    if (this.settings.rtAuto !== false && !TEST) this.settings.raytrace = ['low', 'medium'].includes(this.settings.quality) ? 'off' : 'still';
  }

  async init(progress) {
    const Q = (this.Q = makeQuality(this.settings.quality, params.has('gi') ? { gi: Number(params.get('gi')) } : {}));
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }));
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;        // we ask for one shadow update per frame ourselves
    renderer.toneMapping = THREE.NoToneMapping;   // tone mapping happens in our own final pass
    renderer.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 16 / 9, 0.08, 3000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.env = new Environment(this.scene, Q);
    this.post = new Post(renderer, Q);
    // HDR screen (hdr.js): brighter-than-white highlights where the browser and screen allow it.
    // ?hdr in the address forces the attempt on any screen (tests); quiet if it cannot work.
    this.hdr = null;
    if (this.settings.hdr !== 'off' && HDRPresenter.possible(params.has('hdr'))) {
      // WebGPU (the HDR picture) and WebGL (the game) share the browser's graphics process. If
      // the HDR side ever brings that process down, the game's picture is lost with it. Then the
      // game remembers that HDR failed on this machine and starts again without it, instead of
      // leaving a frozen screen. (Tests load no saved settings, so they only log it.)
      this.canvas.addEventListener('webglcontextlost', () => {
        if (!this.hdr) return;
        console.info('Hollow Spring: the picture was lost while HDR was on; starting again without HDR.');
        if (TEST) return;
        this.settings.hdr = 'off'; this.settings.hdrFailed = true;
        storage.set('settings', this.settings);
        location.reload();
      }, { once: true });
      try {
        this.hdr = await new HDRPresenter(this.canvas, { peak: this.settings.hdrPeak }).init();
        this.hdr.onStop = (why) => { this.post.fx.hdrPeak = 1; console.info('Hollow Spring: HDR screen off:', why); };
        this.post.fx.hdrPeak = this.hdr.peak;
      } catch (e) { this.hdr = null; console.info('Hollow Spring: HDR screen not available:', e.message); }
    }
    if (Q.hdrSky && !new URLSearchParams(location.search).has('nohdrsky')) {
      progress(0.03, 'Opening the sky');
      await this.env.useHDRSkies(renderer);
    }
    this.raytrace = new RayTrace(this);   // builds nothing until the traced view is first wanted

    progress(0.05, 'Painting tiles');
    const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
    const tex = await buildTextures(Q.tex, aniso, (p) => progress(0.05 + p * 0.55, 'Painting tiles'));
    this.tex = tex; this.mats = createMaterials(tex);

    progress(0.62, 'Raising the halls');
    await nextFrame();
    this.world = new World(this);
    this.gi = new GI(this); this.envProbe = new EnvProbe(this);
    this.water = new Water(this);
    this.air = new Air(this);            // the air you stir walking through it (dust, paper)
    this.dust = new Dust(this);          // specks that glow only inside sunbeams and the flashlight
    this.lamps = new Lamps(this);        // a fixed set of real lights, handed to the lamps that are on
    const hall = this.world.add(buildGreatHall(this.mats));
    this.gi.addZone(hall); this.water.addZone(hall); this.lamps.addZone(hall);
    this.motion = new Motion(this);      // cloth and hanging things (moved in the zone's wind)
    this.motion.addZone(hall);
    this.world.setCurrent('greatHall');
    this.deep = new Deep(this);          // [deep] builds nothing until the player goes down

    // The baked light (assets/lightmaps/<zone>/), if it was baked for this exact geometry.
    // Loaded before anything is drawn: it decides which light the shaders are built with.
    progress(0.7, 'Laying the light');
    this.lightmaps = new Lightmaps(this);
    await this.lightmaps.load([hall]);

    // Real physics for loose things (chairs, crates, bottles, balls). If the engine cannot start
    // on this page (it is WebAssembly; ?physics=0 switches it off for testing), the game goes on
    // with its simpler ball physics and the furniture stays where it stands.
    progress(0.75, 'Loosening the furniture');
    this.physics = new Dynamics(this);
    await this.physics.init({ disable: params.get('physics') === '0' });
    this.physics.addZone(hall);

    // Every system exists BEFORE the light is baked: the player's flashlight is a real light, and
    // adding a light after the bake would make three.js rebuild every shader; and a saved game
    // (lamps on, pool full) must be in place so the bounce light and reflections show it.
    // [systems] each one is a separate module with a fixed contract (see the top of each file)
    this.audio = new Audio(this);
    this.player = new Player(this);
    this.ui = new UI(this);
    this.fpsMeter = new FpsMeter(this);   // F3: frames a second, ms per frame, render scale
    this.dynres = new DynRes();           // fewer pixels while frames run long (Settings: Performance)
    this.dynres.enabled = this.settings.dynres !== false && !TEST;   // (tests need fixed picture sizes)
    // [/systems]

    // [coop] Playing together (src/net/): made before the zones' play files, which share their
    // world flags through it. Alone (no room) it only sets the flags, as before.
    this.net = new Net(this);
    // [/coop]
    // What you can do in each zone (valves, switches, tokens, balls), and the saved progress.
    this.play = new Play(this);
    // [systems] quests, journal, map and the helper robot; before the zones' things, which tell
    // the helper where it can be sent (see src/play/systems.js)
    this.systems = new Systems(this);
    // [/systems]
    // [attendant] places to hide, and the night watchman who walks the halls once a token is found
    this.hide = new Hiding(this);
    this.attendant = new Attendant(this);
    // [/attendant]
    // [dive] the tank and the air stations (zones register their stations), then the hunt
    this.dive = new Dive(this);
    this.hunt = new Hunt(this);
    // [/dive]
    this.play.addZone(hall, playGreatHall);
    // chairs, crates and floats placed by hand come to rest before the light is photographed
    this.physics.settle(1.5); this.play.syncAll();

    // Light the first zone: reflection photo, bounce light, then the photo again (now that the
    // room is lit by its own bounce light, the reflections should show that too).
    progress(0.8, 'Letting the light in');
    await nextFrame();
    // The sky's soft fill light: with baked light the sky is already in the pictures and in the
    // baked probes (so no fill); with live bounce light the probes see the sky (a little fill).
    const baked = this.lightmaps.active;
    this.env.fillScale = baked ? 0 : this.gi.enabled ? 0.12 : 1; this.env.apply(this.env.time);
    GU.uEnvDiffuse.value = baked || this.gi.enabled ? 0 : 1;
    this.env.update(0, new THREE.Vector3().fromArray(this.world.current.env.pos), 0);
    this.lamps.paintNow();               // saved lamps already lit when the light is photographed
    this.lightmaps.update(true);
    this.envProbe.capture(this.world.current);
    // (in slices, with pauses: a big zone's live bounce light takes many seconds to bake)
    await this.gi.bakeSpread('greatHall', { onProgress: (p) => progress(0.8 + 0.1 * p, 'Letting the light in') });
    this.gi.setActive(['greatHall']);
    this.envProbe.capture(this.world.current);
    this.lamps.forgetChanges();

    const start = this.world.current.spawns.start;
    this.player.teleport(start.pos, start.yaw, 0);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    // Every shader built, every texture on the graphics card and everything drawn once now,
    // behind the loading screen, instead of a freeze each time something is first seen (warmup.js).
    // (Tests skip it unless the address asks for it with warm=1: on a computer without a graphics
    // card it takes half a minute, and tests do not mind a stutter.)
    if (!TEST || params.get('warm') === '1') {
      progress(0.92, 'Warming up');
      this.timings = Object.assign(this.timings || {}, { warmup: await warmUp(this, (p) => progress(0.92 + 0.05 * p, 'Warming up')) });
    }
    // The ray tracer ("when still", the default) copies the whole room the first time the view
    // stands still: a freeze of a second or more in the middle of play. Done here instead.
    if (!TEST && this.settings.raytrace !== 'off') { progress(0.97, 'Preparing the ray tracer'); await this.raytrace.prepare(); }
    this.net.start();     // [coop] look for a room; it lights up later, if there is one
    progress(1, 'Ready');
  }

  // The places the title's "Choose a place" offers, in the order of the story; only those built.
  places() {
    const all = [
      { zone: 'town', label: 'The square' },
      { zone: 'greatHall', label: 'The Great Hall' },
      { zone: 'kursaal', label: 'The Kursaal' },
      { zone: 'deep.opera', label: 'The drowned city: the Opera' },
      { zone: 'deep.cabaret', label: 'The drowned city: the Cabaret' },
    ];
    const has = (n) => this.world.zones.has(n) || !!(this.deep && this.deep.streamer.entries.has(n));
    return all.filter((p) => has(p.zone));
  }

  // Put the player at a place's start: the zone's start spawn, else its 'arrival' (or first)
  // bookmark. A district of the Deep is built first and its neighbours settled, as if swum to.
  goTo(name) {
    let z = this.world.zones.get(name);
    if (!z && this.deep && this.deep.streamer.entries.has(name)) { this.deep.load(name); z = this.world.zones.get(name); }
    if (!z) return false;
    const s = z.spawns && z.spawns.start;
    const m = z.marks && (z.marks.arrival || Object.values(z.marks)[0]);
    let pos, yaw = 0;
    if (s) { pos = s.pos; yaw = s.yaw || 0; } else if (m) {
      pos = [m.pos[0], m.pos[1] - 1.5, m.pos[2]];   // a bookmark is where the eyes are
      yaw = Math.atan2(m.pos[0] - m.look[0], m.pos[2] - m.look[2]);
    } else return false;
    if (this.deep && name.startsWith('deep.')) this.deep.settle(pos[0], pos[1], pos[2]);
    this.world.setCurrent(name);
    if (this.world.refreshColliders) this.world.refreshColliders();
    this.freeCam = false;
    this.player.teleport(pos, yaw, 0);
    return true;
  }

  // Share of the screen's pixels really drawn: the quality's own scale, times what automatic
  // resolution (dynres.js) takes off while frames run long. Shown by the frame-rate meter.
  renderScale() { return this.Q.scale * (this.dynres ? this.dynres.scale : 1); }

  resize() {
    const Q = this.Q;
    const cssW = Number(params.get('w')) || window.innerWidth, cssH = Number(params.get('h')) || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, Q.maxDpr) * this.renderScale();
    const w = Math.max(64, Math.round(cssW * dpr)), h = Math.max(64, Math.round(cssH * dpr));
    this.renderer.setSize(w, h, false);
    this.post.resize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.dt = dt;
    if (this.net) this.net.update(dt);   // [coop] first: it reads the G and T presses the player's update clears
    if (!this.paused) {
      this.time += dt;
      GU.uTime.value = this.time;
      this.player.update(dt);   // every frame: it knows when someone else has the camera (see player.js)
      this.world.update(dt, this.time);
      this.play.update(dt);
      this.motion.update(dt);          // after the balls moved, before the lamps hand out their lights
      this.air.update(dt);
      this.hide.update(dt); this.attendant.update(dt);   // [attendant]
      this.dive.update(dt); this.hunt.update(dt);          // [dive] [hunt] after the player: they move the camera while you are held
      this.water.update(dt);
      this.lamps.update(dt);
      this.env.update(dt, this.camera.position, this.time);
      if (this.deep) this.deep.update(dt);   // [deep] after env: down there it puts the daylight out
      this.lightmaps.update();          // how strong the baked sun, sky and lamp light is right now
      this.gi.update();
    }
    this.audio.update(dt);
    this.ui.update(dt);
    if (this.systems) this.systems.update(dt);    // [systems] runs while paused too (the journal and map are pauses)
  }

  // Called by the title screen's Start button, inside the click (pointer lock and sound need that).
  start() {
    this.started = true; this.freeCam = false;
    this.player.enabled = true;
    try { this.audio.start(); } catch (e) { console.warn('sound could not start', e); }
    this.player.input.focus();
    this.player.input.lock();
    this.events.emit('start');
  }

  pause(on) {
    if (this.paused === on || !this.started) return;
    this.paused = on;
    if (on) this.player.input.unlock(); else this.player.input.lock();
    this.ui.pause(on);
    this.events.emit('pause', on);
  }

  // Settings from the menu. Quality needs a restart (it changes shaders and buffer sizes).
  applySettings(patch) {
    // the player chose a ray tracing mode: from now on it is theirs (no switching off by itself)
    if (patch && 'raytrace' in patch && !('rtAuto' in patch)) patch = Object.assign({}, patch, { rtAuto: false });
    Object.assign(this.settings, patch);
    storage.set('settings', this.settings);
    this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix();
    const fx = this.post.fx, k = this.settings.lens;
    fx.distort = 0.045 * k; fx.chroma = 0.0014 * k; fx.grain = 0.035 * k; fx.vignette = 0.42 * Math.min(1, 0.4 + k * 0.6);
    if (this.hdr && this.hdr.active) { this.hdr.peak = this.settings.hdrPeak; fx.hdrPeak = this.settings.hdrPeak; }
    this.audio.volume = this.settings.volume;
    if (this.dynres && this.dynres.setEnabled(this.settings.dynres !== false && !TEST) && this.post.w) this.resize();
    this.events.emit('settings', this.settings);
  }

  render() {
    const r = this.renderer;
    r.info.reset();
    r.shadowMap.needsUpdate = true;
    this.camera.updateMatrixWorld();
    this.dust.update();
    this.post.fx.exposure = this.settings.exposure; this.post.fx.key = 0.2 * this.env.exposure;
    this.mats.stained.uniforms.uGlow.value.copy(this.env.fill.color).multiplyScalar(0.6 + this.env.fill.intensity * 3);
    this.raytrace.frame(this.dt || 1 / 60);   // the traced view, when still (it sets post.overlay)
    this.post.render(this.scene, this.camera, { env: this.env, spot: this.player.flashlight ? this.player.flashlight.light : null, time: this.time, dt: this.dt || 1 / 60, hasWater: this.water.hasSurfaces });
    if (this.hdr && this.hdr.active) this.hdr.present();
  }

  run() {
    let last = performance.now();
    const tick = (now) => {
      if (this.fpsMeter) this.fpsMeter.frame(now - last);   // the real time between shown frames
      // Automatic resolution judges the same time. Not while the ray tracer works on a still view:
      // it slows frames on purpose then, and fewer pixels would only make its picture coarser.
      const rt = this.raytrace;
      if (this.dynres && !(rt && (rt.mix > 0 || rt.photo)) && this.dynres.push(now - last)) this.resize();
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.update(dt); this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

async function boot() {
  const bootEl = document.getElementById('boot'), fill = document.getElementById('boot-fill'), text = document.getElementById('boot-text');
  const game = new Game(document.getElementById('view'));
  const dbg = installDebug(game);
  try {
    await game.init((p, label) => { fill.style.width = Math.round(p * 100) + '%'; if (label) text.textContent = label; });
    game.applySettings({});
    game.update(1 / 60);
    // Start in the drowned city: add #deep (or ?start=deep) to the address. Until the story's
    // breach in the Kursaal pit leads down there, this is the way in.
    if (!TEST && (location.hash === '#deep' || params.get('start') === 'deep')) {
      try { game.goTo('deep.opera'); game.ui.place = 'deep.opera'; } catch (e) { console.warn('deep start failed', e); }
    }
    if (!TEST) { game.run(); game.ui.showTitle(); } else game.render();
    bootEl.classList.add('done');
    dbg.ready = true;
  } catch (err) {
    console.error(err);
    dbg.errors.push(String(err && err.stack || err));
    dbg.failed = true;
    bootEl.classList.add('error');
    text.textContent = 'Something went wrong while starting:\n' + (err && err.message || err);
  }
}
boot();
