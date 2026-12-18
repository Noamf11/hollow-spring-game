# Hollow Spring: rules for anyone (person or AI) working on this game

A first-person exploration game that runs in a browser. You restore an abandoned spa resort.

## Tech
- three.js 0.187 (`WebGLRenderer`, WebGL2), plain JavaScript ES modules. No bundler, no build step.
- Libraries live in `vendor/` and are found through the import map in `index.html`. Never edit `vendor/`.
- Architecture is built by code with the kit. Surfaces and small models may come from outside:
  - CC0 photo materials and models from Poly Haven (polyhaven.com) and ambientCG (ambientcg.com)
    are allowed (decided 14 Dec 2026). Download them while building, never at run time. Convert
    them to WebP (textures, 1K or 2K) or glTF/GLB (models) under `assets/`.
  - Generated assets (pictures, music, sound effects, 3D models from the Higgsfield tools) are
    allowed for what CC0 lacks. Budget: at most 12 more Higgsfield credits for the rest of the
    game (50 were allowed on 14 Dec 2026; 38 went on the two street cars on 16 Dec 2026, see
    assets/SOURCES.md). A picture costs about 2, a 3-minute music track about 26, a 3D model
    from a photo 18 to 38; log each spend and ask before going over.
  - Every file in `assets/` gets a line in `assets/SOURCES.md`: source site and page, or tool,
    model and prompt; licence; date.
  - Nothing copies the game that inspired this one.
- Downloaded files are untrusted: each download goes into its own new folder, and Python that
  reads them runs with `-I`.
- Units are metres. +x is east, +z is south, +y is up. The player's eyes are 1.62 m above the floor.

## Where things go
- `src/engine/` drawing: materials, light, bounce light (`gi.js`), reflections, water, post effects
- `src/world/kit/` the construction kit (`builder.js`, `props.js`); `src/world/zones/` one file per area
- `src/player/`, `src/physics/` movement and collision
- `src/game/` rules, quests, save: pure logic, must not import three.js (so Node can test it)
- `src/play/` what the player can DO: aiming, use with E (press or hold), tokens, carry and throw,
  ball physics (`bodies.js`). Each zone's things live next to its architecture in
  `src/world/zones/<zone>.play.js` (e.g. `greatHall.play.js`), with ids for every thing, token and flag.
- `src/engine/lamps.js` switches the lamps registered with `b.lamp()`; a fixed pool of real lights is handed to the lamps that are on and nearest
- `src/audio/`, `src/ui/`, `src/debug/`; `tools/` scripts; `tests/unit/`, `tests/e2e/`
- `progress/`: the progress mode. `progress/progress.json` says what is done, being built and
  still to do, with a guess of hours per milestone. `npm run progress` prints it; `progress/index.html`
  shows it (also published as its own link). When a task starts or finishes, update its `s` there
  and the `updated` time, then republish the page.
- Every gameplay number (speeds, jump height, gravity) lives in `src/tuning.js`, nowhere else.
  The exception is a number that belongs to ONE thing in one zone (how long this valve is held,
  how bouncy this ball is): it stays next to that thing in `<zone>.play.js`, so the thing is
  described in one place. Rule of thumb: if two things would share the number, it goes in tuning.js.

## The look (decided 14 Dec 2026)
- Direction changed 15 Dec 2026: calm town above, horror in the drowned city below. Read `docs/dive.md` first; it wins where older docs disagree.
- Photoreal and calm: an abandoned spa-town quarter at golden hour. The first zone is the Kursaal,
  a flooded 1912 concert hall; its brief is `docs/kursaal.md`. Read the brief of a zone before
  building it.
- Static light is baked offline with ray tracing (Blender Cycles) into lightmaps. Live only what
  cannot be baked: water, reflections, moving things, the flashlight, and lamp layers that switch.
- Photographic surfaces (CC0) at eye level, with wear (grime, water lines, cracks, peeling paint)
  and small left-behind objects. Nothing flat or empty at eye level; real-world sizes.

## Names
- Zone ids are camelCase (`greatHall`). Water, lamp groups, doors and marks get ids too, so a
  prompt can say "the lamps of group `main` in `greatHall`" without guessing.
- Camera bookmarks are `b.marks.<name>` in each zone file; screenshots are taken from them.

