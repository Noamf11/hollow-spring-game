# Hollow Spring: the story

The story of the whole game: what happened, who you meet, and the one chain of missions that leads
from the baths to the last note of the organ. The story as data lives in:

- `src/game/story/chain.js`: the order of the missions (one line, 14 missions);
- `src/game/quests/<zone>.js`: the missions themselves (greatHall, kursaal, town, underworks, finale);
- `src/game/dialogue/<zone>.js` and `index.js`: the townsfolk, their lines and the echoes of 1912;
- `src/game/story/flags.js`: the flags the zone builders promise to set.

`tests/unit/story.test.js` checks that it all holds together. Every name here is invented. The town
and its people continue the Kursaal's printed paper world (`tools/print/sheets/story.js` on the
Kursaal branch): Aiguecreuse-les-Bains, Taulade, Gaston Ferrat, Marcel Tisserand, Blandine Aurouze.

Tone: calm, warm, melancholic, mysterious, a little funny in places. Nobody is hurt and nothing is
scary. The echoes are not ghosts: "nobody is haunting anybody; the water just remembers."

## The premise

**1912.** Aiguecreuse-les-Bains ("hollow water") is a young spa town. Its baths (the Great Hall)
opened in 1910 over a warm spring. In early 1912 the spring runs too hot for the first time. The
waterworks engineer, **Adèle Fontanieu**, measures it and understands: the spring breathes. It
builds up pressure all year, and it has to breathe out somewhere. The founder, **Hippolyte
Cazenave-Roul**, will not have a drain that guests can see: "Then build it lungs, Mademoiselle.
Something beautiful."

So she does. The Kursaal, the concert hall he is building across the square, gets a **water
organ**: its wind is raised by a water engine under the stage, driven by the spring's own overflow,
which then runs away under the town to the river through the **Long Drain**. Every time the organ
plays, the spring breathes out. The composer **Félicien Taulade** writes a short evening piece for
it, **the Sigh** (Le Soupir du soir), which ends on one low note held for four bars: four bars are
what the spring needs. The founder makes it a rule: every evening at dusk, the organ plays the
Sigh, full house or empty, and nobody asks why. The plans go into his safe; the underworks are
sealed under the buvette, the drinking pavilion on the square. The Kursaal opens on 21 September 1912.

**1958.** The Kursaal is modernised: an electric fan blows the organ now, the water engine is shut
off, and the Long Drain's gates are closed to send more warm water to the baths' new wave hall.
Nobody alive remembers why the evening Sigh mattered. It becomes "an old habit", then stops.

**1979.** For twenty years the pressure builds. On 23 March 1979 the night attendant of the baths,
**Marcel Tisserand**, finds the spring at 61 degrees and takes the handwheel off the pool's inlet
valve so nobody gets scalded. That evening, during the spring concert, at 21:47, the water breaks
into the Kursaal's cellars and rises over the stalls. It never goes down. The baths and the
Kursaal close "temporarily"; the season is cancelled, the hotels shut, and over the next years most
of the town leaves. The organist, **Blandine Aurouze**, was to give the season's closing organ
concert on 19 May 1979, with the Sigh in it. She had found the whole score and begun to suspect what
it was for. Nobody listened. She left the town and never came back.

**Now** (a late-September evening, 47 years later). Blandine is 91 and cannot travel. She sends
**you**, her grandchild (a teenager who loves puzzles and music; never named, never gendered), with
the key to the baths she never gave back, and a letter: *"Listen to the water. It remembers more
than people do. And if you ever get the old Kursaal organ breathing again, play the evening Sigh
for me. Four bars on the low note. Don't rush it."* Her oldest friend, Lucienne, waits for you
inside the baths.

**What restoring the spa means.** Giving the spring its breath back: open the Long Drain, wake the
water engine, and play the Sigh. The water in the Kursaal goes down, the baths run warm and safe,
and the five people who stayed get their town back, with a reason for others to come home. The
closing concert of 1979 is finally played, 47 years late, with Blandine listening on the telephone.

