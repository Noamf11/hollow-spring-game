# The town quarter: design brief (P2)

The second area of the photoreal direction covers three parts:
- the square in front of the Kursaal, with Rue du Parc running west from it;
- the street block behind the baths;
- a route over the roofs between them.

Read this, `docs/story.md`, `docs/kursaal.md` and `AGENTS.md` before building it. The story, the
cast and the missions come from `docs/story.md`. This brief places them. Every point where two parts
meet is written down once, in `src/world/zones/town.layout.js`, a new file like `kursaal.layout.js`
that imports `K` and holds the numbers below.

## Its story, told by the place

- 1910 to 1912: the quarter is built in one go around the warm spring of Aiguecreuse-les-Bains.
  - 1910: the baths open over the spring. The Great Hall is in the middle, the steam rooms are to
    the west, and the boiler house and laundry are to the south-west. The public comes in from the
    street on the south.
  - 1911: the hotel across the street. A glazed footbridge joins it to the baths' laundry, so
    guests can cross in their robes and clean towels can go over every morning.
  - 1912: the Kursaal (opened 21 September), and the square between it and the baths: the
    bandstand, the Lyre Fountain, the colonnade with its café and shops, and the tram line from the
    station.
  - The buvette, a round glass-and-iron pavilion where guests drank the warm water, is built by
    the Kursaal steps over Adèle Fontanieu's sealed underworks.
  - Every evening at dusk the organ plays the Sigh. You can hear it on the square, and the people
    on the square stop to listen. The echo *Dusk on the square* replays one of those evenings.
- The 1958 refit:
  - the wave hall is added to the baths' east side;
  - new tram cars in cream and oxblood;
  - electric bulbs in the 1912 lamp posts;
  - the café's espresso machine;
  - neon signs: the hotel's name and the pharmacy's green cross;
  - all ironwork painted bottle green.
  - The Sigh stops being played.
- Friday 23 March 1979, the night of the spring concert:
  - 18:30: the shops close and their roll shutters come down. The photographer's shutter jams
    halfway.
  - 20:00: the café in the colonnade is full before the concert. The concert tram waits at the
    terminus to take the audience home at 22:15.
  - 21:47: the water breaks into the Kursaal's cellars and rises over the stalls. In the same
    minute it floods the transformer kiosk in the square's low corner. Every electric clock in the
    quarter stops at 21:47: the tram stop's clock, the hotel's lobby clock and the pharmacy's wall
    clock. The tram's lights go out, and it never moves again.
  - That night: the audience wades out of the Kursaal and crosses the square in the dark. They drop
    programs, tickets, a glove and an umbrella, and leave one shoe on the tram's step. The café
    empties in the middle of a chess game, at move 31. The tram driver leaves his cap on the
    controller.
  - 24 March, 05:30: the morning paper arrives anyway. Its bundles stay tied up at the kiosk by the
    tram stop. A notice closing the quarter "temporarily" goes up on the advertising column, over
    the season's posters.
- After that:
  - The baths and the Kursaal stay closed, and the season is cancelled.
  - The hotel shuts on 31 March. Its last guests leave the luggage cart jammed in the revolving
    door, and the doorman bolts the door behind them.
  - Over the next years most of the town leaves. In 1981 the hotel's keys go to the Garage du Parc,
    with everyone else's.
  - Nobody clears the square. At first the closure order keeps people out, and later nobody comes
    back to do it.
- The water never went down.
  - The square's low corner and the street's east end are still flooded.
  - The Lyre Fountain has overflowed for 47 years and grown a skirt of travertine: terraces of
    cream, orange and rust stone, a hand thick, spreading over the paving and the tram rails into
    the low corner, where the warm water steams.
- Now: the same late-September evening as in the Kursaal, at golden hour. The plane trees planted
  in 1912 are 25 m tall and dropping their first yellow leaves.
  - Five people stayed, and they live among the 1979 things without moving them. Lucienne's piano
    shop and Théo's pâtisserie are open on the square, Odette's garage is open on Rue du Parc,
    Inès plays on the bandstand, and Gaston sits on the Kursaal steps.
  - Their places are the only tidy, lit, present-day corners in a quarter that stopped at 21:47.

## Rules for the look

- **Photoreal at eye level.** Every surface within 3 m of the player gets three things:
  - a photographic CC0 material;
  - wear;
  - small objects.
  These are the Kursaal's rules, applied outdoors.
- **No bare facades.** Every facade has:
  - a plinth, a string course at every floor, and a cornice;
  - architraves and sills on every window, with a drip stain under each sill;
  - a gutter, with a downpipe every 8 to 12 m and a stain down the wall beside each one;
  - shutters on every upper window: 40 % open, 40 % closed, 10 % hanging from one hinge, 10 % gone;
  - something behind every window: curtains, a lamp or a plant, shown by interior mapping (see
    "Techniques"). One window in ten stands open.
- **Real scale.**
  - Floor heights: shops and the hotel lobby 4.5 to 5.0 m, upper floors 3.8, 3.6 and 3.4 m.
  - Doors: 2.4 to 3.4 m high.
  - Steps: rise 0.16 to 0.18 m, going 0.30 to 0.35 m.
  - Railings: 1.0 m on balconies, 0.9 m on stairs.
  - Sidewalks: 3.0 m wide (1.2 m on Rue du Parc), with 0.15 m curbs.
  - Paving stones: 0.10 x 0.20 m, laid in fans.
  - Tram: meter gauge (1.000 m), rails set flush in granite, contact wire 5.9 m above the street.
  - Lamp posts: 4.5 m.
- **The lived-in places.** The places of the five who stayed are clean, warm-lit and present-day:
  - Pianos Bressolier and its back room;
  - Pâtisserie Lamourette and the flat above it;
  - the Garage du Parc;
  - the bandstand: a music stand and a violin case;
  - Gaston's spot on the Kursaal steps: a cushion and a thermos.

  They have a kettle, a radio, fresh flowers, a bicycle and handwritten price cards. Everything
  else is 1979 under 47 years of dust. At dusk their windows are the only warm lights until the
  lamps come on.
- **Light: where the low sun falls.**
  - At golden hour the sun is 16° up and 34° south of west (`env.js`, time 0; the vector toward
    the sun is (-0.797, 0.276, 0.537)). Shadows run 3.5 times a building's height toward
    east-north-east.
  - **Shade:** the Great Hall's long shadow covers the east half of the square, east of a line
    from the hall's north-west corner (-16.6, -22.6) to about (24, -50). The steam wing shades a
    band about 13 m deep along its north face.
  - **Sun:** it stays on the Kursaal's front, the buvette, the bandstand, the café terrace and the
    whole north-west. It reaches the café terrace in stripes, through the colonnade and down Rue du
    Parc.
  - **Height rule:** to keep that, everything on the west side stays below 6.4 m above the paving.
    The colonnade and the buildings on the south side of Rue du Parc are one floor high.
  - The east row and the fountain are in blue shade under sunlit upper floors. The pâtisserie's
    warm window is the brightest thing there.
  - The street floor behind the baths is in shade, except for one blade of sun through the side
    lane, which lands on the flood. The roofs are where the last sun is.
  - At dusk only roof ridges, the chimney top and the Kursaal's parapet keep a red edge.
  - Check any place that must be in sun by casting a ray toward the sun, and look at the bookmark
    pictures.
- **Two waters.** The warm water is the fountain, the travertine, the low corner and the buvette's
  tap: clear and shallow, steaming, with orange and green mats in its runnels and caustics on the
  stone. The cold water is the street's flood: dark, still and mirror-like, with leaves and one
  floating hat, and no steam.
- **Plants, by rule.**
  - Six plane trees.
  - Birch saplings in gutters.
  - Purple buddleia on walls.
  - Ivy on 30 % of the colonnade's columns and on the boiler house.
  - Moss on north faces and roofs.
  - Grass in the paving joints within 2 m of walls and all over the low corner.
  - The spa park behind the colonnade and along Rue du Parc: an overgrown wood you only look into.
  - Drifts of plane leaves against every curb and step.
- **Color.**
  - Cream sandstone for the 1912 public buildings.
  - Faded plaster on the houses, each house its own color: ochre, rose, sage.
  - Bottle-green ironwork flaking to the 1912 black.
  - The tram in cream and oxblood.
  - The baths' green-glazed tiles, matching the Great Hall's.
  - The hotel in red brick with stone dressings.
- **Signs** are in the town's French-flavored language, as in the Kursaal: "PLACE DU KURSAAL",
  "RUE DU PARC", "RUE TIÈDE", "PIANOS BRESSOLIER", "PÂTISSERIE LAMOURETTE", "GARAGE DU PARC",
  "CAFÉ DU KURSAAL", "BUVETTE DE LA SOURCE", "HÔTEL DES CURES", "PHARMACIE DE LA SOURCE",
  "GRANDS BAINS".
- **Our own place:** no layout, art, name or object is copied from any other game.

## Detail density (measured, not felt)

| area | textures + lightmaps (MB, loaded when near) | new printed sheets | placed things | details per 3 m of wall at eye level |
|---|---|---|---|---|
| `town` (the square, Rue du Parc, the shops) | 32 | at least 22 | at least 600 | 3 |
| `baths` (outside and roofs) | 18 | at least 6 | at least 200 | 3 at street level, 1 on roofs |
| `street` (with the bridge and the pharmacy) | 30 | at least 16 | at least 400 | 3 |
| `hotel` | 22 | at least 10 | at least 300 | 3 |
| `bathsEntrance` | 12 | at least 4 | at least 120 | 3 |

- Within 3 m of every bookmark there are at least 12 distinct things.
- **Every 10 m of sidewalk** has at least one fixture: a lamp, bollard, trash can, bench, drain,
  manhole, hydrant or sign post. It also has at least four left-behind things: a bottle, a program,
  a glove, a crate, a newspaper or a dropped hat.
- **Every lived-in place** has at least ten present-day things, and nothing in it is dusty.
- **Every 25 m² of roof** has at least one feature: a chimney with its pots, a vent, a skylight, a
  1970s TV antenna, a water tank, a hatch or a sapling. Every gutter has moss and leaves.
