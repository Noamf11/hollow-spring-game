# Hollow Spring next to the inspiration (the quality bar)

What the game that inspired Hollow Spring offers, from its own public page (read 18 Dec 2026),
next to what Hollow Spring has, measured in this repository on 18 Dec 2026. The inspiration
is not named here and its rooms are not listed (AGENTS.md: it is a quality bar only).

"Ours" figures come from the files and tests named in the last column. Most were measured on
this machine, which draws in software (SwiftShader); the frame times and the play-through under
"On a real graphics chip" ran on a rented NVIDIA RTX A4000.

## What a player gets

| | The inspiration | Hollow Spring | Where ours is checked |
|---|---|---|---|
| Kind of game | Exploring one abandoned building; you may start from any of 64 named places | A story with missions in order: a calm spa town above, a flooded concert hall, a drowned city of performances below | `docs/dive.md`, `docs/story.md`, `tests/e2e/story.js` |
| Places | 64 named starting places, all in one complex | 16 areas and 70 rooms named on screen as you walk in (not the same unit as its starting places; you cannot pick where to start). Baked light: 7 zones in lightmaps, 9 parts of the drowned city in probe grids | `src/game/story/guide.js`, `assets/lightmaps/` |
| People | None | Townspeople and a company contact who talk; crowds of figures frozen mid-performance below | `tests/e2e/npc.js`, `src/world/zones/deep.crowd.js` |
| Threat | None | Creatures that hunt, leap and kill; death and return to the last checkpoint | `tests/e2e/deep.js`, `docs/creatures.md` |
| Diving | Swim and dive | Scuba dive: a tank of about 4 minutes, refilled at the surface, an air pocket or an air station; running out means blackout and waking at the last station | `tests/e2e/dive.js`, `docs/dive.md` |
| Things to do with hands | Use, ladders, flashlight | Use (press or hold), carry and throw, push things over, tokens, puzzles | `tests/e2e/play.js`, `tests/e2e/physics.js` |
| Physics | Cloth and floating things | Rapier rigid bodies, cloth that moves, hanging things that swing, floating things, ripples | `tests/e2e/motion-a.js`, `tests/e2e/motion-b.js` |
| Playing together | Single player | Co-op in the hosted copy (shared flags and positions; tested in a simulated room, not yet by two people) | `tests/e2e/coop.js` |
| Saving | Not shown | Saves and checkpoints |
| Installing | An installable web app | An installable web app (added 18 Dec 2026: its own window and icon; Chrome reports no installability errors) | `src/game/` (unit tests) |
| Crouch, flashlight, climbing | Crouch, ladders, flashlight | Crouch, flashlight, climbing onto ledges, and ladders (the pool ladders, added 18 Dec 2026: swim to one and climb out, or crouch at its head to go down) | `src/player/motor.js`, `tests/e2e/movement.js`, `tests/e2e/ladder.js` |

## Picture and settings

| | The inspiration | Hollow Spring |
|---|---|---|
| Still light | Bounced light (a switch) | Ray-traced offline in Blender Cycles into lightmaps and probe grids, with a live bounce fallback |
| Path tracing | Not offered | An optional path-traced view when the player stands still, and a photo mode; Enter saves the picture as a PNG (added 18 Dec 2026; not on the hosted page, which allows no downloads) |
| HDR screens | Yes | Yes, with a slider for how far highlights go above white (2x to 8x) |
| Exposure, lens look | Exposure ±2 stops; a body-camera lens | Exposure ±2 stops; lens curve and film grain (slider) |
| Quality presets | Five, a performance mode, and recovery when the graphics fail | Five (Lowest added 18 Dec 2026 for the weakest machines), plus automatic resolution when frames run slow; when the graphics card drops the picture the game says so, keeps your place and starts again, a step lower if it happens twice (added 18 Dec 2026, `tests/e2e/lost.js`) |
| Edge smoothing | Five modes | Temporal (the default from High up), FXAA, both, or off (added 18 Dec 2026) |
| Effect switches | Light shafts, reflections, bounced light, sound | Light shafts, mirror reflections, ray tracing, sound volumes (added 18 Dec 2026) |
| Sharpness | A slider | A slider, edge-aware so film grain is not sharpened (added 18 Dec 2026) |
| Motion blur | Yes | Yes: from the camera's movement, a slider, 50% by default like a film shutter (added 18 Dec 2026) |
| VR headsets | Yes, with controllers and hands (hands climb ladders and turn) | Yes, with controllers (added 18 Dec 2026): walk with the left stick where you look, turn in steps, trigger to use; the screen's words on a floating panel. Hands too (added 18 Dec 2026): diving gloves drawn where the hands are; pinch to walk (down too, by looking down) and climb ladders, use, swim up, throw, and to turn in steps (thumb on the ring finger). Played in an emulated Quest 3 by `tests/e2e/xr.js`, not yet in a real headset |

## Measured on 18 Dec 2026

- Unit tests: 556 of 556 pass (`npm test`).
- HDR (`node tests/e2e/hdr.js`, headless Chrome told the screen is HDR10): all checks pass in
  111 s. It checks the canvas the game draws, not how the page is composited or the panel. The HDR canvas is the game's picture times the peak (mean error 0.02-0.03 %); in the
  town view the brightest highlight is 3.98x white against a peak of 4, only 10 % of the picture
  goes above white, and dark and middle tones match an ordinary screen (mean 0.0534 against
  0.0538).
