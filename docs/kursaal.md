# The Kursaal: design brief (P1)

The first zone of the new photoreal direction. Read this before building it.

## Its story, told by the room

- 1912: the spa town opens its Kursaal, a Belle Époque concert hall built for 1,100 people:
  - gilded plaster balconies and red velvet seats;
  - a coffered ceiling around an oval glass skylight;
  - a marble foyer with an imperial staircase.
- 1958 refit:
  - brass wall lights, a glass-and-brass ticket kiosk, terrazzo in the vestibule;
  - new signs ("Parterre", "Balcon", "Vestiaire"; we write them in our own made-up town's language,
    French-flavoured);
  - stage lighting, and a stage manager's box.
- 23 March 1979, the night of the last concert: the warm spring under the town broke into the
  cellars during the second half. The audience left; the musicians left their instruments. The
  water rose over the stalls and never went down again. The building was closed "temporarily".
- Now: a late-September evening at golden hour, 47 years later. Quiet and warm, a little eerie,
  beautiful. Everything says that people left in a hurry and meant to come back.

## Rules for the look

- **Photoreal at eye level.** Every surface within 3 m of the player has:
  - a photographic material (CC0 PBR set);
  - wear: decals for grime, water lines, cracks, peeling paint, mould at the waterline, dust on
    horizontal surfaces;
  - small objects.
- **Nothing flat or empty at eye level.** Every wall gets skirting, dado and cornice profiles.
  Every opening gets architraves. Every edge gets a bevel.
- **Real scale.** Use the numbers below. Doors are 2.3–2.6 m high, steps rise 16 cm and run 30 cm,
  handrails are 0.9 m high, and seat rows are 0.85 m apart.
- **Light:**
  - static light is baked (`tools/bake/`);
  - the sun comes from the west, low and warm, through the foyer's arched windows and the
    auditorium's oval skylight (some panes broken: a beam falls on the water);
  - lamps are baked as a separate layer so they can switch.
- **Water is the star:**
  - murky green-brown, still, mirror-like;
  - floating leaves, feathers, sheet music, programmes;
  - caustics dancing on the proscenium and balcony fronts;
  - rows of red seat-backs rising out of it.
- **Our own place:** no layout, art or object copied from any other game.

## Detail density (measured, not felt)
The quality bar ships about 290 texture sheets (74 MB): a different worn surface in each room,
plus dozens of sheets of printed ephemera, litter, signage and props. Our first hall had about 8 MB.
Detail is what makes a place believable, so the Kursaal gets numbers:
- **Texture budget:** up to 30 MB for the zone (textures plus lightmaps), loaded when you come near.
- **Unique art sheets: at least 30**, for example:
  - posters of the 1978/79 season, programmes, tickets, sheet music, the cue sheet;
  - newspapers, notices on the call board, labels, signage, wallpaper borders, photographs.
  - Printed matter is drawn by code on a canvas (type, layout, ageing: fold lines, foxing,
    water rings, sun fading).
  - CC0 photo surfaces cover the materials; generated pictures only where neither works (within the
    credit budget).
- **Objects: at least 400 placed things** in the zone (instancing counts each copy).
- **Within 3 m of every bookmark, at least 12 distinct things.**
- **Every 3 m of wall at eye level has at least 3 details:**
  - a stain or water line;
  - a fixture: a light, a sign, a radiator, a pipe, a frame, a door;
  - an object left there.
- **Three layers on every surface:**
  - the photo material;
  - wear, by code: dirt in corners and under ledges, water lines with a tide mark at the old
    flood height, drip streaks under every window and cornice, scratches on floors along walking
    lines, dust on every upward face;
  - things on top.
- **Clutter by rules, then placed by hand where the story needs it:** papers drift into corners
  and against steps, leaves gather on the water's edge and in doorways, plaster lies under the
  cracks it fell from.