- **Three layers on every surface**, as in the Kursaal: the photo material; wear by code (dirt in
  corners and under ledges, the flood's tide mark 0.45 m above the low corner's water and the
  street's water, drip streaks under every sill and cornice, wheel and foot wear along the walking
  lines, dust and leaves on every upward face); then things on top.
- **Printed matter:** at least 58 new sheets. Examples:
  - the score pages 3 and 4 of the Sigh, in the hand of the Kursaal's pages;
  - Lucienne's sheet music and tuning cards;
  - Théo's cake labels;
  - Odette's job tickets;
  - the tram's route board, timetable and the driver's duty sheet;
  - the café menu;
  - the hotel register and key tags;
  - pharmacy labels;
  - shop window price cards, enamel street signs and the closure notice;
  - Adèle's plaque.
  They are drawn by `tools/print/` as a second atlas set of up to 2 pages (5 MB). The Kursaal's 146
  sheets are reused where they fit (see "CC0 assets already in the repo").

## Target machine and budgets

The same targets as the Kursaal (AGENTS.md):

- `q=ultra`: a MacBook Pro with an M5 Pro chip, 60 frames a second at full resolution, at most
  900 draw calls and 3 million triangles per view.
- `q=medium`: an ordinary laptop, at most 300 draw calls and 600 000 triangles per view. It must
  still look complete.

Outdoors, more than one zone is drawn at once, so each zone gets its own share. Each zone is split
into **cells** (see section 8 of the Layout). The numbers below are the cell's own cost at medium;
ultra may use three times the draw calls and five times the triangles.

| cell | draw calls | triangles |
|---|---|---|
| `town.low` (ground, furniture, props, people, everything below 4 m) | 95 | 190 000 |
| `town.high` (upper facades, roofs, tree crowns, the buvette's dome, the bandstand's roof) | 25 | 50 000 |
| `baths` (the whole outer skin of the baths block and its roof walks) | 55 | 120 000 |
| `street.low` | 90 | 180 000 |
| `street.high` | 25 | 70 000 |
| `hotel` | 90 | 180 000 |
| `bathsEntrance` | 55 | 120 000 |
| `kursaal.outside` (portico, facade, outer walls and roofs; P1 measures it) | 35 | 80 000 |
| shared: sky, water surfaces, print pages, player, helper, Attendant, townsfolk, echoes, co-op figures, post effects | 30 | 40 000 |

Views to measure with `node tools/shots.js --q medium --marks all` (sums at medium):

- **In the square** (`bandstand`, `fountain`, `tram`, `cafe`, `lowCorner`): town 120,
  `kursaal.outside` 35, baths 55 and shared 30 make 240 draw calls and about 480 000 triangles.
- **On the steam wing roof** (`steamRoof`): baths 55, all of the town 120 (only near the north
  parapet; `town.high` elsewhere), `street.high` 25, `kursaal.outside` 35 and shared 30 make at most
  265 draw calls and 550 000 triangles.
- **On the bridge** (`bridge`): street 115, baths 55 and shared 30 make 200. Within 6 m of the
  bridge door the hotel (90) is added, which makes 290 draw calls and 590 000 triangles.
- **In the street at the baths' door** (`bathFront`): street 115, baths 55, bathsEntrance 55 and
  shared 30 make 255.
- **At the doorways on the town's axis** (`northDoor`, `ticketHall`): the two zones on either side
  of the open door are drawn full. Measure the Great Hall's own count first
  (`--marks greatHall:nave`). If a doorway view is over 300, use these fixes in this order:
  1. Merge static props into the zone's material meshes instead of instancing them.
  2. Hide the far side's `detail` layer (decals and props under 0.5 m) until you are through the
     door.
  3. Show the door card instead of the far zone until you are within 4 m.
- **Lightmaps on the graphics card:** a fixed pool of 36 page layers. Pages are RGBM, 4 bytes a
  pixel: 2048 px at ultra (16 MB each, 576 MB in all) and 1024 px at medium (4 MB each, 144 MB).
- **Streaming:** no frame longer than 33 ms at medium while sprinting along the rooftop route or
  across the square. A new browser test, `node tests/e2e/stream.js`, walks both and prints the
  longest frame.

## Techniques worth taking from big modern games

- **Interior mapping** for every window of a room you cannot enter now: the Great Hall's west
  windows and vault seen from the roofs, the upper floors of the hotel and the houses, the
  Kursaal's foyer windows. A baked cube picture of the room sits behind the glass, with parallax.
  For the Great Hall and the Kursaal it is the real room, baked. The houses share six generic
  rooms: a bedroom, a parlor, an office, a stairwell, a storeroom and an empty room.
- **Door cards:** a baked picture of the room beyond each door between zones, shown until that zone
  is drawn.
- **Cascaded sun shadows** for the low sun. At 16° a 15 m facade throws a 52 m shadow, so there are
  two cascades: 0 to 30 m and 30 to 150 m, at 2048 px (4096 at ultra). The current single ±46 m box
  in `env.js` (`shadowHalf`) is too small outdoors.
- **Backlit leaves:** plane-tree leaf cards light through when the sun is behind them.
- **Steam and heat shimmer** over the warm water, as soft particles that glow in the sun.
- **Wet surfaces:** wet stone darkens; the travertine and the flooded street get screen-space
  reflections at ultra and the reflection probe at medium.
- **Aerial haze** toward the low sun, so the park and the far end of Rue du Parc fade into the gold.

## Layout (meters; +x east, +z south, y up, the Kursaal's coordinates)

- **Levels.** Street level is y = -0.9 (`K.street.y`). The 1910-12 public buildings stand on five
  steps of 0.18 m, so their ground floors are at y = 0: the Kursaal foyer, the Great Hall and the
  baths' entrance hall. The Great Hall's north door opens onto its dais at y = 0.45.
- **The town's origin O.** It is the middle of the square, on the paving under the bandstand's
  center: O = world (0, -0.9, -41). `docs/story.md` and the story's data files (`quests/town.js`
  and `dialogue/town.js`) give the town's places as offsets from O. In this brief:
  - every position is in world coordinates;
  - a position the story uses also has its offset, written as "rel (x, y, z)", where
    rel = world - (0, -0.9, -41).
- **The town's axis is x = 0.** In order along it:
  - the Kursaal portico;
  - the bandstand;
  - the Great Hall's north door, nave and south door;
  - the baths' entrance hall and street door;
  - the street.
- **The plan at a glance, north to south:**

| part | x | z |
|---|---|---|
| the Kursaal (P1) | -16.6..16.6 | -128..-50 |
| the square, with Rue du Parc to the west (zone `town`) | -58..52 | -50..-22.6 |
| the baths block (the Great Hall in its middle) | -52..40 | -22.6..32.6 |
| the street | -36..48 | 32.6..48.6 |
| the hotel and the shops (south row) | -36..44 | 48.6..64 |

### 1. The square (zone `town`, "Place du Kursaal")

The square's zone id is `town`. That way:
- the story's `town.*` ids, its `{ visited: 'town' }`, and the `{ zone: 'town' }` of its people
  and places need no change;
- `src/game/story/flags.js` keeps its zone list.

- **Meeting the Kursaal.**
  - The Kursaal's steps start at `K.street.z` = -60, between x = `K.steps.x0`..`x1` (-7..7).
  - `kursaal.front.js` (on the Kursaal branch) paves its forecourt at y -0.9 out to
    z = `K.street.z + 10` = -50. It ends the forecourt with a 12 cm curb (z -50.32..-50.02) and a
    row of bollards at z -51.1.
  - The square begins at z = -50. The curb and bollards stay. The forecourt's three invisible
    walls (x ±16..16.6 from z -86 to -50, and z -50..-49.4) come out.
  - In place of the side walls, the square builds the Kursaal gardens' railings: a stone plinth
    with a 1.9 m iron railing with spear tops, and chained gates. They run along x ±16.6 and along
    z = -50 for |x| from 16.6 to 32 (west) and to 34 (east). The gardens behind are overgrown and
    cannot be entered.
  - For the first 2 m, the square's paving uses the forecourt's material, so the seam is only the
    curb.
- **Ground.**
  - Granite paving stones at y -0.9 over x -32..52, z -50..-22.6.
  - The low corner: x 10..34, z -34..-23. The ground has sunk to y -1.30 at (22, -27), and still
    warm water stands at y -1.02, from 0 to 28 cm deep.
- **The bandstand** (`town.bandstand`).
  - Center O, rel (0, 0, 0). An octagon 9 m across (x -4.5..4.5, z -45.5..-36.5).
  - Its floor is at y 0.3 (1.2 m up) on a stone plinth, under a cast-iron and zinc roof: eaves at
    y 3.9, finial at y 6.2. The roof's wooden soffit throws sound back (Inès: "the best echo in
    town").
  - Seven steps (rise 0.171, going 0.30) on the south side, x -1.2..1.2, z -36.5..-34.4.
  - Seven cast-iron benches face it on a ring of radius 8.5, with none on the south where the steps
    are.
  - Inès stands on the floor; the echo *Dusk on the square* plays round it.
- **The buvette** (`town.buvette`, "Buvette de la Source").
  - Center B = (13, -0.9, -46), rel (13, 0, -5). It is near the Kursaal steps and in the sun.
  - A round pavilion, 7 m across (x 9.5..16.5, z -49.5..-42.5). Iron columns and glass walls, the
    glass frosted up to 1.2 m above the floor. A glass dome to y 5.6 and a lantern to y 6.8.
  - Its floor is at y -0.6 (two steps up). The door faces the bandstand, on the south at
    (13, -0.6, -42.5).
  - In the middle stands a round marble counter, 2.0 m across, top at y 0.45. On it are the brass
    spring tap and a rack of 40 numbered porcelain spa cups.
  - **The tap** `town.tap`: (13, 0.45, -46.8), rel (13, 1.35, -5.8).
  - **The grating** at the foot of the counter on its north side: (13.35, -0.4, -46.95),
    rel (13.35, 0.5, -5.95). Loose, 0.45 m wide and 0.40 m high. Under the floor is a 0.6 m service
    void (y -1.5..-0.6).
  - **The hatch** `town.hatch`: 1.0 x 1.0 m in the floor north of the counter, at (13, -0.6, -48.3),
    rel (13, 0.3, -7.3). Its bolt is under the floor at (13.6, -1.0, -48.3).
  - Under the hatch is a brick shaft with a ladder. P2 builds the first 3 m and a landing; P4's
    underworks continue it.
  - **Adèle's plaque** is on the plinth beside the door at (14.3, -0.3, -42.6), under the dome's
    cornice where the pigeons sit. It reads "Buvette de la Source, 1912. A. Fontanieu, ingénieure
    des eaux", and is streaked white.