### The echoes

Where the spring's warm water runs again, the past shows through: translucent figures of light
replay a moment of 1912 where it happened, then fade. Each plays once, when you come near and the
story is ready for it (its `when`). They are how you learn what Adèle built and why; together they
are also the walkthrough's best clues (bar twelve, the order of the sluice gates). Blandine and
Lucienne saw them as girls; nobody believed them.

## The cast

### The townsfolk (they stayed)

| Who | Age | Where | Sketch |
|---|---|---|---|
| **Lucienne Bressolier** | 79 | the baths' entrance; then her shop, Pianos Bressolier, on the square; the organ at the finale | Piano tuner, Blandine's oldest friend. Dry, kind, hums while she talks. Your guide. |
| **Gaston Ferrat** | 84 | sitting on the Kursaal's steps every evening; his stage manager's box at the finale | Stage manager 1958-1979; called the last cue ("Organ, standby") at 21:47. "I'm not grumpy, I'm precise." |
| **Théo Lamourette** | 31 | the door of Pâtisserie Lamourette on the square | Came back to close his grandmother's shop six years ago and never did. Bakes bains-de-mousse (cakes shaped like bathtubs). The funny one. |
| **Odette Garrigou** | 56 | the Garage du Parc, down the street; then the underworks | Mechanic, keeps the town's pumps (and everyone's keys). Her father Armand built the helper robot in 1958. |
| **Inès Vidalenc** | 15 | the bandstand in the square, with her violin | Her grandfather played second violin on the last night and kept a page of the Sigh. Curious, quick, a little teasing; your age. |
| **Marcel Tisserand** | 78 | the Attendant: his lantern rounds in the baths; at the finale, at the front of the stage | The baths' night attendant in 1979, who wrote the pump log. Still does his rounds, to keep people away from water too hot. Says nothing until the end. |

### Not townsfolk, but part of the story

- **The Attendant** (`src/game/attendant.js`) is Marcel, alive and well, doing the rounds he has
  done every night since 1979. Lucienne warns you: "He'll walk you to a bench, very politely. Stay
  out of his light." At the finale he speaks for the first time, and retires: "I suppose I can stop
  my rounds now."
- **The helper robot** (`src/game/robot.js`) is **Bouchon** ("cork"), a brass pipe-crawler Armand
  Garrigou built for the 1958 refit, to crawl the pipes nobody had plans for. Armand always thought
  the buvette hid something; Bouchon is how you get past the gratings Adèle left loose on purpose.
- **Blandine Aurouze**, your grandmother, 91, far away. Present through her letter, her key, and
  the telephone Lucienne holds up during the finale.

### The people of 1912 (the echoes)

- **Adèle Fontanieu**, 29, the engineer. Practical, warm, wry; the heart of the mystery. She talks
  to whoever comes after her ("Then I hope someone curious comes down here").
- **Hippolyte Cazenave-Roul**, the founder. Proud, theatrical, more worried about brochures than
  drains; not a villain.
- **Félicien Taulade**, the composer of the Sigh. Fussy about bar twelve.
- **Clémence Vialard**, 19, the Kursaal's first organist, who asks "why, though?"
- **Baptiste Loubière**, foreman of the waterworks. "Lion, Lyre, Spring. Like a little song."
- Passers-by: a bath attendant and a little girl, an usher, a mother and her son, a waiter, an
  audience.

## The missions

One chain, in this order (`src/game/story/chain.js`). Each starts the moment the one before is
complete, with a line in the journal from the person who sent you and a first hint that marks the
place on the map. Steps already done earlier count at once, so playing ahead never blocks anything.
"Needs" is what the zone or the talk must set; "sets" is what the story sets itself. Side quests
(the brass tokens of each zone) stay open alongside and are listed after the story.