## Target machine
Built to run hard on a MacBook Pro with an M5 Pro chip (`q=ultra`: 60 frames a second at full
resolution, the AGENTS.md ultra budget). It must still play well on an ordinary laptop (`q=medium`).
Test on both presets.

## Techniques worth taking from big modern games
- Wet floors and puddles with screen-space reflections; water as a mirror.
- Light shafts through haze.
- HDR sky lighting (`assets/skies/`) with exposure that adapts as you walk from the dark stalls into
  a sunbeam.
- Dense small decals; contact shadows under every object.
- A film-like camera finish: halation, grain, a slight lens falloff.

## Layout (metres; y = 0 is the foyer floor, +x east, +z south, entrance on the south)

### 1. Portico and vestibule
- Steps up from the street (later the square): 5 steps to y = 0, across a 14 m wide portico with
  4 columns.
- Three pairs of doors; the middle pair is ajar.
- Vestibule (14 × 6 m, ceiling 5 m):
  - terrazzo floor with a compass rose;
  - the 1958 ticket kiosk (glass and brass, with a rusty cash drawer open);
  - glass display cases holding faded posters of the 1978/79 season (our invented programmes and
    composers);
  - a rack of programmes;
  - a "Ce soir" board with letters missing.

### 2. Grand foyer
- 24 m wide × 14 m deep, double height at 11 m.
- 8 marble columns and a mirror wall on the east side: mirrors are real-time reflections. If the
  budget allows, use a planar mirror as the pool does; otherwise a baked cube probe.
- **The imperial staircase:** one flight up the middle to a landing at y = 2.6, then two flights
  back to the balcony level at y = 5.5.
- Chandeliers: three. The middle one has fallen and smashed on the floor; crystals are scattered
  and catch the sun.
- Cloakroom counter (west):
  - numbered hooks and one coat still hanging;
  - a hat;
  - a bowl of numbered tickets.
- Bar (east):
  - glasses and an ice bucket;
  - a bottle on the counter;
  - an espresso machine (1958) under dust.
- A grand piano under a dust sheet.
- Water: puddles a few cm deep on the north side by the auditorium doors, leaves blown in.

### 3. Auditorium (horseshoe)
- Inner width 24 m; 26 m from the proscenium line to the back wall.
- **Stalls floor:** raked from y = -0.4 at the back to y = -2.2 at the front.
- **Water surface:** y = -0.25, so the stalls are flooded:
  - about 0.15 m deep at the back, where seat backs stand clear;
  - about 1.95 m deep at the front, where seat backs are under water;
  - swimming begins about one third of the way down.
- **Seats:** 24 rows × about 26 seats, 0.85 m row pitch, centre aisle and two side aisles. Cast-iron
  standards, red velvet seat and back, brass row letters. Instanced. Some seats are broken or
  tipped; a few cushions float.
- **Orchestra pit:**
  - 14 × 4 m, floor at y = -4.2, so about 3.95 m of water;
  - submerged music stands, chairs and a timpani;
  - a cello case floating, half sunk;
  - a dive target: a token and the first score page.
- **Dress circle** at y = 5.5 and **upper circle** at y = 10:
  - gilded plaster fronts with cartouches, slightly cracked;
  - stepped seating;
  - stage boxes, 3 per side per level, with velvet curtains (one torn).
- **Ceiling:** coffered, at y = 17 over the stalls, with a 10 × 7 m oval laylight of glass panes.
  Several panes are broken, with ivy. One sun beam falls through the haze onto the water.
- **Central chandelier:** 3 m across, still hanging, unlit, swaying very slightly.
- **Proscenium arch:** 13 m wide × 10 m high, gilded, with the town crest (a spring and a lyre, our
  own).
- **Fire curtain:** half lowered at the start.

### 4. Stage
- Stage floor at y = +0.6, above the water; water laps at the lip.
- 20 m wide × 14 m deep; warped planks.
- **The last concert's set:**
  - orchestra chairs in a semicircle, music stands, sheet music;
  - the conductor's podium with the score open at the page where they stopped;
  - a harp under a cover;
  - a double bass lying on its side.