- **The Lyre Fountain** (`town.fountain`).
  - Center (22, -36), rel (22, 0, 5). Basin radius 5.0 m inside, with a 0.5 m stone rim whose top
    is y -0.45 (good for sitting).
  - Basin floor at y -1.2, with old coins on it. Water brim-full at y -0.47.
  - In the middle, a rock of tufa with a bronze lyre rising from it (the town crest), top at y 3.3.
    Warm water pours from three mouths in the rock and steams lightly.
  - The travertine skirt leaves the rim's south-east quarter. It runs in terraced lobes over 12 m,
    across the tram rails, into the low corner's water. Its rimstone dams are 5 to 15 cm tall, with
    2 cm of warm water on them.
- **The tram.**
  - A single track runs on centerline z -29.0 (rails at -29.5 and -28.5) from the east road to a
    buffer stop at x -26. It passes 1.6 m north of the foot of the Great Hall's perron.
  - The stranded car, no. 12, 1958, is 13.0 m long and 2.2 m wide: x -25..-12, z -30.1..-27.9. Its
    floor is at y -0.05 and its roof at y 2.25.
  - Route board "1 GARE - KURSAAL". The folding doors on the north side are open: front at
    x -23.5, rear at x -13.5. The trolley pole is down.
  - The overhead line has masts at x -8, 10, 30 and 48, all on z -31.4, with the contact wire at
    y 5.0. It has snapped west of the mast at x -8, and the loose wire lies across the car's roof
    and coils on the paving.
- **The tram stop "Kursaal".**
  - An iron and glass shelter at x -24..-18, z -32.8..-31.2, roof at y 1.7.
  - A post clock at (-21, -33.4), stopped at 21:47.
  - A trash can at (-18.5, -33.4), top at y 0.0.
  - The newspaper kiosk at (-12, -36): hexagonal and shuttered, with the tied bundles at its door.
- **The colonnade** ("la Galerie"). Along the whole west side: x -38..-32, z -50..-22.6.
  - Tuscan sandstone columns, 0.55 m across, on the front line x -32.4 and the back line x -37.6:
    10 bays of 2.74 m, numbered from the north.
  - Columns to y 3.5, entablature to y 4.3. The flat lead roof walk is at y 4.6, with a 0.9 m stone
    balustrade on the square side (top y 5.5).
  - The front 3 m (x -35..-32) is the covered walk. The back half of the bays holds:
    - bays 1 and 2 (z -50..-44.52): the **Café du Kursaal**, a glazed unit with its counter, the
      1958 espresso machine and mirrors;
    - bays 3 and 4 (z -44.52..-39.04): **Pianos Bressolier** (below);
    - bays 5 and 6 (z -39.04..-33.56): open through. This is the mouth of Rue du Parc;
    - bays 7 to 10 (z -33.56..-22.6): closed at the back by the garage's side wall, painted with a
      faded 1958 advertisement.
  - Glass faces the park as well as the square, so the low sun crosses the café and the piano shop.
  - Pigeons live in the coffered ceiling. The south end of the colonnade touches the steam wing's
    north wall.
- **Pianos Bressolier** (`town.pianoShop`).
  - The shop is the glazed unit at x -38..-35, z -44.52..-39.04: gold letters and a dusty upright
    piano in the window.
  - The door at (-35, -0.9, -41.8) opens onto the colonnade's walk.
  - **The back room** (`town.backRoom`): x -44..-38, z -44.52..-39.04, floor y -0.9. It stands on
    the park's retaining wall, with a west window over the park that lets the sun in.
  - The back room holds three uprights, a baby grand, six piano benches and Lucienne's tuning
    bench.
  - **Score page 3** is inside the third piano bench, `town.pianoBench`, at (-42.8, -0.9, -40.0),
    rel (-42.8, 0, 1.0).
- **Rue du Parc.**
  - It leaves the square to the west through bays 5 and 6: x -58..-38, z -39.04..-33.56, ground
    y -0.9. It has 1.2 m sidewalks and a 3 m roadway.
  - North side: the back room's south wall, then the park railing (x -58..-44). The park lies 2 m
    lower (y -2.9).
  - South side: the **Garage du Parc**, x -52..-38, z -33.56..-24. One floor, roof at y 4.5 (the
    height rule), with "GARAGE DU PARC - TOUTES MARQUES" (all makes) in painted letters.
    - The workshop door is 3.5 m wide at x -45.
    - The old petrol pump stands on the sidewalk at (-48.5, -0.9, -34.3), rel (-48.5, 0, 6.7).
  - West end, x -58: the park gates, chained. Beyond them the park's avenue is overgrown and is the
    boundary.
  - Every edge over the park has a railing with spear tops, too narrow to stand on and too high a
    drop to vault, so the park stays scenery.
- **The east side** is a row of four-floor houses, x 34..48 with eaves at y 15, in the hall's shade
  at golden hour. From the north:
  - a tobacconist and newsagent (z -50..-46), shuttered;
  - a florist (z -46..-42), shuttered;
  - **Pâtisserie Lamourette** (z -42..-35, below).
- **Pâtisserie Lamourette** (`town.patisserie`).
  - The shop is x 34..40 and the bakehouse x 40..42, floor y -0.9. The door is at (34, -0.9, -38.5)
    in a front of green tiles and gold letters, with bains-de-mousse cakes in the window.
  - The flat above has its floor at y 3.6.
  - The yard behind it, x 42..50, z -42..-35, opens from the east road through a gate at
    (46, -0.9, -35).
  - **The outside stair** (`town.backStair`) climbs the back wall (x 42.0..43.0) from the yard at
    z -35.7 north to a landing at y 3.6 (z -42..-41). It has 25 risers of 0.18 m with a going of
    0.22 m.
    - Its third step is broken and hangs from one bracket, and the two below it have rotted away.
      The first step you can stand on is the fourth, 0.72 m up: a mantle (`mantleMin` 0.45).
    - The flat's back door is at (42, 3.6, -41.5).
  - **Score page 4** hangs framed above the old enamel range in the flat's kitchen, `town.framedPage`,
    at (41.7, 5.2, -38.0), rel (41.7, 6.1, 3.0).
- **The café terrace**: x -30..-14, z -49..-43, in front of the café, under two plane trees.
  - Ten round tables and thirty chairs.
  - The chess game stopped at move 31.
  - Glasses dried where they stood.
- **The east road.** It leaves the square at x 34..52, z -35..-22.6 with the tram track. At x 52
  it dips under a stone railway viaduct into dark water up to the arch's springing. That water is
  the boundary.
- **The south side** is the baths' north front, built in the `baths` zone.
  - In front of the Great Hall's north door is a perron in this zone: x -4..4, z -25.0..-22.6, at
    y 0.45.
  - Eight steps lead down to the square (rise 0.169, going 0.30) over z -27.1..-25.0.
- **Things on the square.**
  - Six plane trees, at (-24, -48.5), (-17, -48.5), (30, -47), (30, -41.5), (42, -33.5) and
    (50, -33.5).
  - The advertising column at (-8, -48.5): 1.2 m across and 3.4 m tall, with the 1978/79 season
    posters and the closure notice.
  - The transformer kiosk at (30, -25), standing in the water. Its door is blown open, with scorch
    marks and a tide line.
  - The restoration scaffold, x -32.0..-30.2, z -50..-46.5, in front of the café (see section 4).
  - Drains, and manhole covers with the town crest.
- **Lamps.**
  - Group `posts`: eight lamp posts on a ring of radius 11 round O, and two beside the perron steps
    at (±5, -26.5).
  - Group `colonnade`: ten hanging lanterns, one per bay.
  - Group `shops`: the piano shop's and the pâtisserie's own lights, which are on whenever their
    people are there.
  - Group `garage`: the garage's workshop lamp.

### 2. The baths seen from outside (zone `baths`)

The whole outer skin of the baths block is one zone: x -52..40, z -22.6..32.6, without the Great
Hall's box (x ±16.6, z ±22.6) and the entrance hall's box (x ±10.3, z 22.6..32.6). Its roofs are
where most of the rooftop route runs. P4 builds the rooms inside the wings. P2 builds only their
outsides, and puts interior mapping behind their windows.

- **The Great Hall's outside.**
  - The north gable on the square (to y 14.9) gets a stone facing 0.08 m proud of the hall's wall,
    with pilasters, a cornice at y 10.4, a coping, a clock (stopped at 21:47) and the north
    stained window.
  - At dusk, if `greatHall.lampsOn`, that window glows out over the square.
  - The vault from outside (y 10.4..14.4) has glazing bars, a ridge, broken panes, ivy and lead
    gutters at y 10.4. You can look at it from the roofs but cannot walk on it.
- **The steam wing.**
  - x -38..-16.6, z -22.6..22.6. Its floor is y 0 and its roof walk y 5.4: lead, with duckboard
    paths.
  - Parapets with a 0.45 m coping, top at y 6.0. The roof sits 0.5 m below the sills of the Great
    Hall's west upper windows (y 5.9), so the evening sun still reaches them.
  - Three glass domes centered at x -27.3, z -12, 0 and 12: radius 3.0, crown y 7.6. The middle one
    is broken, covered with a wire safety mesh you can stand on, with steam rising through it.
  - The collapsed bay: z 4..8.5 across the whole roof. The lead has sagged into a steep, slick
    trough 1.5 m deep. The trough is solid; the steam room under it is P4. Two ways across:
    - the west coping (0.45 m wide, y 6.0);
    - a lead flashing ledge against the Great Hall's wall (0.4 m wide, y 5.6, x -17.0..-16.6),
      which looks into the hall through its windows.
  - A timber water tank on iron legs at (-34, 14), lid at y 7.4. Chimney stacks at (-36, -6) and
    (-36, 18), to y 8.5.
