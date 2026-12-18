// Hollow Spring: start-up and the main loop.
//
// The loop does the same two things about 60 times a second:
//   update(dt): move everything forward by dt seconds (player, water, lamps, clock)
//   render():   draw the picture
import * as THREE from 'three';
import { makeQuality, pickQuality, ORDER } from './engine/quality.js';
import { buildTextures } from './engine/textures/library.js';
import { createMaterials, GU } from './engine/materials.js';
import { syncSharedUniforms } from './engine/uniformsync.js';
import { Environment } from './engine/env.js';
import { Post } from './engine/post.js';
import { HDRPresenter } from './engine/hdr.js';
import { RayTrace } from './engine/raytrace.js';
import { XR } from './engine/xr.js';
import { GI } from './engine/gi.js';
import { Lightmaps } from './engine/lightmaps.js';
import { EnvProbe } from './engine/envprobe.js';
import { warmUp } from './engine/warmup.js';
import { World } from './world/world.js';
import { buildGreatHall } from './world/zones/greatHall.js';
import { buildKursaal } from './world/zones/kursaal.js';
import { frontMaterials } from './world/zones/kursaal.front.mats.js';
import { addKursaalMaterials } from './world/zones/kursaal.mats.js';
import { loadDressing } from './world/zones/kursaal.dress.js';
import { Deep } from './world/zones/deep.js';   // [deep] the drowned city under the Kursaal, streamed
import { DEEP_MODELS, deepPhotoMaterials } from './world/zones/deep.dress.js';
import { DeepStory } from './world/zones/deep.story.js';   // [story] the breach, the Deep's stations and story flags
import { Salvage } from './world/zones/finds.play.js';     // [story] the finds you take and the baskets that send them up
import { buildTown, wireTown } from './world/zones/town.js';       // [town] the square (docs/town.md)
import { townMaterials } from './world/zones/town.mats.js';
import { buildSkyline } from './world/zones/town.skyline.js';   // the rest of the town and the hills, seen from the square
import { loadSurface, photoMaterial, setPhotoSize } from './engine/textures/photo.js';
import { playTown } from './world/zones/town.play.js';
import { buildBaths } from './world/zones/baths.js';                 // [baths] the roofs and the entrance hall
import { buildBathsEntrance } from './world/zones/bathsEntrance.js';
import { bathsMaterials } from './world/zones/baths.mats.js';
import { playBaths } from './world/zones/baths.play.js';
import { playBathsEntrance } from './world/zones/bathsEntrance.play.js';
                                                                       // [/baths]
import { installDebug } from './debug/debug.js';
import { Water } from './engine/water.js';
import { Dust } from './engine/dust.js';
import { Air } from './engine/air.js';
import { Lamps } from './engine/lamps.js';
import { Motion } from './engine/motion.js';
import { Play } from './play/play.js';
import { Dynamics } from './physics/dynamics.js';
import { playGreatHall } from './world/zones/greatHall.play.js';
import { playKursaal } from './world/zones/kursaal.play.js';
// [P2 street] Rue Tiède and the front of the Hôtel des Cures (until the town loader builds the P2 zones)
import { buildStreet } from './world/zones/street.js';
import { CAR_MODELS } from './world/zones/street.cars.js';
import { streetMaterials } from './world/zones/street.mats.js';
import { playStreet } from './world/zones/street.play.js';
import { prepareWear } from './world/kit/wear.js';
import * as print from './world/kit/print.js';
import { T as TOWN } from './world/zones/town.layout.js';
import { buildHotel, HOTEL_MODELS } from './world/zones/hotel.js';
import { playHotel } from './world/zones/hotel.play.js';
import { loadModels } from './world/kit/models.js';
// [/P2 street]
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

