# Loose things, water and air

The other half of "things that move" (wind, cloth and hanging things are in `docs/motion.md`).
Here: things you can knock over, paper that flutters, water that rings where you wade and where
things float, and dust that stirs as you walk through it. Every number is in `src/tuning.js`
(`TUNING.physics` and `TUNING.air`).

## The parts

| file | what it does |
| --- | --- |
| `src/physics/push.js` | the shove rule: how hard the player knocks a light thing, and how a heavy thing gives way to leaning (pure, tested in Node) |
| `src/physics/aero.js` | air on a flat plate: drag that depends on how the plate meets the air, a centre of pressure off the middle (that is what makes paper flutter), lift at a page's windward edge on a floor |
| `src/physics/rigid.js` | uses the two above; floats drift on the pool's current and slowly turn |
| `src/physics/dynamics.js` | the player's pushes; wakes behind moving floats; paper sounds |
| `src/world/kit/loose.js` | makers: `sheet('music' \| 'programme')`, `musicStand()`, `hat()`, `umbrella()`, `sheetTexture(kind, seed)` (besides chair, crate, bottle, lifebuoy, plank) |
| `src/engine/water.js` | `water.ripple(x, z, r, h)` for anyone to ring the water; rings that reach the edge lap (`waterLap`) |
| `src/engine/water/bodies.js` | `current: [vx, vz]` and `swirl: m/s` on a water def; `currentAt(b, x, z, out)` |
| `src/engine/air.js` | puffs of air from walking and from things landing, plus the zone's wind (`world.windAt`); `air.velocityAt(x, y, z, out)` |
| `src/engine/dust.js` | the dust specks move by the puffs and drift with the wind (in the vertex shader; no new programs) |

## Pushing things over

The player is not a physics body. When the player walks into a loose thing:

- **Light things** (under `physics.solidMass`, 10 kg: chairs, bottles, stands, paper) get a
  shove: the player's speed into them times their shared mass, `shove(vn, m, mp, bounce, pressing, maxJ, share)`.
  A walking bump tips a 4 kg chair (it is pushed above its feet); a bottle falls; paper
  skids. A thing can take less of the shove with `shove: 0.5` on its maker's description (paper,
  hats: a foot slides past them rather than kicking them across the room).
- **Heavy things** (a crate of 11 kg) stop the player. A bump hardly moves them;
  keep walking into one and it gives way after about a second (`physics.leanTime`), at most at
  `physics.pushSpeed`. That is `lean()`.

Thrown things hit loose things through Rapier as before. Everything stays carryable and
throwable. Things far away or still go to sleep and cost nothing; at most `physics.maxAwake` are
simulated at once (the farthest rest first).

## Paper, hats and anything else the air carries

A maker gives a thing `aero: { area, chord, cn, ct, lift, spinDrag }`. Each physics step, while
it is awake, out of the water and not held, the air on it is worked out as for a flat plate:
pushed hard when it falls face first, hardly at all edge first, at a point a quarter of the way
toward the leading edge. So a page dropped from 2 m swings, slides sideways and lands in about
1.3 s where a bottle takes 0.5 s. On a floor, a gust under the windward edge lifts it
(`floorLift`): the zone's wind (`b.draft()`) or a puff from the player sends it skating. Sheets
use Rapier's soft prediction so a page landing flat never passes through a floor.

Sounds: `paperSlide` (skidding flat), `paperFlutter` (falling and spinning), `standClatter`,
`hatPat`, `umbrellaClack`, `waterLap`.

## Water that answers

- **Wading and swimming** already ring the water (`water.js` keeps the player's rings and the
  ripple grid on the GPU). No shader is rebuilt: the rings are uniforms.
- **Things landing** in water splash and ring it (`onSplash` in `play.js`).
- **Floats** (lifebuoy, planks, a sheet of music) drift on the water's flow at their spot:
  `current` plus `swirl`, a slow loop round the middle of the pool, clockwise seen from above
  (negative: the other way). Set it on the water def: `b.water({ id, ..., swirl: 0.025 })`. A
  float also turns slowly its own way (`physics.floatTurn`). When a float is pushed faster than
  `physics.wakeSpeed`, it leaves small rings behind it.
- **Any code can ring the water**: `game.water.ripple(x, z, radius, height)` (height negative
  pushes the surface down, as a thing dropped in does). Rings that reach the edge of the pool
  play a quiet lap there.

## Air you can see

`game.air` holds twelve puffs. Walking faster than `air.minSpeed` leaves a puff every
`air.stride` metres at chest height: the air pushed ahead of you rolls round behind you. A thing
landing (`air.knock(pos, speed, size)`) pushes the air out sideways. The dust shader moves each
speck by the puffs near it and carries all of it with the wind at the eyes. `air.velocityAt()`
is the same air for the physics, so paper on the floor lifts in the wind of a door and in the
wake of a person walking past.

## Worked example: the Kursaal

The Kursaal's files are not changed by this work. To hook it up:

1. **The flooded stalls** (water surface y = -0.25, floor raked from -0.4 to -2.2). Give the
   stalls' water a slow loop, `swirl: 0.02`, and a faint pull toward the pit,
   `current: [0, 0.01]` (or the direction the pit lies in): programmes and leaves then gather
   slowly at the front, as they would.
2. **The orchestra pit** (14 x 4 m, floor -4.2): the music stands and chairs that stand on its
   floor are under 4 m of water and need not be loose; the ones at the pit rail and on the
   stage are. Place them with `musicStand()` and `chair()` in `LooseSet`s (one set per kind,
   one draw call per material), as `greatHall.props.js` does:
   `const stands = set(musicStand(), { iron: M.iron }, 8); put('stand1', stands, x, S.height + 0.001, z, yaw(a));`
3. **Sheet music and programmes**: `sheet('music')` and `sheet('programme')`, painted with
   `sheetTexture(kind, seed)`. On the stage floor and in the boxes they lie flat
   (`y = floor + Mu.height + 0.0005`); on the water put them at `level + 0.01` and they float;
   `physics.settle()` at loading (`main.js`) sets them at their own depth at once. A few on the stage near
   the broken laylight or the stage door blow about in its draft.
4. **Materials**: a map-only standard material for the paper (as the canvas ones) and a tinted
   copy of an existing wood or metal one for the rest, so no new shader program is needed.
5. **Ids** for every thing (`kursaal.stand3`, `kursaal.programme7`) so a prompt can name them.

Loose things are not in the lightmap fingerprint, and neither is `swirl`/`current`: adding them
needs no rebake.

## What it costs (Great Hall, q=medium, `tests/e2e/motion-b.js`)

At the last run (with the wind, cloth and hanging things of `docs/motion.md` also on): the
JavaScript for air, dust, paper air, wakes, paper sounds and laps took 0.07 ms a frame on average;
at most 263 draw calls and 569 045 triangles at the bookmarks; shader programs 86 before and after;
at most 10 things awake. Pictures: `shots/motion-b/` (rings round a wading player, a page mid-fall).