- **The boiler house and laundry.**
  - x -38..-10.3, z 22.6..32.6. The street floor is at y -0.9 and the laundry floor at y 4.4.
  - The roof walk is at y 6.8, with a parapet coping at y 7.4.
  - The chimney stands at (-28, 27.6): 3.2 m square at its base, tapering to y 30. It is the
    quarter's landmark, seen from the square over the steam wing.
  - A gate in the south parapet at x -21..-18 stands open onto the footbridge.
- **The baths' street front.**
  - x -10.3..10.3 on the street at z 32.6: two floors and an attic, cornice at y 12.0, the name
    "GRANDS BAINS" in bronze letters, and panels of green-glazed tiles.
  - **The Great Hall's entrance on the street:** the hall's own entrance, its south door (x 0,
    z 22.3, 3.0 m wide, 2.7 m high, floor y 0), opens into the entrance hall. On the same axis,
    10 m further south, the baths' street door (x 0, 2.4 m wide, 3.4 m high plus a transom, sill
    y 0) stands in the street front at z 32.6.
  - This is the way the player came in before the game starts, with Blandine's key. Both doors
    stand open from the start.
  - In front of the street door is a 1.0 m landing (z 32.6..33.6, y 0), then five steps of 0.18 m
    with a going of 0.35 m down to the sidewalk at z 35.0, between x -5 and 5.
  - East of the steps, at counter height, is the oak towel hatch (x 6.0..6.42, y 0..0.38).
- **The east side and the wave hall** (P4 inside):
  - the offices on the street, x 10.3..40, with shuttered ground-floor windows;
  - the 1958 wave hall, x 16.6..40, z -22.6..22.6: its north face on the square, eaves at y 9.0
    and a glass shed roof to a ridge at y 13.
- **West of the steam wing:** the garage's back yard (x -52..-38, z -24..-22.6) and a service lane
  going south to Rue Tiède. The lane is closed at both ends by the 1979 fire brigade fence.

### 3. The baths' entrance hall (zone `bathsEntrance`)

- **Shell:** x -10.3..10.3, z 22.6..32.6, so the room is x -9.7..9.7, z 22.6..32.0. Its north
  wall is the Great Hall's south wall. The floor is at y 0, in the hall's terrazzo.
- **Three bays.**
  - Center, x -4.7..4.7: domed, on pendentives from y 7.0, crown at y 11.5, with a 1.6 m glass
    oculus and a puddle under it.
  - West, x -9.7..-4.7: the cloakroom, with 24 tall lockers.
  - East, x 4.7..9.7: the waiting room, and the laundry counter under the towel hatch.
  - Side-bay ceilings are at y 5.5.
- **In the middle:** the ticket booth at (0, 27.3), 2.4 x 1.6 m, mahogany and brass. The last
  ticket is half torn off its roll. Brass turnstiles stand at (±2.6, 27.3), with the tariff board
  above.
- **Smaller things:** the street door's iron night bar on the floor where it was lifted off, stacks
  of mildewed towels, a lost-property shelf, a child's rubber duck, and a hook by the street door
  for Marcel's lantern after the finale (a suggestion in `docs/story.md`).
- **The service door** to the boiler house in the west wall at z 30 is locked (P4).
- **Lamps:** group `dome`, eight globes.

### 4. The rooftop route (square to street, over the baths)

The route uses only the existing ledge physics (`src/physics/ledge.js`) and the numbers in
`src/tuning.js`. The player is a capsule 0.3 m in radius.

- Standing climbs ("mantles") go from 0.45 m (`mantleMin`) to 2.15 m (`mantleReach`). The edge must
  be within 0.8 m of your center when standing, or 0.62 m in the air.
- Steps up to 0.38 m happen automatically (`stepHeight`).
- You vault a railing only if the drop behind it is at most 0.6 m (`vaultDrop`).
- Narrow tops at least 0.14 m deep count as walkable.
- A full jump rises 1.15 m and lasts about 0.64 s, which covers about 2.1 m walking and 3.7 m at a
  sprint.

The route keeps every climb at 2.0 m or less and every gap at 1.2 m or less. The one optional jump
is 1.1 m. It is about 105 m long and takes 2 to 3 minutes.

| # | from | to | change | move |
|---|---|---|---|---|
| 1 | square paving, y -0.9, at the scaffold (-31.1, -48) | scaffold lift 1, y 0.9 | +1.8 | mantle |
| 2 | lift 1 | lift 2, y 2.7 | +1.8 | mantle |
| 3 | lift 2 | colonnade roof walk, y 4.6 (balustrade taken down over bays 1 and 2) | +1.9 | mantle |
| 4 | roof walk | its south end, over the mouth of Rue du Parc | 0 | walk 27 m |
| 5 | roof walk | steam wing parapet coping, y 6.0, 0.45 wide | +1.4 | mantle onto a narrow top |
| 6 | coping | steam wing roof, y 5.4 | -0.6 | step down |
| 7 | the collapsed bay z 4..8.5 | west coping (y 6.0) or the flashing ledge on the hall's wall (y 5.6) | +0.6 / +0.2 | balance 4.5 m |
| 8 | steam wing roof at z 22.6 | boiler house parapet coping, y 7.4 | +2.0 | mantle |
| 9 | coping | boiler house roof, y 6.8 | -0.6 | step down |
| 10 | boiler house roof | bridge roof, y 6.8, through the open parapet gate | 0 | walk |
| 11 | bridge roof, z 38..43 (collapsed) | the two girders' top flanges, 0.30 wide, at x -20.85 and -18.15 | 0 | balance 5 m, nearly 8 m over the street |
| 12 | bridge roof, hatch at z 46.2 (0.8 x 0.8) | bridge floor, y 4.4 | -2.4 | drop through |
| 13 | bridge floor | hotel upper gallery through the bridge door (sill 4.4) | 0 | walk |

- **Back the other way:** a crate on the bridge floor under the hatch (top y 5.0) turns step 12
  into a 1.8 m climb. Every other step works in reverse.
- **Falling** does no harm. A fall from the bridge lands you in the street. A fall elsewhere lands
  on the square, on Rue Tiède, or in the collapsed bay's trough (1.5 m deep, which you can mantle
  out of).
- **Optional side climbs:**
  - from the steam wing roof onto the water tank's lid: +2.0, token `town.t5`;
  - from the trash can at the stop (+0.9) onto the shelter roof (+1.7), then a 1.1 m jump up
    +0.55 onto the tram roof: token `town.t1`.
- **The way into the hotel from the street** (for anyone who falls or drops down):
  - the trash can (top y 0.0) beside the phone kiosk;
  - the kiosk roof (y 1.7, +1.7);
  - the marquee roof (y 2.9, +1.2, the edge 0.2 m away);
  - the balcony floor (y 4.4, +1.5, where its railing has fallen);
  - the broken French window.

### 5. The street (zone `street`, "Rue Tiède")

- **Extent.**
  - x -36..48, between the baths' front (z 32.6) and the south row (z 48.6).
  - North sidewalk z 32.6..35.6 and south sidewalk z 45.6..48.6, both at y -0.9.
  - The roadway z 35.6..45.6 is at y -1.05 (15 cm curbs). It has no tram track.
- **Slope and flood.**
  - Level up to x 12. From there it falls 1 in 17 to y -3.0 at x 48.
  - The cold water stands at y -1.35. It is dry to about x 20, 0.5 m deep at x 28 and 1.0 m at
    x 37. From x 44 it is deep enough to swim (1.65 m at x 48).
  - At x 48..52 the street passes under the railway viaduct into water up to the arch. That is the
    boundary.
- **The west end, x -36:** the fire brigade's corrugated fence, 3.2 m tall with a thin top that
  cannot be climbed, plus sawhorses ("ROUTE BARRÉE") and sandbags.
- **The north row:** the boiler house (from x -36 to -10.3), the baths' street front
  (x -10.3..10.3) and the east offices (x 10.3..40), as built by the `baths` zone. On the north
  sidewalk are coal hatches.
- **The south row, west to east** (floors and eave heights):

| x | building | floors, eaves |
|---|---|---|
| -36..-30 | barber | 2 floors, eaves y 9.0 |
| -30..-6 | the hotel | 5 floors, eaves y 17.0, mansard to y 20.5 |
| -6..0 | confectioner | 4 floors, eaves y 15 |
| 0..6 | music shop | 4 floors, eaves y 15 |
| 6..16 | the pharmacy (corner) | 3 floors, eaves y 12 |
| 16..20 | side lane: blocked by water and a fallen wall at z 58; the golden-hour sun reaches the flood through it | |
| 20..28 | hatter | 4 floors, eaves y 14.5 |
| 28..36 | photographer: shutter jammed halfway | 4 floors, eaves y 14.5 |
| 36..44 | souvenirs and postcards: in the flood | 4 floors, eaves y 14.5 |

  The shops' shutters are the kit's iron roll shutters, like the Great Hall's east arches. Their
  window displays sit 1 m deep behind the glass, and every one tells March 1979:
  - spring chocolate eggs gone white with bloom;
  - the season's sheet music;
  - hats on stands;
  - portraits faded to blue.
- **The hotel front (Hôtel des Cures).**
  - The revolving door: a drum 2.2 m across centered at x -18, two steps up (y -0.6).
  - The marquee: x -22..-14, z 45.8..48.6, glass roof at y 2.9, on two columns at (-21.6, 45.9)
    and (-14.4, 45.9).
  - The neon name sign above it, its tubes broken.
  - The balcony: x -16..-12, z 47.6..48.6, floor at y 4.4. The west half of its railing has
    fallen.
  - The phone kiosk: x -23.2..-22.2, z 45.9..46.9, roof at y 1.7, with a trash can at
    (-23.8, 46.4).