## How to check work (a task is not done without this)
- `npm test` unit tests are green.
- `node tests/e2e/play.js` plays the hall's puzzle, tokens and throwing start to finish.
- `node tests/e2e/xr.js` plays the VR mode (`src/engine/xr.js`) in an emulated Quest 3 (`tests/e2e/lib/iwer`, test only).
- `node tools/shots.js --q medium --marks all` pictures from every bookmark, and LOOK at them.
- Speed: `node tools/perf.js --zone greatHall --q medium --marks all` prints per frame every picture drawn
  (shadow maps, probes, reflections, post), pixels, draw calls and triangles over all of them, real
  lights and JavaScript ms; `--startup 30` the first seconds after loading (shaders built, textures
  uploaded: stalls). In the game, F3 shows frames a second, ms per frame and the render scale.
- The browser console has no errors or warnings.
- Per view (printed by `tools/shots.js`):
  - `q=medium` (an ordinary laptop): at most 300 draw calls and 600 000 triangles;
  - `q=ultra`: at most 900 draw calls and 3 million triangles. Its target machine is a MacBook Pro
    with an M5 Pro chip, at 60 frames a second at full screen resolution (decided 14 Dec 2026).
  - Ultra may also use 2K textures, screen-space reflections and more live lights. Medium must
    still look complete: it drops resolution and effects, never the objects that tell the story.
- Before publishing: `npm run publish-check` serves a copy holding only the published files and
  fails on a missing file, a request to another website, or a console error.
- Report with evidence: numbers, test output, before/after pictures from the same bookmark.

## Hard rules
- This is our own game. The game that inspired it is a quality bar only: never copy its name,
  rooms, art, sounds or code.
- Keep the number of lights and probe grids constant (unused ones get intensity 0). Changing
  the count makes three.js rebuild every shader, which freezes the game for a moment.
- Every standard material goes through `patchStandard()` in `src/engine/materials.js`.
- The hosted page allows no network requests and no downloads. Pointer lock, fullscreen and
  sound may only start inside a click handler. `localStorage` can throw: always try/catch.
- Test mode (`?test=1` locally, `#test` when hosted) must not run the animation loop by itself.
- Testing switches in the address: `q=lowest|low|medium|high|ultra`, `gi=0` (no bounce light, fast
  start), `gib=0` (one bounce pass), `lm=0` (no baked light), `w=` / `h=` picture size, `warm=1` (the loading warm-up, which tests skip; see `src/engine/warmup.js`).
  `tools/shots.js --port N` lets several test runs work at once.
- Comments explain WHY, in plain words. The player is also the person reading this code.

## Baked light
- The still light of a zone (sun bounce, sky, lamps) is ray-traced offline with Blender Cycles
  into `assets/lightmaps/<zone>/` and loaded by `src/engine/lightmaps.js`. The direct sun, the
  flashlight, water, reflections, haze and sun shafts stay live; lamps fade via their layer.
- The sky layer is lit by the game's own HDR sky as drawn at the bake time, without the photo's sun
  (`tools/bake/skyhdr.py`), times `b.bake.glass` (grimy glass, an art choice); `--sky physical`: Blender's.
- The kit gives every merged mesh its lightmap place while it builds (`src/world/kit/lightmapUV.js`,
  settings in `TUNING.lightmap`) and a fingerprint of the geometry. A bake only loads if its
  fingerprint matches; otherwise the zone falls back to the live bounce light (`gi.js`) and test
  mode prints one warning.
- Rebake after any change to a zone's geometry, lamps (place, colour, power, group), materials'
  colours, the bake time of day (`b.bake.time`) or `TUNING.lightmap`:
  1. `node tools/export-zone.js --zone greatHall --port 8171` (writes `tools/bake/cache/<zone>/`)
  2. `tools/bake/.venv/bin/python -I tools/bake/bake.py --zone greatHall` (about 25 minutes on 4
     cores; add `--reference` for a Cycles picture of the `nave` bookmark in `shots/bake/`)
  The bake is cached by fingerprint: running it again without changes only re-encodes.