- **The water organ** stands on the back wall: 9 m tall, brass and timber pipes, its console stage
  left.

### 5. Backstage and fly tower
- Wings with flats and props.
- **The stage manager's box** (stage right):
  - a 1970s radio, a thermos and a cup;
  - the cue sheet of the last night;
  - a clock stopped at 21:47.
- Call board with the last notices.
- **Fly tower** 24 m high:
  - two fly galleries at y = 8 and y = 14, connected by iron stairs;
  - the grid at y = 22;
  - ropes and counterweights;
  - a catwalk across the stage.
- Climbing route: wing ladder → fly gallery 1 → catwalk → fly gallery 2 → grid, which looks down
  through the gaps onto the stage and the water.

### 6. Upper floors
- Dress-circle corridor with doors to the boxes, a small bar and a window onto the square.
- The upper circle is reached by a back stair; at the top there is a projection or lighting booth
  with an old follow-spot.

## What to do in P1 (a small, complete loop)

1. Enter. Explore the foyer and the auditorium; swim the stalls and dive the pit.
2. The fire curtain is half down and the stage is dark.
   - Find the fuse in the stage manager's box: reach it by swimming to the stage and climbing up
     at stage right.
   - Switching the stage work lights on (the lamps layer) also powers the curtain winch.
   - Turn the winch (hold E) to raise the fire curtain, revealing the organ in light.
3. Play the organ console: one key sounds (the rest come later in the game).
4. Collect 8 tokens and the first 2 score pages hidden around the hall:
   - one on the grid;
   - one in the pit;
   - one in a stage box.

## Physics objects (P0 engine)
Seats you can tip, music stands, chairs on stage, bottles and glasses at the bar, chandelier
crystals, floating cushions, programmes, a cello case, planks, and a lifebuoy by the pit rail.
Doors on hinges: the vestibule doors and the box doors.

## Sound
- **Room:** a large, warm reverb (about 2.4 s) in the auditorium; a drier, brighter foyer.
- **Water:** drips into water and the slow slap at the stage lip.
- **Life:** pigeons in the laylight; a faint radio hiss in the stage manager's box.
- **The organ:** one low pipe that breathes when the curtain is up.

## Bookmarks (`b.marks`)
`portico`, `vestibule`, `foyer`, `stair`, `doors` (the auditorium doors), `stalls` (eye level at
the water), `fromStage`, `dressCircle`, `laylight` (looking up), `pit` (under water), `flyGrid`,
`organ`, `smBox`.

## CC0 assets already fetched
Run `python3 -I tools/cc0/fetch.py` (manifest: `tools/cc0/manifest.json`); load them with
`src/engine/textures/photo.js`:
- **Surfaces** (`assets/surfaces/`):
  - `marble_white`, `marble_floor` (black-and-white squares), `terrazzo`, `parquet`;
  - `velvet`, `damask`;
  - `plaster_painted`, `plaster_damaged`, `paint_peeling`, `stucco`, `wallpaper_decrepit`;
  - `stage_boards`, `planks_dark`, `carpet_dirty`, `tiles_dirty`, `iron_rusty`, `concrete_old`;
  - `gold_worn`, `moss`, `cobbles`, `roof_tiles`.
- **HDR skies** (`assets/skies/`): `golden_hour` (the main one), `sunset_clouds`, `dusk`, `overcast`.

## CC0 assets to look for (Poly Haven / ambientCG)
- **Surfaces:** marble (white veined, dark green), terrazzo, oak stage planks, red velvet, gold leaf
  or brass, painted plaster (cream, with damage), wallpaper (damask), cast iron, rusty metal, glass,
  carpet (worn red).
- **Models:** chairs, tables, piano, chandelier or lamps, bottles and glasses, radio, books and
  paper, crates, ropes, ladders, instrument cases.
- Everything else is built by code with the kit.
- Every downloaded file gets a line in `assets/SOURCES.md`.