- **The footbridge.**
  - x -21..-18 over z 32.6..48.6. Floor at y 4.4, roof (riveted iron plate) at y 6.8, glazed
    sides. Two lattice girders carry it.
  - The middle, z 38..43, has collapsed: the floor sags in a V and the roof plates are gone, but
    the girders' top flanges still span.
  - The roof hatch is at z 46.2. The bridge door into the hotel is at x -19.5 (1.4 m wide, 2.3 m
    high, sill 4.4), ajar.
- **The pharmacy (Pharmacie de la Source).**
  - The shop is x 6..16, z 48.6..55, floor at y -0.75. It is part of the street zone: a small room
    you can enter, with its own echo.
  - Its door at x 7.6 stands ajar. The duty board still names the night of 23 March 1979.
  - The green neon cross is at (11, 3.2, 47.8).
- **Things in the street.**
  - A covered car at the curb in front of the pharmacy, at (12.5, 44.5).
  - A fire hydrant at (-2, 46.0), with a hose laid east into the water.
  - A lifebuoy on a post at (24, 46.0).
  - A delivery handcart, and crates of bottled spring water.
  - Suitcases under the marquee.
- **Lamps.**
  - Group `brackets`: six swan-neck lamps at y 4.0, on the north side at x -30, -5 and 15 and on
    the south side at x -26, -1 and 24.
  - Group `marquee`: four globes.
  - Group `cross`: the pharmacy's neon cross.

### 6. The hotel (zone `hotel`)

- **Shell:** x -30..-6, z 48.6..64, walls 0.6 m, so the rooms are x -29.4..-6.6, z 49.2..63.4.
  The lobby floor is at y -0.6.
- **The lobby** is a 1911 atrium.
  - The center, x -24..-12, z 52..63.4, is open to a glass ceiling at y 9.0 (dusk light).
  - An upper gallery at y 4.4, 2.5 m deep, runs round three sides (west, front and east). Its
    front part, z 49.2..52, leads to the bridge door (x -19.5) and the balcony's French window
    (x -14).
- **The porter's lodge:** a glazed mahogany booth at x -29.4..-25.6, z 49.2..52.8, just inside the
  entrance, west of the revolving door.
  - Its door is on the east side at z 51.5.
  - The key board: 48 hooks, all empty but three. A card on it reads "clés remises au Garage du
    Parc, 1981" (keys handed to the Garage du Parc).
  - The register lies open on the desk at its last page: the departures of 24 to 31 March 1979 and
    "fermeture provisoire" (temporary closure).
- **The reception desk:** x -21..-15 along z 57, with the room pigeonholes, the bell and the
  electric clock at 21:47.
  - Above it hangs a large photograph: the Kursaal's opening night, 21 September 1912, with the
    hotel's guests on its steps. At the edge stands a young woman in a long coat with a roll of plans
    under her arm.
- **The stair:** two flights along the west wall, x -29.4..-26.6, z 54..63.4, from the lobby to the
  gallery (30 risers of 0.167 m, half-landing at y 1.9). Above the gallery a fallen ceiling closes
  it.
- **The lounge:** x -14..-6.6, z 49.2..60.
  - Armchairs and sofas, a television on its stand and a newspaper rack (23 March).
  - Dead palms in brass pots.
  - A grandfather clock stopped at 04:10: being mechanical, it ran on for days.
- **The elevator:** an iron cage at x -9..-6.6, z 60.4..63.4, beside the east gallery.
  - Its car hangs stuck with its floor at y 0.2 and its roof at y 2.5, and its gates are jammed.
  - Drop onto its roof from the gallery (1.9 m) and climb in through its roof hatch. To get out,
    jump and grab the hatch rim (2.3 m up).
- **At the revolving door:** the luggage cart, loaded with suitcases, is wedged in one quarter of
  the drum, and a floor bolt holds the drum.
- **Lamps:** group `lobby` (two chandeliers, eight sconces) and group `lodge` (the desk lamp).

### 7. Who lives where, in one list

All of these are in zone `town` except Gaston, who is in the Kursaal zone. The section "Who you meet
here" says when each person is there.

| place | world | rel |
|---|---|---|
| bandstand floor (Inès) | (0.6, 0.3, -40.6) | (0.6, 1.2, 0.4) |
| Pianos Bressolier, door (Lucienne) | (-34.4, -0.9, -41.8) | (-34.4, 0, -0.8) |
| its back room | (-41.0, -0.9, -41.8) | (-41.0, 0, -0.8) |
| Pâtisserie Lamourette, door (Théo) | (33.6, -0.9, -38.5) | (33.6, 0, 2.5) |
| its flat, the kitchen | (40.5, 3.6, -38.0) | (40.5, 4.5, 3.0) |
| Garage du Parc, by the pump (Odette) | (-46.5, -0.9, -35.0) | (-46.5, 0, 6.0) |
| the buvette, center | (13, -0.6, -46) | (13, 0.3, -5) |
| the Kursaal portico (Gaston; zone `kursaal`) | (3.5, 0, -62.3) | (3.5, 0.9, -21.3) |

### 8. Zones, doors and streaming

**Zones** are what loads (geometry, textures, lightmap pages). **Cells** are what is drawn.

- Outdoor zones have a `low` cell (everything below 4 m) and a `high` cell (facades above 4 m,
  roofs, tree crowns).
- The Kursaal tags its outer skin as the cell `outside`.
- Other zones have one cell.
- The kit's merge buckets are keyed by cell and material. `b.cell(name)` switches the cell while
  building.

The zone the player is in is found by its **area boxes**, not by the bounding box of its collision
mesh: the baths' outside wraps around the Great Hall and the entrance hall, so a single box would
claim them. `world.zoneAt()` tests `zone.areas`.

| zone | area boxes (x, y, z) | drawn full from here |
|---|---|---|
| `town` | square x -38..52, y -3..8, z -50..-22.6; Rue du Parc x -58..-38, y -3..8, z -39.1..-33.5; the back room x -44..-38, y -1..4, z -44.6..-39.0 | the Kursaal's `outside` (and its vestibule within 6 m of the ajar door), `baths`, the Great Hall within 6 m of its open north door |
| `baths` | steam wing roof x -38..-16.6, y 5..9, z -22.6..22.6; boiler house roof x -38..-10.3, y 6.4..10, z 22.6..32.6 | `town` (full near the north parapet, `high` elsewhere), `street.high` (full on the boiler house roof), the Kursaal's `outside` |
| `street` | x -36..52, y -3.5..9.5, z 32.6..48.6 (bridge, marquee and balcony included) | `baths`; the hotel within 6 m of the bridge door, the balcony window or the open front door; `bathsEntrance` through the street door |
| `hotel` | x -30..-6, y -0.7..9.5, z 48.6..64 | `street` |
| `bathsEntrance` | x -10.3..10.3, y -0.1..12, z 22.6..32.6 | `street` through the street door; the Great Hall through its south door |
| `kursaal`, `greatHall` | as built | `town` from the forecourt; `town` or `bathsEntrance` through the open doors |
| `underworks` (P4) | below the buvette's hatch | loads within 15 m of the open hatch |

**Doors and open edges between zones:**

| door | between | where (center; meters) | how it opens |
|---|---|---|---|
| open edge | `kursaal` and `town` | z -50, x -16..16, y -0.9 (the curb) | always open |
| `greatHall.northDoor` | `greatHall` and `town` | x 0, z -22.3, sill y 0.45, 3.0 wide, 2.6 high, arched | bolted on the hall side; E from inside sets `greatHall.northDoorOpen` (needed by `town.square`) |
| open edge | `town` and `baths` | colonnade roof (y 4.6) to steam wing coping (y 6.0), x -38..-32, z -22.6 | climb |
| open edge | `baths` and `street` | boiler house roof to bridge roof, x -21..-18, z 32.6, y 6.8 | walk |
| `hotel.bridgeDoor` | `street` (bridge) and `hotel` | x -19.5, z 48.6, sill y 4.4, 1.4 x 2.3 | ajar, on hinges |
| `hotel.balconyWindow` | `street` (balcony) and `hotel` | x -14, z 48.6, sill y 4.4, 1.4 x 2.6 | glass broken |
| `hotel.frontDoor` | `street` and `hotel` | x -18, z 48.6, floor y -0.6, drum 2.2 across | bolted inside and jammed: the P2 puzzle sets `hotel.frontDoorOpen` |
| `bathsEntrance.streetDoor` | `street` and `bathsEntrance` | x 0, z 32.3, sill y 0, 2.4 x 3.4 | open from the start |
| `greatHall.southDoor` | `bathsEntrance` and `greatHall` | x 0, z 22.3, sill y 0, 3.0 x 2.7 | open from the start |
| `town.hatch` | `town` (the buvette) and `underworks` (P4) | (13, -0.6, -48.3), 1.0 x 1.0 | `town.hatchOpen` |

P2 turns the Great Hall's two `closedDoor` props into real doors on hinges, with the ids above, and
takes out the Kursaal forecourt's invisible walls.

**How streaming works:**

1. **Loading.** A zone loads when the player comes within its area boxes grown by 40 m (outdoors)
   or comes within 15 m of one of its doors (interiors). Loading means building its geometry,
   loading its textures and lightmap pages, and giving it a lightmap slot and a probe-grid slot.
2. **Unloading.** A zone unloads 60 s after the player leaves that range. The three zones used most
   recently stay loaded.
3. **Building in slices.** Zone builders become generator functions that `yield` between sections
   (a wall run, a group of props). The world builds them in slices of at most 4 ms per frame. Each
   zone must finish within 1.5 s of building time on the medium laptop, which fits inside the 40 m
   margin at a sprint.
4. **Shaders.** Every material's shader is compiled at start-up (`renderer.compileAsync` on hidden
   copies), so nothing stalls the first time it is seen. A hitch the first time something is seen
   is the likely cause of the "laggy at first, then better" feel on medium.
5. **Lightmap slots.** `LM_MAX_ZONES` goes from 4 to 6, a fixed number set once now. The lightmap
   array texture is made once, at the full pool size. A zone's pages go into free layers with
   `addLayerUpdate`, without uploading the rest again.
6. **Probe grids** become a fixed pool of 6 slots, like the lamp pool, because AGENTS.md requires
   the count to stay constant.
