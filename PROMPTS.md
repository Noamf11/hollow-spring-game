# Prompt log

The player asked for the game to be "more realistic" and "perfect". Neither has a finish line, so each
is broken into tasks with things that can be checked. The form comes from the article
"AI Prompts for Game Development" (ai-game.dev): say the goal, say how to prove it is done,
work from reference pictures, keep standing rules in `AGENTS.md`.

How to read a prompt: **Goal** (what changes for the player), **Context**, **References**,
**Constraints**, **Done when** (checkable), **Report** (the evidence that came back).

Reference for "realistic" (quality bar only, nothing is copied from it): the cover picture of
the game that inspired this one. What to take from it:
1. No part of a daylit room is pure black: light bounces around and fills the shadows.
2. Floors and water mirror the room.
3. Surfaces have depth: mouldings, capitals, panels, frames. Nothing is a bare box.
4. Colored window light lands on surfaces as a detailed pattern, not as blocks.

"Before" pictures: `shots/before/` (7 bookmarks, 14 Dec 2026, medium quality).

---

## P1 Bounced light
- **Goal:** Standing anywhere in the Great Thermal Hall at golden hour, shadowed parts are dim
  but readable, tinted by what the light bounced off, like in a real building.
- **Context:** `src/engine/gi.js` (new), three.js `LightProbeGridWebGL`. Before: only direct sun
  plus a flat fill light, so shadows are black (`shots/before/`).
- **References:** point 1 above.
- **Constraints:** light count stays constant; no extra full-resolution scene draws per frame
  once the bake has finished.
- **Done when:**
  - at time 0, lamps off, each of the 7 bookmark pictures has under 3 % of pixels darker than
    8/255 and under 2 % brighter than 250/255;
  - the picture adapts: mean brightness of each bookmark picture is between 0.28 and 0.50;
  - console clean, at most 300 draw calls per view;
  - before/after pictures from the same bookmarks.
- **Report (partial, 14 Dec 2026, high quality, bake on):** three of seven bookmarks measured so
  far. `nave`: dark 2.8 %, mean 0.346, spread 2.85 stops. `aisle`: dark 0.7 %, mean 0.353.
  `gallery`: dark 0 %, mean 0.438. All three meet the numbers. Bake time cut from 102 s to
  about 38 s by drawing a simplified copy of the hall for the probes (69 620 → 20 744
  triangles). Still open: the other four bookmarks, and shadows that are too warm (red/blue
  ratio 3.55 in the darkest fifth: see P7).

## P2 Mirror-like floors, metal and water reflections
- **Goal:** Polished floors, brass and (later) water show the room around them in the right
  place: a window's reflection sits under that window.
- **Context:** `src/engine/envprobe.js` (new), reflection lookup in `src/engine/materials.js`.
- **Done when:** in the `nave` and `aisle` pictures the bright vault and windows are visible as
  reflections on the floor; brass is not black; reflections stay put when the camera turns
  (two pictures from one spot, turned 30 degrees); console clean.

## P3 Surfaces with depth
- **Goal:** Columns, arches, walls and ceilings look built, not blocked out.
- **Context:** `src/world/kit/` gets turned profiles (bases, capitals), fluted shafts, mouldings
  swept along walls, arch trims, coffered ceilings, wall lamps; textures get large-scale
  variation so no pattern visibly repeats over a 44 m wall.
- **Done when:** no flat undetailed surface larger than about 3 m by 3 m in any bookmark picture;
  no visible texture repeat; at most 600 000 triangles and 300 draw calls per view.

## P4 Water
- **Goal:** The pool looks and behaves like water: mirror at shallow angles, see-through from
  above, darker with depth, ripples where something touches it, light patterns on the pool
  floor and on nearby walls, and it can be filled and drained.
- **Done when:** pictures at low and high water level from `poolside`; underwater picture;
  ripple test (drop a ball, picture after 0.5 s shows rings); console clean.

## P5 Moving through it
- **Goal:** Walk, sprint, crouch, jump, climb ledges, swim and dive, with no way to fall out of
  the world.
- **Done when:** a scripted course passes in the browser test: walk 20 m, climb both stairs,
  jump the 3.2 m gallery gap, mantle a 1.9 m ledge, swim a pool length, dive to the floor; the
  player's height never drops below the lowest floor; unit tests for the jump numbers
  (jump height within 2 cm of `TUNING.player.jumpHeight`).

## P6 Things to do, sound, menus, first published build
- **Goal:** A first playable build: valve fills the pool, a switch brings the lamps on in a
  cascade, tokens to find, things to throw, footsteps and echo, title and pause menus.
- **Done when:** browser test plays it start to finish; published; link sent to the player.
  Feel (is the jump fun? is the hall beautiful?) cannot be measured: that part is the player's.

## P7 The vibe: calm, warm, golden, dreamy
- **Goal:** The player liked the mood of the game that inspired this one and wants it to carry over.
  Standing still in the hall should feel calm and a little dreamy: low warm sun, colored window
  light on the floor, soft haze in the air, quiet water, distant drips, slow music. The mood is
  carried over; nothing else is (no rooms, art, sounds or code from it).
- **Context:** grade and exposure in `src/engine/post.js`; sun and sky in `src/engine/env.js`;
  windows `assets/textures/stained_south.webp` and `stained_north.webp`; music
  `assets/audio/music_hall.mp3` (quiet start, swell between ~84 s and 144 s, quiet end);
  ambience in `src/audio/`.
- **References:** the cover picture (warm light, deep but readable shade, soft glow around bright
  windows); the four points at the top of this file.
- **Constraints:** no pure black, nothing blown out (P1 numbers still hold); light count
  constant; the effect must survive the Low quality preset (no reliance on bloom alone).
- **Done when** (time 0, high quality, bookmarks `nave`, `aisle`, `poolside`, `gallery`):
  - warm light, less-warm shade: red/blue ratio of the brightest fifth (`warmHi`) between 1.15
    and 1.6; of the darkest fifth (`warmLo`) at most 2.0 and below 1.5 × `warmHi`;
  - depth: `spread` at least 2.0 stops in `nave` and `aisle`;
  - the south window's colors appear on the floor as a pattern (picture from `nave` shows at
    least three distinct hues in the window light);
  - light shafts visible in `nave` with volumetrics on, and dust motes drift in the sunlit air;
  - sound: the music plays at most at 0.35 of full volume under the ambience, loops with a
    crossfade of 2 to 3 s, and fades to half when a note or menu is open;
  - before/after pictures from the same four bookmarks; console clean.
  - What cannot be measured, the player judges: does it feel calm and beautiful?
- **Report:** (filled in when done)