// The name of this computer's graphics chip, as the browser reports it ('' if it will not say).
// Asked on a throwaway canvas, before the game's own is set up, because the quality preset
// decides how that one is made.
function gpuName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();   // give the context back at once
    return String(name || '');
  } catch (e) { return ''; }
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.events = createEvents();
    this.time = 0;
    this.test = TEST;
    this.freeCam = TEST;
    this.keepSave = TEST && params.has('save');   // testing: save and load progress even in test mode
    if (params.has('gib')) this.giBounces = Number(params.get('gib'));   // testing: fewer light bounces = faster start
    this.lmWanted = params.get('lm') !== '0';   // testing: lm=0 ignores the baked light (live bounce light only)
    this.paused = false; this.started = false;
    // Player settings, remembered between visits. The address can override quality for testing.
    // raytrace: 'off' | 'still' | 'always' (see engine/raytrace.js); rtScale: its resolution;
    // rtAuto: true until the player picks a mode, and only then may the game switch it off by
    // itself on a computer that is too slow for it.
    this.settings = Object.assign({ quality: TEST ? 'low' : 'high', exposure: 1, lens: 1, fov: TUNING.player.fov, sensitivity: 1, volume: 0.8, music: 0.6, invertY: false, spooky: 'normal', headBob: 1, hdr: 'auto', hdrPeak: 4, aa: 'auto', sharp: 0.3, motionBlur: 0.5, shafts: true, reflections: true,
      raytrace: 'off', rtScale: 0.5, rtAuto: true, qAuto: true, fpsMeter: false, dynres: true },
      TEST ? {} : storage.get('settings', {}));
    // Until the player picks a quality in Settings (qAuto), it follows this computer's graphics
    // chip: every screen pixel on a strong one, a lighter preset on a weak one (quality.js).
    if (params.get('q')) this.settings.quality = params.get('q');
    else if (this.settings.qAuto !== false && !TEST) this.settings.quality = pickQuality(gpuName());
    // Ray tracing stays off until the player picks it in Settings (rtAuto = not picked yet). It was
    // "when still" on high and ultra, but its picture is traced at half size and few samples, so
    // standing still swapped the sharp, baked view for a smeared, grainy one (seen on an M5 Pro,
    // 15 Dec 2026). It is also costly: the first stop copies the whole room (1.7 s in the great
    // hall, 3.6 s in the Kursaal on our test machine). It stays as a choice for photographs.
    if (this.settings.rtAuto !== false && !TEST) this.settings.raytrace = 'off';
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
    // the shared uniform arrays go to each shader once per change, not on every material switch
    syncSharedUniforms(renderer, [GU.uPoolA, GU.uPoolB, GU.uStainP, GU.uStainU, GU.uStainV, GU.uStainS, GU.uStainRegion,
      GU.uLmW, GU.uLmBase, GU.uLmN, GU.uTideA, GU.uTideB]);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 16 / 9, 0.08, 3000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.env = new Environment(this.scene, Q);
    this.post = new Post(renderer, Q);
    // HDR screen (hdr.js): brighter-than-white highlights where the browser and screen allow it.
    // ?hdr in the address forces the attempt on any screen (tests); quiet if it cannot work.
    this.hdr = null;
    // A graphics driver can drop the picture at any time (a driver update or reset, a laptop
    // changing chips, too little video memory). Then the game keeps the player's place, says
    // what happened and starts again; a second loss within minutes also lowers the quality one
    // step, since running out of video memory is the usual cause. (With HDR on, the handler
    // below takes over: it turns HDR off instead.)
    this.canvas.addEventListener('webglcontextlost', (e) => {
      if (this.hdr) return;
      e.preventDefault();
      this.lostPicture();
    });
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

    setPhotoSize(Q.photo);   // the photographed surfaces' size on this preset (quality.js photo)
    progress(0.05, 'Painting tiles');
    const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
    const tex = await buildTextures(Q.tex, aniso, (p) => progress(0.05 + p * 0.55, 'Painting tiles'));
    this.tex = tex; this.mats = createMaterials(tex);
    // The Kursaal is built of photographed surfaces (CC0, assets/surfaces): loaded from our own files.
    progress(0.6, 'Unrolling the velvet');
    await addKursaalMaterials(this.mats, { anisotropy: aniso });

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
    // The Kursaal (docs/kursaal.md), one of the places "Choose a place" offers. Its photographed surfaces are fetched
    // first, so its first picture and its bounce light already show them. (The great hall stays
    // loaded: a new game starts there.)
    progress(0.7, 'Opening the Kursaal');
    await frontMaterials(this.mats, { aniso });
    // and what was left behind in it (printed matter, CC0 models): before building, for the same reason
    await loadDressing({ quality: Q.name, anisotropy: aniso });
    const t0 = performance.now();
    const kursaal = this.world.add(buildKursaal(this.mats, { detail: Q.detail })); this.gi.addZone(kursaal); this.water.addZone(kursaal); this.lamps.addZone(kursaal);
    this.timings = { kursaalBuild: Math.round(performance.now() - t0) };
    // [town] The square between the Kursaal and the Great Hall (docs/town.md). Outdoors the zones
    // touch, so the player walks from one into the next: each zone says where its ground is (area
    // boxes) and which neighbours it draws (see town.js wireTown and world.js follow).
    progress(0.72, 'Paving the square');
    await townMaterials(this.mats, { anisotropy: aniso, quality: Q.name });
    // [deep] The drowned city's floor: photographed mud (CC0) in place of the drawn concrete it
    // started with, which read as pale poured cement. Before the Deep's districts are built.
    { const sb = await loadSurface('seabed', { anisotropy: aniso }).catch(() => null);
      if (sb) this.mats.silt = photoMaterial('silt', sb, { color: 0x5c5546, macro: 0.9, normalScale: 1.6 }); }
    const t2 = performance.now();
    // the real cars (models made from photographs): the company's van on the square, the street's cars
    await loadModels(CAR_MODELS, { anisotropy: aniso }).catch((e) => console.warn('cars:', e.message));
    const town = this.world.add(await buildTown(this.mats)); this.gi.addZone(town); this.water.addZone(town); this.lamps.addZone(town);
    // far away and not part of any zone: no bake, no bounce light, no colliders (nobody can reach it)
    this.skyline = buildSkyline(); this.scene.add(this.skyline.group);
    this.timings.townBuild = Math.round(performance.now() - t2);
    // [/town]
    // [baths] The baths (docs/town.md): their roofs (the rooftop route), and the entrance hall
    // between Rue Tiède and the Great Hall's open south door. The Great Hall now opens onto it.
    await bathsMaterials(this.mats, { aniso });
    const baths = this.world.add(buildBaths(this.mats)), bathsEntrance = this.world.add(buildBathsEntrance(this.mats));
    for (const z of [baths, bathsEntrance]) { this.gi.addZone(z); this.water.addZone(z); this.lamps.addZone(z); }
    // [/baths]
    // [P2 street] Rue Tiède (docs/town.md section 5), built here until the town loader builds the
    // P2 zones together; its printed signs and wear need the print atlas and the wear sheet first.
    progress(0.71, 'Paving the street');
    await streetMaterials(this.mats, { aniso });
    await prepareWear(this.mats, { anisotropy: aniso });
    await print.load({ quality: this.settings.quality, anisotropy: aniso });
    const street = this.world.add(buildStreet(this.mats)); this.gi.addZone(street); this.water.addZone(street); this.lamps.addZone(street);
    // the Hôtel des Cures behind it (docs/town.md section 6), its furniture from assets/models
    await loadModels(HOTEL_MODELS, { anisotropy: aniso }).catch((e) => console.warn('hotel furniture:', e.message));
    const hotel = this.world.add(buildHotel(this.mats)); this.gi.addZone(hotel); this.water.addZone(hotel); this.lamps.addZone(hotel);
    wireTown(this.world);   // [town] areas and neighbours of every outdoor zone, once all are added
    // [/P2 street]
    // cloth and hanging things, moved in each zone's wind (src/engine/motion.js, docs/motion.md)
    this.motion = new Motion(this);
    this.motion.addZone(hall); this.motion.addZone(kursaal);
    this.world.setCurrent('greatHall');
    // [deep] the things left lying in the drowned city (its dressing, deep.dress.js), then the Deep,
    // which builds nothing until the player goes down
    await loadModels(DEEP_MODELS, { anisotropy: aniso }).catch((e) => console.warn('deep models:', e.message));
    await deepPhotoMaterials(this.mats, { anisotropy: aniso });   // its buildings' photographed surfaces
    this.deep = new Deep(this);

    // The baked light (assets/lightmaps/<zone>/), if it was baked for this exact geometry.
    // Loaded before anything is drawn: it decides which light the shaders are built with.
    progress(0.7, 'Laying the light');
    this.lightmaps = new Lightmaps(this);
    await this.lightmaps.load([hall, kursaal, town, baths, bathsEntrance, street, hotel]);

    // Real physics for loose things (chairs, crates, bottles, balls). If the engine cannot start
    // on this page (it is WebAssembly; ?physics=0 switches it off for testing), the game goes on
    // with its simpler ball physics and the furniture stays where it stands.
    progress(0.75, 'Loosening the furniture');
    this.physics = new Dynamics(this);
    await this.physics.init({ disable: params.get('physics') === '0' });
    this.physics.addZone(hall);
    this.physics.addZone(kursaal);       // the fuse, and whatever else in the Kursaal is loose
    this.physics.addZone(town);     // [town]
    this.physics.addZone(street); this.physics.addZone(hotel);   // [P2 street]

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
    this.xr = new XR(this);               // VR headsets, when the browser has one (src/engine/xr.js)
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
    this.play.addZone(kursaal, playKursaal);   // the fuse, the work lights, the curtain winch, the organ
    this.play.addZone(town, playTown);     // [town]
    this.play.addZone(baths, playBaths); this.play.addZone(bathsEntrance, playBathsEntrance);   // [baths]
    this.play.addZone(street, playStreet); this.play.addZone(hotel, playHotel);   // [P2 street]
    this.deepStory = new DeepStory(this);   // [story] after the zones: the Deep's stations, the Book, the way through the breach
    this.salvage = new Salvage(this);       // [story] the finds lying in every place, and the salvage baskets
    // chairs, crates and floats placed by hand come to rest before the light is photographed
    this.physics.settle(1.5); this.play.syncAll();

    // Light the first zone: reflection photo, bounce light, then the photo again (now that the
    // room is lit by its own bounce light, the reflections should show that too).
    progress(0.8, 'Letting the light in');
    await nextFrame();
    // The sky's soft fill light: with baked light the sky is already in the pictures and in the
    // baked probes (so no fill); with live bounce light the probes see the sky (a little fill).
    this.skyFill();
    this.env.update(0, new THREE.Vector3().fromArray(this.world.current.env.pos), 0);
    this.lamps.paintNow();               // saved lamps already lit when the light is photographed
    this.lightmaps.update(true);
    const first = this.world.current.name, t1 = performance.now();
    this.envProbe.capture(this.world.current);
    // (in slices, with pauses: a big zone's live bounce light takes many seconds to bake)
    await this.gi.bakeSpread(first, { onProgress: (p) => progress(0.8 + 0.1 * p, 'Letting the light in') });
    this.gi.setActive([first]);
    this.envProbe.capture(this.world.current);
    this.lamps.forgetChanges();
    this.timings.firstLight = Math.round(performance.now() - t1);
    // From now on, entering another zone (through a door, or a bookmark) lights it properly.
    this.events.on('zone', (z) => this.relight(z));

    const start = this.world.current.spawns.start;
    this.player.teleport(start.pos, start.yaw, 0);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    // Every shader built, every texture on the graphics card and everything drawn once now,
    // behind the loading screen, instead of a freeze each time something is first seen (warmup.js).
    // (Tests skip it unless the address asks for it with warm=1: on a computer without a graphics
    // card it takes half a minute, and tests do not mind a stutter.)
    // the shape-only stand-ins for the shadow maps, for every zone now rather than on first sight
    { const t0 = performance.now(); this.world.cells.prepare(); this.timings = Object.assign(this.timings || {}, { shadowChunks: Math.round(performance.now() - t0) }); }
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

  // A zone the camera has just moved into: the first time, bake its bounce light (behind whatever
  // the screen shows; it takes a moment), then light the scene with its probe grid and take its
  // reflection photo, so shiny floors and mirrors show this room and not the last one.
  // With bounce light off (?gi=0: tests and pictures only) a zone without baked light has nothing
  // but the sun, so there the sky's fill comes back whole; a baked zone keeps none.
  skyFill() {
    const lit = this.lightmaps.zones.has(this.world.current.name);
    const f = this.gi.enabled ? (this.lightmaps.active ? 0 : 0.12) : lit ? 0 : 1;
    if (f !== this.env.fillScale) { this.env.fillScale = f; this.env.apply(this.env.time); }
    GU.uEnvDiffuse.value = this.gi.enabled || lit ? 0 : 1;
  }

  relight(zone) {
    const e = this.gi.grids.get(zone.name);
    if (e && !e.baked) this.gi.bakeNow(zone.name);
    this.gi.setActive([zone.name, ...zone.neighbors]);
    this.lamps.paintNow();
    this.skyFill();            // (the reflection photo must be taken with this zone's light, not the last one's)
    // ...and with the sun's shadows of this room: its shadow camera follows the player, and has not
    // moved here yet, so without this the whole room is photographed as if the sun lit all of it
    if (zone.env) this.env.update(0, new THREE.Vector3().fromArray(zone.env.pos), 0);
    this.envProbe.capture(zone);
  }

  // The places the title's "Choose a place" offers (?places=1, for testing), in the order of the
  // story; only those built.
  places() {
    const all = [
      { zone: 'town', label: 'The square' },
      { zone: 'greatHall', label: 'The Great Hall' },
      { zone: 'kursaal', label: 'The Kursaal' },
      { zone: 'deep.opera', label: 'The drowned city: the Opera' },
      { zone: 'deep.cabaret', label: 'The drowned city: the Cabaret' },
      { zone: 'deep.marionette', label: 'The drowned city: the Marionette Quarter' },
      { zone: 'deep.crossing', label: 'The drowned city: the Crossing' },
      { zone: 'deep.variety', label: 'The drowned city: the Variety Theatre' },
      { zone: 'deep.rock', label: 'The drowned city: the Rock Stage' },
      { zone: 'deep.circus', label: 'The drowned city: the Big Top' },
      { zone: 'deep.cliffs', label: 'The drowned city: the Backdrop Cliffs' },
    ];
    const has = (n) => this.world.zones.has(n) || !!(this.deep && this.deep.streamer.entries.has(n));
    return all.filter((p) => has(p.zone));
  }

  // Put the player at a place's start: the zone's start spawn, else its 'arrival' (or first)
  // bookmark. A district of the Deep is built first and its neighbours settled, as if swum to.
  // spawn: one of the zone's spawns by name, or { pos, yaw } (the story's checkpoint: src/play/story.js).
  goTo(name, spawn = 'start') {
    let z = this.world.zones.get(name);
    if (!z && this.deep && this.deep.streamer.entries.has(name)) { this.deep.load(name); z = this.world.zones.get(name); }
    if (!z) return false;
    const s = spawn && typeof spawn === 'object' ? spawn : (z.spawns && (z.spawns[spawn] || z.spawns.start));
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
    if (this.xr && this.xr.active) return;   // the headset sets its own picture size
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
      if (this.xr && this.xr.active) this.xr.update(dt);   // the head steers, the controllers press keys
      this.player.update(dt);   // every frame: it knows when someone else has the camera (see player.js)
      this.world.follow(this.player.position);   // [baths] walked through a door into another zone?
      this.world.update(dt, this.time);
      this.play.update(dt);
      this.motion.update(dt);          // after the balls moved, before the lamps hand out their lights
      this.air.update(dt);
      this.hide.update(dt); this.attendant.update(dt);   // [attendant]
      this.dive.update(dt); this.hunt.update(dt);          // [dive] [hunt] after the player: they move the camera while you are held
      this.water.update(dt);
      this.lamps.update(dt);
      this.env.update(dt, this.camera.position, this.time, this.camera);
      if (this.deep) this.deep.update(dt);   // [deep] after env: down there it puts the daylight out
      if (this.deepStory) this.deepStory.update(dt);   // [story] the way down and up, and the Deep's story flags
      if (this.salvage) this.salvage.update(dt);
      if (!this.gi.enabled) this.skyFill();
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
    if (!(this.xr && (this.xr.pending || this.xr.active))) this.player.input.lock();   // (a headset needs no mouse)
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
  // The picture was lost (see init): keep the place, tell the player, start again.
  lostPicture() {
    if (this._lost) return;
    this._lost = true;
    this.paused = true;
    let again = false;
    try {
      const last = Number(sessionStorage.getItem('hs-lost') || 0);
      again = Date.now() - last < 5 * 60 * 1000;
      sessionStorage.setItem('hs-lost', String(Date.now()));
    } catch (e) { /* private mode: no memory of the last loss */ }
    const step = again && ORDER.indexOf(this.Q.name) > 0 ? ORDER[ORDER.indexOf(this.Q.name) - 1] : null;
    const boot = document.getElementById('boot');
    if (boot) {
      boot.querySelector('.boot-error-title').textContent = 'The picture was lost';
      document.getElementById('boot-text').textContent = 'The graphics card dropped the picture. Your place is kept; starting again'
        + (step ? ' at ' + step[0].toUpperCase() + step.slice(1) + ' quality.' : '.');
      boot.classList.remove('done'); boot.classList.add('error');
    }
    console.info('Hollow Spring: the picture was lost; starting again' + (step ? ' at ' + step : '') + '.');
    if (this.test) return;
    try { if (this.play) this.play.save(); } catch (e) { /* the place may be lost; the reload still helps */ }
    if (step) { this.settings.quality = step; storage.set('settings', this.settings); }
    setTimeout(() => location.reload(), 2500);
  }

  applySettings(patch) {
    // the player chose a ray tracing mode: from now on it is theirs (no switching off by itself)
    if (patch && 'raytrace' in patch && !('rtAuto' in patch)) patch = Object.assign({}, patch, { rtAuto: false });
    // the same for the quality: once chosen, it is no longer guessed from the graphics chip
    if (patch && 'quality' in patch && !('qAuto' in patch)) patch = Object.assign({}, patch, { qAuto: false });
    Object.assign(this.settings, patch);
    storage.set('settings', this.settings);
    this.camera.fov = this.settings.fov; this.camera.updateProjectionMatrix();
    const fx = this.post.fx, k = this.settings.lens;
    fx.distort = 0.045 * k; fx.chroma = 0.0014 * k; fx.grain = 0.035 * k; fx.vignette = 0.42 * Math.min(1, 0.4 + k * 0.6);
    // 'auto' leaves edge smoothing to the quality preset (off on low, where every pixel counts)
    fx.aa = this.settings.aa === 'off' ? false : ['fxaa', 'taa', 'both'].includes(this.settings.aa) ? this.settings.aa : null;
    fx.shafts = this.settings.shafts !== false; fx.sharp = this.settings.sharp || 0;
    fx.motionBlur = this.settings.motionBlur || 0;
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
    if (this.skyline) {
      // indoors the backdrop is behind walls, but its few big meshes reach round the whole town and
      // are never culled: skip it in the halls (the Kursaal past its portico, z -66)
      const z = this.world.zoneAt(this.camera.position), id = z && z.name;
      this.skyline.update(this.camera, id === 'greatHall' || id === 'bathsEntrance' || (id === 'kursaal' && this.camera.position.z < -66.5));
    }
    this.post.fx.exposure = this.settings.exposure; this.post.fx.key = 0.2 * this.env.exposure;
    this.mats.stained.uniforms.uGlow.value.copy(this.env.fill.color).multiplyScalar(0.6 + this.env.fill.intensity * 3);
    // in a headset: straight to its two eyes, without the screen's post effects (src/engine/xr.js)
    if (this.xr && this.xr.active) { this.xr.render(this.scene, this.camera); return; }
    this.raytrace.frame(this.dt || 1 / 60);   // the traced view, when still (it sets post.overlay)
    this.post.render(this.scene, this.camera, { env: this.env, spot: this.player.flashlight ? this.player.flashlight.light : null, time: this.time, dt: this.dt || 1 / 60, hasWater: this.water.hasSurfaces });
    if (this.hdr && this.hdr.active) this.hdr.present();
  }

  run() {
    let last = performance.now();
    const tick = (now, frame) => {
      // in a headset only the headset's frames count: a window frame that slips in (run() called
      // again after VR began restarts the window's loop too) would see no hands and draw nowhere
      if (!frame && this.xr && this.xr.active) return;
      if (this.fpsMeter) this.fpsMeter.frame(now - last);   // the real time between shown frames
      // Automatic resolution judges the same time. Not while the ray tracer works on a still view:
      // it slows frames on purpose then, and fewer pixels would only make its picture coarser.
      const rt = this.raytrace, xr = this.xr && this.xr.active;
      if (xr) this.xr.frameStart();
      else if (this.dynres && !(rt && (rt.mix > 0 || rt.photo)) && this.dynres.push(now - last)) this.resize();
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.update(dt); this.render();
    };
    // three.js's loop: the window's frames on a screen, the headset's frames in VR
    this.renderer.setAnimationLoop(tick);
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
    // Start in the drowned city: add #deep (or ?start=deep) to the address. A shortcut for
    // testing: in the story the way in is the breach in the Kursaal's orchestra pit.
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