7. **Door cards and interior mapping.** A door card stands in each door until the zone beyond is
   drawn; dark windows use interior mapping. Lights stay the fixed pool of `src/engine/lamps.js`.

Each zone gets a guide-map plan (the `GREAT_HALL_MAP` format) on one sheet, "The Kursaal Quarter",
with three levels: Street, Roofs and Upper floor.

### 9. Time of day: baked sun layers

The baked sun layer holds only the bounced sunlight; the direct sun stays live, with sharp shadows.
So two bakes made at different sun positions can be cross-faded without double shadows.

- **Bake times** (`env.js` keys):
  - `golden`, time 0: the sun is 16° high, 34° south of west, sky photo `golden_hour`. This is the
    main bake.
  - `dusk`, time 2: the sun is 3° high, 14° south of west, sky photo `sunset_clouds`.
  - After time 2.4 the sun has set. What remains is the dusk sky (tinted toward `dusk`) and the
    lamps.
- **Layers per zone.**
  - The outdoor zones (`town`, `baths`, `street`) declare `b.bake = { times: { golden: 0,
    dusk: 2 } }` and bake five layers: `sun`, `sky`, `sunDusk`, `skyDusk` and `lamps`.
  - Interiors (`hotel`, `bathsEntrance`, and the existing `greatHall` and `kursaal`) bake golden
    only. At dusk their sun and sky layers are tinted, as `lightmaps.js` already allows.
- **Tools** (built 17 Dec 2026; the town is baked this way):
  1. `node tools/export-zone.js --zone town --time 2 --as townDusk` exports the same geometry lit
     at dusk, as if it were a zone of its own, so its bake keeps its own cache.
  2. `node tools/bake/remote.js --zone townDusk` (or `bake.py --zone townDusk`) bakes it.
  3. `python3 -I tools/bake/dusk.py --zone town` copies its sun and sky pages into the town's
     folder as `sunDusk` and `skyDusk`, adds them to `lightmap.json` with `bakeDusk` (the dusk
     sun and sky they were baked with) and to the probe grid, and removes the `townDusk` folder.
  - A bake without both dusk layers and `bakeDusk` loads as before, with three layers.
- **In the game** (`src/engine/lightmaps.js`, `layerWeights`; the shader skips a layer whose weight is 0):
  - k = smoothstep(0.2, 1.8, time);
  - sun light = (sun x (1 - k) + sunDusk x k) x the sun's strength from `env.js`;
  - sky light likewise;
  - lamps by their switch.
- **Pages.**
  - One 2048 px page per layer per outdoor zone, at 8 px/m at eye level and 4 px/m above 4 m and
    on roofs (`lmScale` 0.5).
  - At most 12 MB of files per zone.
- **When the clock moves** (proposed; `docs/story.md` owns the story's clock):
  - The town is at golden hour for `town.square`, when you first cross it.
  - When `kursaal.curtain` is done, the sun starts to go down: `env.targetTime` = 2 over 480 s, and
    P2 sets `town.dusk`. You come out of the Kursaal after `kursaal.score` into dusk, which is when
    the echo *Dusk on the square* plays.
  - When `town.pages` is done, the sun sets: time 2 to 2.6 over 300 s.
  - At time 2.2 the square's and the street's lamps fade in, group by group (flags `town.lampsOn`
    and `street.lampsOn`). Whether, and why, they light after 47 years is for `docs/story.md`; P2
    provides the layer and the switch.
  - The speeds are numbers for this one event and live in `town.play.js`.

## What to do in P2 (a small, complete loop)

P2 builds the places for three of the story's missions, plus one loop of its own.

**The story's missions in the town** (from `docs/story.md` and `src/game/quests/town.js`; P2
provides the things and flags in bold):

1. **`town.square`, "The man on the steps"** (mission 5, from Lucienne).
   - After the echo at the pool, open the Great Hall's north door: **`greatHall.northDoor`**, E
     from inside, sets **`greatHall.northDoorOpen`**.
   - Come out on the perron at golden hour, with the whole square in front of you, and cross it
     past the bandstand to Gaston on the Kursaal's portico.
2. **`town.pages`, "The rest of the Sigh"** (mission 8, from Gaston, then Lucienne). It is dusk.
   - Lucienne is at the door of Pianos Bressolier, in the colonnade.
   - **Page 3:** in the back room, lift the lids of the piano benches (E). The third one,
     **`town.pianoBench`**, holds the page: **`town.score3`**.
   - **Page 4:** at Pâtisserie Lamourette, Théo sends you round the back.
     - Go through the yard gate from the east road and climb onto the outside stair at its fourth
       step (the third is broken).
     - In the kitchen upstairs, take the frame down from above the range (E):
       **`town.framedPage`**, **`town.score4`**.
   - **Page 5:** Inès hands it over on the bandstand (`town.score5`; story).
   - The echo *Dusk on the square* plays round the bandstand.
3. **`town.buvette`, "The spring pavilion"** (mission 9, from the back of page 5, then Odette).
   - **Odette:** walk under the colonnade's arch into Rue du Parc, to Odette by the petrol pump.
     She gives you the buvette's key (`story.m09.key`; story).
   - **The door:** **`town.buvetteDoor`** (E) opens once `story.m09.key` is set and sets
     **`town.buvetteOpen`**. Before that it refuses: "Locked. A brass keyhole big enough for a
     thumb."
   - **The tap:** **`town.tap`** (hold E for 1.5 s) sets **`town.buvetteTap`**. Warm water runs
     into the counter's basin and steams.
   - **The echo:** *The sealed hatch* plays at the counter.
   - **The helper:** send it into the loose grating. It crawls under the floor and slides the
     hatch's bolt (**`town.hatchBolt`**), which sets **`town.hatchOpen`**.
   - **The hatch:** **`town.hatch`** lifts on its counterweight. The ladder goes down into the
     dark, and the story continues in the underworks (P4).

**P2's own loop: the bolted hotel** (side quest `town.hotel`, "The Hôtel des Cures").

It is the puzzle that opens the way into the hotel, and it uses the rooftop route.

1. Try the hotel's front door from the street. It is bolted from inside, and the refusal points
   at the bridge: "Bolted from inside. The baths' laundry bridge leads into the first floor." This
   sets `hotel.triedDoor`.
   - The quest starts on `{ any: ['town.mission.hotel', 'hotel.triedDoor', { visited: 'baths' }] }`,
     so a townsperson's line can also start it later by setting `town.mission.hotel`.
2. Climb the scaffold in front of the café and cross the roofs:
   - the colonnade;
   - the steam wing, with one balance across the collapsed bay;
   - the boiler house;
   - the broken footbridge.
   Drop into the hotel through the bridge's hatch and the bridge door.
3. In the lobby, open the front door from inside:
   - pull the luggage cart out of the revolving door (a 30 kg body; push or pull it);
   - then draw the floor bolt (E).
   This sets `hotel.frontDoorOpen`: the street now has a door into the hotel, and the quarter is a
   ring (street, hotel, bridge, roofs, square, Great Hall, entrance hall, street).
4. Read the porter's register (`hotel.note.register`) and look at the 1912 photograph above the
   reception desk (`hotel.note.photo`). The key board's card points back to Odette.
5. Tokens on the way: the steam dome, the water tank, the bridge girder, and the stuck elevator car.

**The Attendant: Marcel's dusk round on the square.**

- Marcel keeps people away from water too hot. At dusk his rounds take in the square's warm water
  (`attendant.addRoute('town', ...)`). His `when` runs from `town.dusk` until `finale.sigh` is done.
- **Route points**, walked in a loop:

| point | position | wait |
|---|---|---|
| `town.route.perron` | (0, -0.9, -28.0) | 3 s |
| `town.route.lowCorner` | (12, -1.1, -31) | |
| `town.route.fountainS` | (22, -0.9, -30.0) | 4 s, looking at the steam |
| `town.route.fountainE` | (28.5, -0.9, -37) | |
| `town.route.buvette` | (13, -0.9, -41.0) | 2 s |
| `town.route.bandstandW` | (-7, -0.9, -41) | |

- **Benches:** `town.benchSE` (6.0, -0.9, -35.0) and `town.benchSW` (-6.0, -0.9, -35.0), facing
  the bandstand.
- **Hiding spots** (`game.hide.addLockers`):
  - `town.hideKiosk`, the newspaper kiosk's door, (-12, -0.9, -34.7), facing south;
  - `town.hideTram`, the tram's driver's cab, (-24.2, -0.05, -29.0), facing east;
  - `town.hideCafe`, the café's coat cupboard, (-37.4, -0.9, -46.5), facing east.
- **The buvette is a refuge.** He never goes in, and below its frosted lower panes a crouching
  player cannot be seen. So mission 9's echo and the helper's job are calm inside, and crossing
  the square to it at dusk is the tense part.
- Outside the lamp pools his sight uses `TUNING.attendant`'s dark numbers.
- No other number is new. The townsfolk are not affected by him.

**The helper:** the buvette's grating, as above (target `town.hatchVent`).

**Ids** (for prompts, tests and the quest files).

Zone files: `town.js`, `baths.js`, `street.js`, `hotel.js`, `bathsEntrance.js`, each with a
`.play.js`, plus `town.layout.js`.

- **Things:**
  - `greatHall.northDoor`;
  - `town.pianoBench`, `town.framedPage`, `town.buvetteDoor`, `town.tap`, `town.hatch`;
  - `town.tram`, `town.fountain`, `town.scaffold`;
  - `hotel.frontDoor` (the cart, then E on the bolt), `hotel.register`, `hotel.photo`;
  - `bathsEntrance.streetDoor`, `greatHall.southDoor` (open from the start).
- **The helper target `town.hatchVent`:** kind `vent`, label "the grating under the counter".
  - pos [13.35, -0.4, -46.95], approach [13.6, -0.2, -47.6];
  - passage [[13.35, -0.4, -46.9], [13.2, -1.0, -46.4], [13.2, -1.2, -47.6], [13.6, -1.2, -48.3]];
  - gap { w: 0.45, h: 0.40 }, so the helper (0.30 x 0.34) fits and the player does not;
  - press `town.hatchBolt`.