- Every Deep bookmark is within the medium budget (300 draw calls, 600 000 triangles) with a
  clean console (`node tests/e2e/deepshots.js`); for example the opera boxes at 218 calls and
  380 000 triangles, the orchestra pit at 147 calls and 350 000.
- The published copy loads with nothing missing and no outside requests
  (`npm run publish-check`).

## On a real graphics chip (18 Dec 2026)

`node tools/bake/remote.js --play` rents a GPU pod, puts the published game and its tests on it,
and runs them in Chrome on the pod's NVIDIA chip (WebGL through Vulkan, checked by the renderer
string). Results: `docs/evidence/gpu-a4000-2026-12-18.*.json`. The pod cost about $0.06.

- The whole story, from the van in the square through the Kursaal and the Deep and back to the
  van, played by `tests/e2e/story.js` at ultra quality: every check passed in 91 s, console
  clean. The test walks to each place and uses things itself, but some missions are moved on by
  setting their flags, so it is not a hand play-through.
- Rechecked after the VR, rooms and drowned-city work (a third A4000 pod): medium median 12.6 ms
  (113 of 121 views at 60 fps), ultra 14.0 ms (89 of 121; slowest 26.8 ms, the Kursaal stalls,
  measured while the drowned city below was still being built in), every view within budget,
  the story at ultra passed in 93 s.
- Frame times at 1920x1080, all 121 bookmarks of every zone, 60 frames each after 20 of
  warm-up. Each frame is timed until the chip has finished it, so CPU and GPU work do not
  overlap as they do in a normal browser frame; a player's frame rate is at least this.

| Quality | Median frame | Views at 60 fps or better | Views at 30 fps or better | Slowest |
|---|---|---|---|---|
| Medium, morning | 17.3 ms | 56 of 121 | 119 of 121 | 34.3 ms (town, bandstand) |
| Medium, afternoon | 12.3 ms | 115 of 121 | 121 of 121 | 22.3 ms (town, buvette inside) |
| Ultra, morning | 17.7 ms | 50 of 121 | 120 of 121 | 41.7 ms (town, fountain) |
| Ultra, afternoon | 12.9 ms | 92 of 121 | 121 of 121 | 25.0 ms (Kursaal, stalls) |

  Medium and ultra were close, so most of a frame was fixed work per frame, not pixels. The
  afternoon run (a second A4000 pod, `docs/evidence/gpu-a4000-2026-12-18b.*.json`) also timed the
  part of each frame before the browser waits for the chip: about 60% of it. GPU timers put the
  chip's own work at 6-8 ms of a 20 ms frame. So the processor was the limit, and the afternoon's
  changes cut its work: every light on every layer (three.js had been looking up every lit
  material's shader again each frame), world positions worked out once a frame instead of before
  each of four scene draws, and the shared uniform arrays sent to each shader once per change
  instead of on every material switch (5 000 -> 2 700 uniform calls a frame in the town). The
  pictures are bit-identical before and after. Nearly every view got faster (one at medium, the
  cabaret tables, stayed level at 15.4 -> 15.5 ms): the median view takes 0.67 of its old time at
  ultra, 0.76 at medium; town views 21.2 -> 14.8 ms (ultra
  median), the Deep 14.8 -> 8.1 ms. (Two different pods of the same GPU type: their processors may
  differ a little.) A third pod, an RTX 4090 with a much slower processor, ran medium at a 36 ms
  median, 70% of it processor time: the game's speed depends more on the processor than on the
  graphics chip.
- One view was over the medium budget there: the bandstand, 608 000 triangles, because the
  Kursaal's foyer was drawn through its far front door. Fixed the same day: 488 000.

## Where Hollow Spring trails

- VR drawn without the screen's post effects (no ambient occlusion, haze shafts or film look in
  the headset; since 18 Dec 2026 lit lamps get a drawn halo in place of the bloom); checked in an
  emulated headset only.
- It renders with WebGPU where the browser has it; Hollow Spring uses WebGL2 only.
- No separate performance mode (Lowest and the automatic resolution stand in for it); motion blur only from the
  camera's own movement (things that move on their own are not smeared, and temporal smoothing
  does not follow them either: it only keeps them from leaving trails).
- Its page speaks of about 290 texture sheets (not checked); ours are 30 photographed surfaces (CC0, about 90 maps) and about 86 CC0 models,
  tinted and varied per use, on every building of the town, the hall and (since 18 Dec 2026)
  the drowned city, plus painted ornament and printed matter.

## Not yet verified

- How bright the highlights really get on a MacBook Pro's HDR panel: the test above checks
  everything up to the panel, not the panel. Needs the real Mac.
- Frame rate on the target machine (60 frames a second at ultra on an M5 Pro). Measured above on
  an RTX A4000 instead, a chip of roughly that class, where 92 of 121 views reach it; the Mac
  itself, whose processor matters most, is still to do.
- A full play-through by a person. The automated one on a real chip passed (above).

"Better than the original" is a claim about what a player feels, so it stays a claim until those
three are done. What the tables show: Hollow Spring has more to do (story, people, danger,
diving with air, physics, co-op, path tracing); it is close on HDR and the picture settings and
behind on presets, VR polish, texture count and convenience features; whether it looks better
is not yet shown.