- Bake on a rented GPU instead (minutes, not most of an hour): after step 1, run
  `node tools/bake/remote.js --zone greatHall [--gpu 4090] [--max-usd 1.00]` (same options as
  bake.py: `--samples`, `--probe-samples`, `--force`, `--reference`). It rents one Runpod pod
  (named `hollow-spring-<zone>-<time>`; cheap 16-48 GB GPUs in turn until one is free), starts
  our own job server on it (`tools/bake/jobserver.py`: fixed actions only, a random token per
  run, reached through Runpod's HTTPS proxy), sends the export and the bake tools, installs
  the same `bpy` as `tools/bake/.venv`, runs `bake.py --device gpu` (OptiX, else CUDA), and
  brings the results back into the same places a local bake writes them. The pod is ALWAYS
  terminated: at the end, on errors, on Ctrl-C, and when time rented x price reaches
  `--max-usd` (the price printed before renting is that GPU's lowest; the pod's own price, printed
  next, is the one the cap uses). Every pod is logged in `.cache/runpod/pods.log` (id, GPU,
  price, times, cost). Ctrl-C and the cap were tried on real pods: both terminated them in seconds.
  - What it costs: greatHall on an RTX 4090 ($0.34/h, 15 Dec 2026) took 3.2 minutes from rental to
    termination (pod up 22 s, installs 23 s, upload 47 MB 11 s, bake 2.4 min: sun 32 s, sky 40 s,
    lamps 34 s, probes 3 s; download 213 MB 11 s) and cost about $0.02. The same bake on this
    machine's 4 cores took 47 minutes. The pages match the CPU bake: the same pixels to 0.1 %
    for half of them, page means within 1-4 %, in-game pictures 44-55 dB PSNR apart; the rest
    is a few surfaces that overlap others, where the GPU and CPU ray tracers decide differently.
  - `node tools/bake/remote.js --price` lists the GPUs free now with their prices and the balance;
    `node tools/bake/remote.js --cleanup` terminates every pod named `hollow-spring-*` (run it
    if a run was killed hard, e.g. `kill -9`, which no program can catch).
  - The Runpod key is added by this machine's network proxy to requests to api.runpod.io; the
    code never reads or prints it. Only api.runpod.io (GraphQL) and `*.proxy.runpod.net` are used.
  - `node tools/bake/remote.js --play [--q medium,ultra] [--max-usd 0.3]` runs the game itself on
    a rented GPU instead: frame times at every bookmark (`tests/e2e/gpuperf.js`) and the whole
    story (`tests/e2e/story.js`) in Chrome on the pod's NVIDIA chip (`tools/gpu/play.js`);
    results in `shots/gpu/`. About 15 minutes and $0.06 on an RTX A4000 (18 Dec 2026); add
    `--gpu A4000` to compare with earlier runs (other pods' processors differ a lot: frames there
    are mostly processor time). Each view prints `cpu`, the part of the frame before waiting for
    the chip, and the slowest views get a GPU-timer breakdown per picture (`--passes N`).
  - `tools/bake/compare.py A B --png out.png` compares two bakes page by page (MAD, PSNR) and
    puts page 0 of each layer side by side.
  `tools/bake/.venv` is made once with `uv venv` and the `bpy` wheel (Blender as a Python module),
  `numpy` and `Pillow`; it is not committed.
- Time of day: a zone can also be baked at dusk (`--time 2 --as <zone>Dusk`, then
  `tools/bake/dusk.py`; docs/town.md section 9). The game cross-fades the golden and dusk sun and
  sky layers as the clock runs. Rebake both after a change to the zone. The town, the street, the
  baths, their entrance hall and the hotel have it; the Great Hall and the Kursaal are golden only.
  Up to 8 zones' baked light is loaded at once (`LM_MAX_ZONES`, main.js lists them); medium loads
  the pages at 0.75 size (`lm` in src/engine/quality.js) to keep the video memory down.
- The Deep's districts are baked as probe grids only (no lightmap pages): the water light from
  above and every lamp and glowing bulb, through absorbing water (`BAKE_WATER` in
  `src/world/zones/deep.sets.js`). Per district: `node tools/export-zone.js --zone deep.opera
  --as deep_opera --port 8174`, then `node tools/bake/remote.js --zone deep_opera --max-usd 0.5`
  (about 1.5 minutes and $0.02). The grid loads when the district streams in (`Deep._load`);
  `DEEP_BAKED` in `deep.js` sets how much of each layer is used. A bake only loads if its
  `probeKey` (the district's lamps) matches; rebake after moving, adding or recolouring a lamp.
- Materials opt out with `userData.lightmap = false` (glass, leaves) or ask for fewer pixels
  with `userData.lmScale` (hidden concrete). Small repeated props get their light from the baked
  probe grid. Keep a zone's pages under about 12 MB.

## Prompts
Tasks are written in the form used in `PROMPTS.md`: Goal, Context, References, Constraints,
Done when, Report. One task per prompt. "Make it better" is not a task until it has a "Done when".