- **Flags the story waits for** (`src/game/story/flags.js`): `town.score3`, `town.score4`,
  `town.buvetteOpen`, `town.buvetteTap`, `town.hatchOpen`. The story sets `story.m09.key` and
  `town.score5` itself.
- **Flags P2 adds:**
  - `greatHall.northDoorOpen`, `hotel.triedDoor`, `hotel.frontDoorOpen`;
  - `town.dusk`, `town.lampsOn`, `street.lampsOn`;
  - `town.mission.hotel` (optional, for a later line);
  - notes `hotel.note.register`, `hotel.note.photo`, `town.note.tramSheet` (the driver's duty
    sheet: "21h47 courant coupé", power cut) and `town.note.closure`.
  - Every door and story flag is shared when friends play together.
- **Tokens:** `town.t1`..`town.t8`, counted as one set ("town") across the P2 zones. `play.token`
  gets a separate counting field, so each token's mesh still belongs to the zone it lies in. A
  side quest `town.tokens` counts them.

| token | zone | where | position |
|---|---|---|---|
| t1 | town | tram roof by the trolley base | (-14.5, 2.3, -29.0) |
| t2 | town | among the fountain's coins | (23.5, -1.15, -37) |
| t3 | town | in spa cup no. 23 on the buvette's counter | (13.6, 0.5, -45.4) |
| t4 | baths | on the rim of the broken dome | (-24.2, 6.1, 0) |
| t5 | baths | on the water tank's lid | (-34, 7.45, 14) |
| t6 | street | on the bridge's west girder | (-20.85, 6.85, 40.5) |
| t7 | hotel | inside the stuck elevator car | (-7.8, 0.25, 61.9) |
| t8 | street | in the flooded souvenir shop's doorway, about 1 m under water | (40.0, -2.4, 48.2) |

- **Quests P2 adds:** the side quests `town.hotel` and `town.tokens`. They go into
  `src/game/quests/town.js` beside the story's three missions, outside the chain.
  - `town.hotel`'s steps:

| step | done when |
|---|---|
| `roofs` | `{ visited: 'baths' }` |
| `inside` | `{ visited: 'hotel' }` |
| `door` | `hotel.frontDoorOpen` |
| `register` | `hotel.note.register` |

## Who you meet here