| # | id | title | zone | giver | what you do | what you learn | needs (zone flags) / sets (story) | min |
|---|---|---|---|---|---|---|---|---|
| 1 | `greatHall.arrival` | Blandine's key | greatHall | Lucienne | Talk to Lucienne by the entrance. | Who you are, why you came; 1979 emptied the town; Marcel's rounds. Blandine's letter goes in the journal. | sets `story.m01.met`, `greatHall.note.letter` | 3 |
| 2 | `greatHall.lamps` | Light in the hall | greatHall | Lucienne | Find the lamp switch by the door. | The hall as it was in 1910. | `greatHall.lampsOn` | 4 |
| 3 | `greatHall.helper` | The little helper | greatHall | Lucienne | Wake Bouchon (Q), send him through the grille under the dais, read the pump log. | Bouchon's story; Marcel's 1979 log (61 degrees, the handwheel). The echo *The singing basin* plays on the dais. | `helper.awake`, `greatHall.pumpVent`, `greatHall.note.pumpLog` | 8 |
| 4 | `greatHall.water` | Warm water | greatHall | the pump log | Fetch the handwheel from the east gallery, fit it, open the valve, let the pool fill. | Warm water again. | `greatHall.wheelFitted`, `valveOpen`, `poolFull` | 10 |
| 5 | `town.square` | The man on the steps | town | Lucienne | Watch the echo *Too hot* at the pool's north end, tell Lucienne, cross the square to Gaston on the Kursaal steps. | The spring breathes; "build it lungs"; the echoes; Gaston pulled the stage fuse in 1979. | echo `greatHall.echo.tooHot`; sets `story.m05.told`, `story.m05.gaston` | 6 |
| 6 | `kursaal.curtain` | The last concert | kursaal | Gaston | Fit the fuse, work lights on, wind the fire curtain up, play one note on the organ. (K4's quest.) | The Kursaal as the water left it. The echo *The founder's rule* in the foyer, then *Bar twelve* at the organ: four bars, because the spring needs four. | the Kursaal's own flags | 22 |
| 7 | `kursaal.score` | The lost score | kursaal | Gaston / the echo | Find the two score pages (the pit dive, the upper stage box). (K4's quest.) | The pages are not the symphony: they are older. | the Kursaal's own flags | 8 |
| 8 | `town.pages` | The rest of the Sigh | town | Gaston, then Lucienne | Show Lucienne the pages; find three more: her back room, framed above Théo's oven, and Inès's (a question about bar twelve). | The Sigh, Taulade, 1912; played every dusk until 1958; Blandine's closing concert. The echo *Dusk on the square* plays at the bandstand. | `town.score3`, `town.score4`; sets `story.m08.shown`, `town.score5`, `story.theo.met`, `story.ines.met`, `story.ines.fourBars` | 14 |
| 9 | `town.buvette` | The spring pavilion | town | the back of Inès's page | Get the key from Odette, unlock the buvette, turn on its tap, watch the echo, send Bouchon through the grating to slide the hatch's bolt. | The underworks were sealed on purpose; Adèle left the grating loose for "someone curious". | `town.buvetteOpen`, `town.buvetteTap`, `town.hatchOpen`, echo `town.echo.hatch`; sets `story.m09.key` | 10 |
| 10 | `underworks.descent` | Under the town | underworks | Odette | Climb down, switch on the work lamps, find Adèle's office and read her logbook. | The plan: first the Long Drain, then the engine, then play. | visited `underworks`, `underworks.lampsOn`, `underworks.note.logbook` | 8 |
| 11 | `underworks.drain` | The Long Drain | underworks | the logbook | Find the three sluice gates (the echo gives their order), send Bouchon up the culvert to free the third, open Lion, Lyre, Spring. | How the drain works; the foreman's little song. | echo `underworks.echo.gates`, `underworks.culvertLatch`, `gateLion`, `gateLyre`, `gateSpring`, `drainOpen` | 14 |
| 12 | `underworks.engine` | The water engine | underworks | Odette | Under the stage: open the feed valve, prime the hand pump (hold E), release the brake. | The engine breathes for the organ (echo *First breath*). | `underworks.feedValve`, `enginePrimed`, `engineRunning` | 10 |
| 13 | `finale.sigh` | The evening Sigh | kursaal (finale) | Odette, then Lucienne | Up the stair through the stage trap; meet everyone at the organ; draw the two stops; play the melody, then the low note for four bars. | Blandine is listening on the telephone. | `finale.stops`, `finale.sighPlayed`; sets `story.m13.ready` | 10 |
| 14 | `finale.evening` | Hollow water | kursaal (finale) | the music | Watch the water go down; watch the opening night of 1912; talk to Marcel. | Adèle's thank-you across time; Marcel ends his rounds. The end. | `finale.waterDown`, echo `finale.echo.inauguration`; sets `story.m14.marcel` | 6 |

About 2 hours 15 minutes for the chain; the tokens add more for players who want them.

### How each mission hands over to the next

1 → 2 Lucienne: "But first, light... electricians loved doors." 2 → 3 Lucienne: "That brass fellow
by the door is Bouchon." 3 → 4 the pump log says where the handwheel is. 4 → 5 the pool fills and
the first big echo plays at its north end. 5 → 6 Gaston: "Fit it, throw the main switch, wind up
the fire curtain. Then play me one note." 6 → 7 the echo *Bar twelve* at the organ; Gaston: "Pick
up any pages you find." 7 → 8 Gaston: "That's older. Lucienne will know." 8 → 9 pencil on the
back of Inès's page: "The way down: the buvette." 9 → 10 the hatch opens; Odette: "Bouchon first,
then you." 10 → 11 the logbook: "first open the Long Drain." 11 → 12 Odette: "Now the engine." 12
→ 13 Odette: "The stair comes up through a trap in the stage." 13 → 14 the low note holds and the
water starts to sink.

### The echoes

| id | title | where | plays when | tells |
|---|---|---|---|---|
| `greatHall.echo.basin` | The singing basin, 1912 | the warm basin on the dais | `greatHall.helper` done | The spring breathes under the floor; "it wants a song of its own." |
| `greatHall.echo.tooHot` | Too hot, 1912 | the deck at the pool's north end, by the valve | `greatHall.water` done | 58 degrees; "build it lungs"; no drain the guests can see. |
| `kursaal.echo.founder` | The founder's rule, 1912 | the foyer, west of the middle | `town.square` done | The Sigh every evening at dusk, and nobody asks why. |
| `kursaal.echo.rehearsal` | Bar twelve, 1912 | the stage, by the organ console | `kursaal.curtain` done | Wait for the organ; four bars, not three: the spring needs four. |
| `town.echo.dusk` | Dusk on the square, 1912 | round the bandstand | `kursaal.score` done | "So the spring can sleep." What if nobody plays it? |
| `town.echo.hatch` | The sealed hatch, 1912 | the buvette's counter | `town.buvetteTap` | The plans hidden; the grating left loose on purpose. |
| `underworks.echo.logbook` | Adèle's last entry, 1912 | the desk in her office | `town.buvette` done | Drain, engine, play. |
| `underworks.echo.gates` | Testing the gates, 1912 | the Long Drain's gates | `underworks.descent` done | Lion, Lyre, Spring: downstream to upstream. |
| `underworks.echo.engine` | First breath, 1912 | the water engine | `underworks.engineRunning` | "I've built lungs, Maître. You write the breathing." |
| `finale.echo.inauguration` | The opening night, 1912 | the stage front and the stalls | `finale.waterDown` | The first Sigh; Adèle thanks you. |

## What each zone must provide

Flags are set with `play.state.setFlag(id, true)` in the zone's `.play.js`. Every flag the story
waits for is listed in `src/game/story/flags.js`; change both together.

### The Great Hall (built)

- Flags already set by `greatHall.play.js` and the helper: `greatHall.lampsOn`, `wheelFitted`,
  `valveOpen`, `poolFull`, `pumpVent`, `note.pumpLog`, `helper.awake`. Nothing new to build.
- Lucienne stands at (-3.2, 0, 20.4), left of the way in, facing the start. She leaves once
  `town.square` is done.
- Echoes: *The singing basin* on the dais at (3.6, 0.45, -18.6); *Too hot* on the deck by the valve
  at (-1.5, 0, -14.6).
- The pump log is now signed "M. Tisserand, night attendant", and the hall has a second note,
  Blandine's letter (`greatHall.note.letter`), which Lucienne's first talk hands to the journal.
- Suggestion: after `finale.sigh`, the Attendant could stop his rounds (his route's `when`), and his
  lantern hang by the baths' door.

### The Kursaal (being built on `p1-kursaal` by K4)

- The story uses two Kursaal quests as missions 6 and 7, with the ids they have on master today:
  **`kursaal.curtain`** (fuse, work lights, winch, curtain, one organ note) and **`kursaal.score`**
  (the two score pages). If K4 renames them, change `CHAIN` in `src/game/story/chain.js`. The story
  reads none of the Kursaal's flags itself (only `{ done: 'kursaal.curtain' }` and
  `{ done: 'kursaal.score' }`), so K4's new flag names (`kursaal.fuseFitted`, `lightsOn`,
  `curtainUp`, `organPlayed`, `score1`, `score2`) need no change here.
- Gaston sits on the portico at (3.5, 0, -62.3), between the east columns, facing the square. The
  portico is inside the Kursaal zone, so talking to him also makes `kursaal.curtain`'s own start
  (`visited kursaal`) true: mission 6 appears the moment mission 5 ends.
- Echoes: *The founder's rule* in the foyer at (-4.0, 0, -76.0); *Bar twelve* on the stage at
  (4.5, 0.6, -120.5), beside the console.
- For K4, at merge: `kursaal.score`'s first step has no map target until its second hint (the
  pit); every other mission marks a place from its first hint or its step. Please give it one.
