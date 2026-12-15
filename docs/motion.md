# Things that move: wind, cloth, hanging things

The halls are old and full of holes, so the air moves: curtains breathe, banners lift, lamps
on cords swing when a ball hits them. This page says how a zone asks for that through the kit,
and works through the Kursaal as the example. Every number is in `TUNING.motion` (`src/tuning.js`).

## The parts

| file | what it does |
| --- | --- |
| `src/engine/wind.js` | the air of a zone: drafts from openings, slow gusts, a gentle drift of the whole room. `wind.at(pos)` is cheap (no allocation) so cloth can ask it per weight. |
| `src/physics/cloth.js` | cloth as a grid of weights joined by threads (verlet). Pins on a rail, tie-backs, the floor and the wall behind, bodies pushing through, sleep when still. Also the far-away sway formula, in JS and GLSL, so both agree. |
| `src/physics/hanging.js` | a damped pendulum (lamps, chandeliers) or a short chain (ropes, sandbags). |
| `src/world/kit/moving.js` | `b.cloth()` and `b.hang()`: turn a description into a mesh and a definition. |
| `src/engine/motion.js` | runs it all each frame: picks which cloths simulate, sways the rest in the shader, swings hanging things, moves their lights, plays `clothRustle` and `swingCreak`. |

Moving things never go into the merged, baked geometry: a mesh that moves cannot keep baked
light. `b.lamp(..., swing)`, the props `chandelier(..., swing)` and anything inside `b.capture()`
are lifted out of the merged mesh when the zone is built (folded to a point there, so the
lightmap fingerprint and the bake stay valid) and drawn as their own small meshes, one per material.

## Wind: `b.draft()`

```js
b.draft({ id: 'entrance', at: [0, 1.3, L + 0.2], dir: [0, 0, -1], strength: 1.1, radius: 1.4, reach: 13 });
```

A draft is a jet of air from an opening: `at` the opening, `dir` where the air goes, `strength`
in metres per second, `radius` the opening's half size, `reach` how far it carries before it
dies. It widens as it goes. Each draft gusts on its own slow clock and wanders a little in
direction. Use them for doors, broken windows, shutters, the fly tower's smoke vents. A zone
with no drafts still has `TUNING.motion.still`, so nothing hangs dead still. `world.windAt(p)`
answers for any point. `wind.set(id, k)` scales one draft (a door closing sets it to 0).

## Cloth: `b.cloth()`

```js
const c = b.cloth({
  id: 'arcadeCurtain', kind: 'curtain',            // 'curtain' (two panels), 'banner' (one, light), 'drape' (pinned at the ends only)
  pin: [[-x, top, z0], [-x, top, z1]],             // the rail: two ends (or pin: centre, size, along: [1,0,0])
  size: [4.4, 2.92],                               // rail length, drop
  material: 'fabric', color: 0x5d6f5f,
  front: [1, 0],                                   // which way the folds face (toward the player)
  floor: 0, wall: { ... },                          // what the hem and the back must not go through
  tie: { height: 0.38, radius: 0.1 },              // tie-backs at 38 % up, as box and house curtains are
  torn: 0.15, seed: 4,                             // a ragged hem and slits; 0 = whole
  open: 0,                                         // 0 closed .. 1 gathered to the sides
  rod: 'brass',                                    // draw the rail and its knobs
});
```

It returns a mesh (one draw call, a woven texture if the material has none). Near and in view,
up to `TUNING.motion.clothSim[quality]` cloths are simulated (1 at low, 3 at medium); the player
walking through parts the curtain and it falls back; a thrown ball pushes it and loses speed.
Every other cloth sways in the vertex shader with the same formula the simulation starts from,
so a cloth that wakes up does not jump, and one that goes to sleep blends back over
`clothBlend` seconds. The shader is chosen once, at build; waking a cloth only changes uniforms.
For a puzzle: `game.motion.cloth('zone.id').open(t)` draws it along its rail; `close()` back.

## Hanging things: `b.hang()`

```js
b.hang({ id: 'flyRope3', anchor: [x, 22, z], length: 13, kind: 'rope' });
b.hang({ id: 'sandbag1', anchor: [x, 22, z], length: 9, kind: 'sandbag', mesh: bag });
b.lamp(x, y, z, { drop: 0.75, swing: { id: 'galleryLampE3' } });   // a cord lamp that swings
```

Kinds set mass, how long they take to settle and how much the air catches them: a chandelier
(60 kg) barely moves, a cord lamp swings more, ropes and sandbags most. They swing when a ball
hits them (`hit` spheres, default one round the end), when bumped, and a little in the wind.
For a lamp registered with `b.lamp`, its light follows the globe; the number of lights does not
change. `mesh` is what hangs (moved as a rigid body about the anchor); `parts` are kit pieces
captured with `b.capture(() => ...)` to be lifted out of the merged geometry. Ropes and sandbags
get their own rope drawn as a thin tube along the chain.

## Worked example: the Kursaal (branch `p1-kursaal`)

The Kursaal files are not changed by this work. To hook them up:

1. **The house curtains** (`curtainTall()` in `kursaal.hall.house.js`, three instanced columns
   of `velvetDeep` each side of the proscenium). Replace each side with one cloth:
   `b.cloth({ id: 'houseCurtainW', kind: 'curtain', pin: [[-w, top, zf - 0.45], [-0.2, top, zf - 0.45]], size: [w, top - ys], material: 'velvetDeep', front: [0, 1], floor: ys, tie: { height: 0.4 }, open: 0.8 })`.
   They are big; keep them inside `clothNear` of where the player stands on stage, or they
   only sway. `open(t)` is ready for a "raise the house curtain" moment.
2. **The box curtains** (`curtain()` in `kursaal.hall.house.js`, tied back, one torn). Each
   becomes `b.cloth({ kind: 'curtain', ..., tie: {}, torn: torn ? 0.6 : 0, seed })`. There are
   many; only the nearest few simulate at medium, which is right: the others sway.
3. **The foyer chandeliers** (`chandelier()` in `kursaal.front.lights.js`). Wrap the frame,
   drops and beads in `b.capture(() => ...)` and add
   `b.hang({ id, anchor: [x, top, z], length: chain + parts.height, kind: 'chandelier', parts, lamps: [the lamp record], hit: [[x, y0 - 0.5, z, R]] })`.
   The chain links go in the capture too, so they swing with it. The fallen one stays still.
4. **The fly-tower ropes** (`kursaal.hall.fly.js`, straight `fabric` cylinders from the pin
   rail to the grid). Keep most static (they are taut); make the slack lines and a few hanging
   from the grid `b.hang({ kind: 'rope' })`, and add a `sandbag` or two on short lines.
5. **Drafts**: the smoke vents in the fly-tower roof (air going up), the broken foyer doors,
   the stage door. A few drafts are enough; they are cheap.

A changed curtain or chandelier changes the merged geometry, so the Kursaal needs a rebake
afterwards (see "Baked light" in `AGENTS.md`).

## What it costs (Great Hall, q=medium, `tests/e2e/motion-a.js`)

JS for all motion 0.12 ms a frame on average (0.30 ms at the 95th percentile); at most 252 draw
calls and 558 201 triangles over the bookmarks; shader programs 80 before and after.