The cast, their lines and their missions are `docs/story.md`'s (`src/game/dialogue/town.js`). This
brief only places them. The story file's placeholder offsets become the positions below. The
person and echo `zone` is `town` (Gaston's is `kursaal`). Every position is given in world
coordinates and as rel, the offset from the town's origin O (world (0, -0.9, -41)).

**The townsfolk:**

| who | where | world | rel | facing | when |
|---|---|---|---|---|---|
| **Lucienne Bressolier**, piano tuner, your guide | at the door of Pianos Bressolier, in the colonnade, west side | (-34.4, -0.9, -41.8) | (-34.4, 0, -0.8) | east, to the square | from `town.square` done until `underworks.engine` done (before that she is in the Great Hall) |
| **Théo Lamourette**, baker | leaning in the door of Pâtisserie Lamourette, east side | (33.6, -0.9, -38.5) | (33.6, 0, 2.5) | west | until `underworks.engine` done |
| **Inès Vidalenc**, 15, violinist | on the bandstand's floor, by her music stand | (0.6, 0.3, -40.6) | (0.6, 1.2, 0.4) (as in the story file) | south, to the steps | until `underworks.engine` done |
| **Odette Garrigou**, mechanic | in front of the Garage du Parc, by the old petrol pump, on Rue du Parc | (-46.5, -0.9, -35.0) | (-46.5, 0, 6.0) | north, to the street | until `town.buvette` done (then below the hatch, P4) |
| **Gaston Ferrat**, stage manager (Kursaal zone) | top of the Kursaal's steps, between the east columns | (3.5, 0, -62.3) | (3.5, 0.9, -21.3) | south, to the square | as `docs/story.md` |
| **Marcel Tisserand**, the Attendant | his dusk round of the warm water (see "What to do in P2") | route above | | | from `town.dusk` |

- Each place shows who lives there:
  - **Lucienne's back room:** a tuning kit and a kettle.
  - **Théo's shop:** cakes in the window and flour on the step.
  - **Inès's bandstand:** a violin case, a music stand and pencil marks on her part.
  - **Odette's garage:** bicycles on the wall, a lawnmower in pieces, a key cabinet with hundreds
    of labeled keys (the hotel's among them), and her father's 1958 drawings of Bouchon pinned
    up.
- **Talking range.** A townsperson's talk range is 2.5 m. Keep 1.5 m clear in front of each.

**The echoes of 1912** (the story's two town echoes; each plays once, when you come within its
radius and its `when` holds):

| echo | where | at: world / rel | radius | figures (world) | plays when |
|---|---|---|---|---|---|
| `town.echo.dusk`, *Dusk on the square* | round the bandstand, on the paving between it and the benches | (0, -0.9, -41) / (0, 0, 0) | 10 | mother (4.0, -0.9, -38.0), boy (4.6, -0.9, -37.6), waiter (-5.0, -0.9, -37.0): the story file's offsets, unchanged | `kursaal.score` done |
| `town.echo.hatch`, *The sealed hatch* | the buvette's counter, by the hatch | (13, -0.6, -46.6) / (13, 0.3, -5.6) | 4.5 | Adèle (12.2, -0.6, -47.4), the foreman (14.0, -0.6, -47.0), either side of the hatch | `town.buvetteTap` |

- An echo appears as faint figures of light with the sounds of its moment. They are drawn in the
  shared budget: at most 3 figures at once, about 4 draw calls.
- **A spare spot**, only if `docs/story.md` ever adds a third town echo: the café terrace's chess
  table at (-22, -0.9, -46), rel (-22, 0, -5).

## Physics objects (P0 engine)

- **The square:**
  - café chairs (30, light) and tables (10, heavy, can be pushed);
  - glasses, cups, saucers and bottles on the tables, and the chess pieces;
  - the menu board;
  - umbrellas (3) and a child's rubber ball (`TUNING.balls.rubber`) under a table;
  - newspaper bundles (8 kg each);
  - stray scaffold planks (6 kg, can be carried) and balusters;
  - the buvette's spa cups;
  - the piano benches' lids (hinged), and the loose sheet music in the back room;
  - Théo's cake boxes and flour sacks;
  - Odette's oil cans, jerrycans and old tires;
  - Inès's music stand (it tips over, and she sighs).
- **Roofs:** loose slates and roof tiles that slide, a bucket, and the crate on the bridge floor
  (15 kg, can be pushed).
- **Street:**
  - trash cans and crates of bottled water;
  - floating things in the flood: a crate, a wicker basket, a hat and a program;
  - the lifebuoy;
  - suitcases under the marquee.
- **Hotel:**
  - suitcases (6 to 15 kg) and hat boxes;
  - the brass luggage cart (30 kg, can be pushed; pulled out of the revolving door in the hotel
    loop);
  - lounge armchairs (14 kg);
  - a dead palm in its pot (20 kg);
  - newspapers.
- **Entrance hall:** towel stacks, a mop bucket and the rubber duck.
- **Doors on hinges:** `hotel.bridgeDoor`, the lodge door, the lobby's inner swing doors, the
  pharmacy door, the pâtisserie's yard gate and back door, and the back room's door.
  - `town.buvetteDoor`, `greatHall.northDoor`, `greatHall.southDoor` and
    `bathsEntrance.streetDoor` are scripted swings.
  - The tram's folding doors are fixed open, with one loose leaf that moves in the wind.

## Sound

- **Outdoors:** no long echo.
  - **The square:** discrete slap-backs from the Kursaal's front (z -61.75) and the baths' gable
    (z -22.6), timed from where you stand.
  - **The bandstand:** its wooden soffit gives a short, bright reflection (0.4 s) to anything played
    or said on it.
  - **The colonnade:** a short 0.9 s echo under its ceiling.
  - **Rue Tiède:** a flutter echo between its two facades, 16 m apart (about 94 ms per round
    trip). Clap and hear it.
- **Water:**
  - the Lyre Fountain's pour, at (22, -0.4, -36), heard to 25 m;
  - six small trickles down the travertine;
  - soft bubbling from warm vents in the low corner, at (22, -1.0, -27);
  - the buvette's tap once it runs;
  - drips from the bridge;
  - lapping at the flooded shop doors at the street's east end.
- **The people who stayed:**
  - single piano notes and their slow beats from Lucienne's back room, as she tunes;
  - a radio and an oven fan at the pâtisserie;
  - a compressor ticking and the clink of tools at the garage;
  - Inès's violin practice on the bandstand: a phrase of the Sigh, the same recording the finale
    uses.

  P2 plans no new generated music, so the credit budget in AGENTS.md stays for the story's music.
- **Wind:**
  - the snapped tram wire hums in gusts, around (-10, 5, -29);
  - leaves skitter on the paving;
  - the photographer's jammed shutter bangs every 8 to 20 s, at (32, 2.5, 48.4).
- **Life:**
  - swifts over the roofs at golden hour;
  - pigeons in the colonnade's coffers and on the buvette's dome;
  - jackdaws arriving to roost on the chimney top (-28, 30, 27.6) at dusk;
  - a blackbird and crickets in the park after sunset.
- **Things cooling:** the tram's metal ticks after sunset.
- **Hotel:**
  - a medium, dry room (about 1.1 s; carpets and upholstery);
  - the revolving door's groan;
  - elevator cables creaking.
- **Entrance hall:** stone and a dome (about 2.4 s), and the oculus dripping into its puddle. With
  the south door open, the Great Hall can be heard beyond it.
- **Marcel:** his steps and lantern, as built. On the square his steps are on granite and splash
  in the low corner.
- **Echoes:** each has the sounds of its moment (a mother's steps, a waiter's tray; a wrench on a
  bolt), under a soft shimmer.

## Bookmarks (`b.marks`)

- **town:**
  - `kursaalSteps`: on the Kursaal's top step, looking south over the square;
  - `bandstand`: on its floor, looking north to the Kursaal;
  - `buvette`: at its door, the bandstand behind;
  - `buvetteInside`: at the counter, the tap and the grating in view;
  - `fountain`: at the rim, looking along the travertine;
  - `lowCorner`: eye level by the warm water, with the rails going under;
  - `tram`: by the open front door, looking along the car;
  - `tramInside`: from the driver's platform down the aisle;
  - `colonnade`: inside the walk, looking south through the sun stripes;
  - `cafe`: on the terrace, looking west into the sun;
  - `pianoShop`: at Lucienne's door;
  - `backRoom`: among the pianos, the west window in view;
  - `rueDuParc`: in the mouth of the street, looking west to the park gates;
  - `garage`: by the petrol pump;
  - `patisserie`: at Théo's door;
  - `backStair`: in the yard at the foot of the broken stair;
  - `upstairs`: in the kitchen, at the framed page;
  - `northDoor`: on the perron, looking north to the Kursaal;
  - `colonnadeRoof`: on the roof walk by the scaffold.
- **baths:**
  - `steamRoof`: looking south along the steam wing roof, the vault on the left;
  - `dome`: at the broken dome, looking down into the steam;
  - `ledge`: on the flashing ledge, looking into the Great Hall;
  - `chimney`: at its foot, looking up.
- **street:**
  - `street`: eye level mid-street, looking west;
  - `bridge`: on the girder, looking west down the street into the sun;
  - `bridgeDown`: looking down from the girder;
  - `bathFront`: on the baths' steps, facing the open door;
  - `hotelFront`: under the marquee;
  - `pharmacy`: at the pharmacy's window;
  - `flood`: eye level at the water, looking east to the viaduct.
- **hotel:**
  - `lobby`: from the revolving door;
  - `lodge`: at the key board;
  - `gallery`: looking down from the upper gallery;
  - `elevator`: at the stuck car;
  - `bridgeDoor`: in the gallery corridor at the bridge door.
- **bathsEntrance:**
  - `ticketHall`: from the street door, under the dome;
  - `cloakroom`: among the lockers.

## CC0 assets already in the repo

- **Surfaces** (`assets/surfaces/`):
  - outside: `cobbles` (made for the square and streets) and `roof_tiles` (town roofs);
  - walls: `plaster_painted`, `plaster_damaged`, `paint_peeling` (the flood line), `stucco`;
  - iron, concrete and growth: `iron_rusty` (tram masts, the bridge, railings, the bandstand),
    `concrete_old` (the garage), `moss`;
  - stone and floors: `marble_white` (the buvette's counter, the hotel lobby), `terrazzo` (the
    entrance hall, like the Great Hall), `parquet` (the hotel gallery, Lucienne's back room),
    `tiles_dirty` (the pharmacy, the pâtisserie's bakehouse, the entrance hall's dado);
  - fabric and wood: `carpet_dirty` (the hotel stair), `damask` and `wallpaper_decrepit` (the
    hotel, Théo's flat), `velvet` (the lounge, the piano benches), `planks_dark` (scaffold planks,
    the bridge floor, the bandstand floor), `stage_boards` (the café floor);
  - `gold_worn` (brass: the tap, turnstiles, the revolving door, letters).
- **Skies** (`assets/skies/`): `golden_hour` (the main bake), `sunset_clouds` (the dusk bake),
  `dusk` (after sunset).
- **Models** (`assets/models/index.json`, arriving with the Kursaal merge):
  - café: `round_wooden_table_01`, `dining_chair_02`, `standing_chalkboard_01` (menu board),
    `cashregister_01`, `wine_bottles_01`, `jug_01`, `tea_set_01`, `metal_stool_01`;
  - Lucienne's shop: `wooden_stool_01`, `desk_lamp_arm_01`, `mantel_clock_01`, `round_spectacles`,
    `binder_notebook`;
  - Théo's flat: `tea_set_01`, `wall_clock`, `vintage_oil_lamp`, the picture frames;
  - Odette's garage: `metal_office_desk`, `hanging_industrial_lamp`, `rubber_boots`,
    `watering_can_metal_01`, `wooden_ladder`;
  - hotel: `armchair_01`, `sofa_01`, `sofa_02`, `chandelier_01`, `chandelier_02`,
    `vintage_grandfather_clock_01`, `ornate_mirror_01`, `side_table_tall_01`, `vintage_suitcase`,
    `wicker_basket_01`, `book_encyclopedia_set_01`, `vintage_radio_transceiver`;
  - tram: `alarm_clock_01`, `megaphone_01`;
  - street and roofs: `metal_trash_can`, `lifebuoy`, `wooden_crate_01`, `wooden_crate_02`,
    `wooden_bucket_01`, `lantern_chandelier_01` (the colonnade's lanterns), `postcard_set_01` (the
    souvenir shop), `pocket_watch`.
- **Print** (`assets/print/`, `docs/print.md`):
  - the 1978/79 season posters `poster.*` on the advertising column;
  - `news.front` and `news.back` (the bundles at the kiosk, the hotel's rack);
  - `programme.cover`, `programme.inner` and `ticket.*` (dropped across the square);
  - `music.*` and `score.spread` (Lucienne's window and back room; the new score pages 3 and 4
    follow their hand);
  - `calendar.1979-03` (the hotel lodge, the pharmacy);
  - `photo.facade1912` and `photo.postcard` (the hotel, the souvenir shop);
  - `crate.eaux` (bottled-water crates);
  - `letter.*` (the hotel's events board: "CE SOIR KURSAAL 20 H 30").

## CC0 assets to look for (Poly Haven / ambientCG)

Names were checked against the two sites' asset lists on 15 Dec 2026. Nothing was downloaded.
Check each model's period before use: some are modern. Every downloaded file gets a line in
`assets/SOURCES.md`.

- **Surfaces, Poly Haven:**
  - paving: `square_cobblestone`, `patterned_cobblestone`, `mossy_cobblestone`, `grassy_cobblestone`,
    `granite_tile` (curbs, the granite along the rails);
  - stone and brick: `large_sandstone_blocks`, `white_sandstone_blocks_02`, `old_sandstone_02`
    (the colonnade, the baths' front), `castle_brick_02_red` and `factory_brick` (the boiler house,
    the hotel);
  - plaster: `yellow_plaster`, `red_plaster_weathered`, `worn_mossy_plasterwall`;
  - roofs: `roof_slates_02`, `red_slate_roof_tiles_01`, `grey_roof_tiles`;
  - metal: `metal_plate` (the bridge), `worn_corrugated_iron` (the fire brigade fence),
    `rusty_metal_shutter`, `painted_metal_shutter`, `rusted_shutter`;
  - wood: `wood_peeling_paint_weathered` (shopfronts, window frames);
  - nature: `bark_platanus` (the plane trees), `dry_decay_leaves`.
- **Surfaces, ambientCG:**
  - `Travertine001` to `Travertine014` (pick a cream-orange one for the fountain's skirt);
  - `ScatteredLeaves001` to `009`;
  - `SheetMetal001` to `004` (lead and zinc roofs, the bandstand's roof);
  - `CorrugatedSteel006A`, `CorrugatedSteel007A`;
  - `PaintedMetal` sets (the tram's cream and oxblood, the petrol pump);
  - `Wallpaper001A`, `Wallpaper002A`;
  - `GlazedTerracotta001` to `003` (the pâtisserie's tiled front);
  - `Porcelain001` to `003` (spa cups, pharmacy jars);
  - copper sheet for the domes (`Metal047A`).
- **Decals and atlases, ambientCG:** `Leaking006` (water stains), `ManholeCover001` to `011`,
  `LeafSet001` to `030` (plane-tree leaf cards and leaf drifts).
- **Models, Poly Haven:**
  - street furniture: `street_lamp_01`, `street_lamp_02`, `painted_wooden_bench`,
    `large_iron_gate`, `gate_latch_01`, `water_manhole_cover`, `fire_hydrant`, `covered_car`,
    `rollershutter_door`, `rollershutter_window_01` to `03`, `modular_metal_gutter`;
  - Odette's garage: `metal_tool_chest`, `metal_toolbox`, `tool_cart`, `bench_vice_01`,
    `tire_pump`, `old_tyre`, `metal_jerrycan`, `metal_jerrycan_green`, `oil_tin`,
    `small_oil_can_01`, `adjustable_wrench`, `pipe_wrench`, `hand_truck`;
  - Théo's pâtisserie: `carrot_cake`, `strawberry_chocolate_cake`, `croissant`,
    `vintage_electric_kettle`;
  - pharmacy: `drawer_cabinet`, `vintage_wooden_drawer_01`, `chemistry_set`, `vintage_microscope`,
    `magnifying_glass_01`, `medical_box`;
  - shops: `wooden_display_shelves_01`, `BarberShopChair_01`, `Camera_01`;
  - café: `chess_set`;
  - hotel: `Television_01`, `ceiling_fan`, `marble_bust_01`, `Ottoman_01`, `sofa_03`,
    `ClassicNightstand_01`, `mousetrap`, `cigarette_case`, `vintage_lighter`;
  - Marcel and the stayers: `Lantern_01`, `wooden_lantern_01`, `Rockingchair_01`;
  - other small things: `wicker_basket_02`, `rubber_duck_toy`, `Barrel_01`, `can_rusted`,
    `trashbag`, `ladder_sectioned_01`;
  - plants: `potted_plant_01`, `potted_plant_02`, `potted_plant_04`, `planter_box_01` to `03`,
    `shrub_01` to `04`, `tree_small_02`, `dead_tree_trunk`, `fern_02`, `nettle_plant`,
    `dandelion_01`, `celandine_01`, `moss_01`, `root_cluster_01` and `02` (roots lifting the
    paving), `bark_debris_01`, `dry_branches_medium_01`.
- **Built by code with the kit:**
  - the bandstand, the buvette, the tram, the fountain and its lyre, the colonnade and the scaffold;
  - the pianos (uprights and a baby grand), the old enamel range, the petrol pump;
  - the footbridge, the kiosks, the advertising column, the revolving door, the elevator cage and
    the turnstiles;
  - the plane trees (trunks by code, crowns as leaf cards).
- **Generated pictures or models:** none planned for P2.