- The two Kursaal score pages are the first pages of the Sigh. The master text fits ("Bar 12: wait
  for the organ", "a single low note held for four bars"); only "an unfinished piece" should read
  "an old piece" (the Sigh is complete: five pages, the last three in the town, `town.score3..5`),
  and the quest's "the last night's score" can stay: Gaston's twist is that these pages are older.

### The town square and street (P2, not built)

The town brief (`docs/town.md`) was not on master when this was written; its "Who you meet here"
should match the cast above (Lucienne, Théo, Inès, Odette; Gaston on the Kursaal steps). If it
differs, the brief and this file must be reconciled. Positions in `src/game/quests/town.js` and
`src/game/dialogue/town.js` are **to place**: metres from the town's origin, taken as the middle
of the square at the foot of the bandstand. The square lies between the Great Hall's north door
(z -22) and the Kursaal's steps (z -60), so that origin is near world (0, -0.9, -41).

Landmarks the story needs (by name; the builder places them):

- **the bandstand** in the middle of the square (floor about 1.2 m up): Inès stands on it; the echo
  *Dusk on the square* plays round it.
- **Pianos Bressolier** (Lucienne's shop), on the square: Lucienne at its door. In its **back room**,
  among pianos and piano benches, score page 3: set `town.score3` when picked up.
- **Pâtisserie Lamourette** (Théo's), on the square: Théo leans in its door. Upstairs (an outside
  stair at the back, its third step broken), score page 4 framed above the oven: set `town.score4`.
- **the buvette**: a round glass-and-iron drinking pavilion on the square, near the Kursaal steps,
  with a marble counter and a brass spring tap. Its door is locked until `story.m09.key` is set
  (Odette gave the key); opening it sets `town.buvetteOpen`. Holding E on the tap sets
  `town.buvetteTap` (warm water runs). At the foot of the counter, a loose iron grating: a helper
  target `{ id: 'town.hatchVent', kind: 'vent' }` whose far end slides the hatch's bolt and sets
  `town.hatchOpen`; then the hatch in the floor opens on a ladder down to the underworks.
- **the Garage du Parc**, down the street, with an old petrol pump: Odette in front of it.
- **Adèle's plaque** in the square, under the pigeons (mentioned by Lucienne; a nice detail).
- Score page 5 needs no thing in the world: Inès hands it over in her talk (`town.score5`).

### The underworks (P4, not built)

Adèle's 1912 waterworks under the town, from the buvette's hatch north to beneath the Kursaal's
stage. Positions in `src/game/quests/underworks.js` and `src/game/dialogue/underworks.js` are
**to place**: metres from the foot of the ladder under the hatch. Needs:

- the ladder down from the hatch (entering the zone makes `visited underworks` true); Odette waits
  beside its foot;
- a long brick gallery with a channel of warm water; a big slate **switchboard** with brass levers
  near the ladder: `underworks.lampsOn`;
- **Adèle's office** down a west passage, door painted A. FONTANIEU, a desk with her logbook:
  reading it sets `underworks.note.logbook`;
- **the Long Drain's three sluice gates**, side by side, a casting on each wheel: a lion
  (downstream), a lyre, a spring (upstream). Each opened sets `underworks.gateLion` / `gateLyre` /
  `gateSpring`. Opened in that order, the drain runs: `underworks.drainOpen`. Any other order chokes
  the channel (a gurgle, the gates fall shut, the gate flags go back to false); no harm, try again.
  The Spring gate's wheel is latched from the far side until the helper goes up the culvert beside
  it (helper target `{ id: 'underworks.culvert', kind: 'vent' }`): `underworks.culvertLatch`;
- **the water engine** under the Kursaal's stage: a feed valve (big red wheel) →
  `underworks.feedValve`; a hand pump (hold E until the gauge stands up) → `underworks.enginePrimed`;
  a brake lever on the flywheel → `underworks.engineRunning`, after which the organ has wind;
- a stair from the engine room up to a trap in the Kursaal's stage (the finale's way in).

### The finale (P4, in the Kursaal)

Positions in `src/game/quests/finale.js` and `src/game/dialogue/finale.js` are real Kursaal
coordinates; the finale's people stand in zone `kursaal` (their ids start with `finale.`). Needs:

- the stage trap where the engine room's stair comes up (about (0, 0.6, -121.5); to place);
- the whole organ console: stop knobs on its jambs, and keys. Drawing exactly the two stops of page
  3 (Bourdon 16, Flûte douce 8) sets `finale.stops`. Playing the melody of page 4 (five notes up
  and back down, like a breath) then holding the lowest key for four bars sets `finale.sighPlayed`
  (Inès counts the bars out loud; a forgiving tempo; three bars is "rushed": hold on);
- the water in the stalls sinking to the floor, slowly, while the low note sounds; when it ends,
  `finale.waterDown`;
- the townsfolk on the stage from `underworks.engine` on (Lucienne by the console with a
  telephone on a long cord, Gaston in his box, Théo, Odette, Inès with a violin), Marcel at the
  stage front from `finale.sigh` on. The echo *The opening night* fills the stage front and the
  dry stalls.

## For the runtime (dialogue engine, figures, echoes)

- Conditions are the quest system's, plus **`{ done: 'questId' }`** (that quest is complete),
  added to `check()` in `src/game/quests.js`. It asks `ctx.done(id)`: pass the quest book's own
  context, `systems.quests.ctx`, which has it.
- The story's flags are set by lines (`set`), choices (`set`) and echoes (their id when played);
  `seen:<node id>` is available but the story does not need it.
- `src/play/systems.js` loads every quest file through `linkFiles()` (`src/game/story/chain.js`),
  which adds the chain's starts and puts the missions in story order in the journal.
- Zone ids used: `greatHall`, `kursaal`, `town`, `underworks`. The town and underworks positions
  are relative and marked "to place" until those zones exist; the runtime may simply not show
  people of a zone that is not loaded.
- The talk lists are written so the last entry always applies; a choice never blocks the chain (the
  one with a `need`, Inès's "four bars", only changes her answer and a small flag).
