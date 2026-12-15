# The dive: what the game is now (decided 15 Dec 2026)

This brief comes before `docs/story.md` where the two disagree. The city above stays calm and
sunny; the deeper you dive, the more frightening it gets. Everything already built (the city, the
Great Hall, the Kursaal, physics, sound, motion, townsfolk system) is kept and reused.

## The premise
- **You** are a salvage diver (he). A small, sketchy, awkward salvage company has hired you. The
  money is worth it, and he needs it.
- **The contract:** go into the flooded spa quarter of Aiguecreuse-les-Bains and bring back
  valuables: trophies, awards, medals, stage props, instruments and artifacts, from three places:
  - the Great Hall (a flooded room and hall);
  - the Kursaal concert hall;
  - what lies under it.
- **The company:** one contact you meet in person in the square. He is nervous and evasive and
  talks too much about the pay. After that he talks to you over a dive radio. The company knows
  more than it says, and that is revealed late in the game.

## The shape of the game
1. **The city, golden hour, calm.** The company's van is parked in the square. You unload the
   scuba kit and set up the first air station. A few people are about. It is pretty and
   slightly off.
2. **The Great Hall.** Shallow flooding. The first finds teach you the gear. Unease, no danger
   yet.
3. **The Kursaal.** The flooded stalls and the orchestra pit hold props and awards. Then the
   first wrong things happen: music with no source, a figure in a box that is gone when you
   look again. The pit floor has a breach that goes down.
4. **The Deep: the drowned city of performances.** Under the Kursaal lies an impossibly vast,
   timeless city.
   - **What it is made of:** every play and concert ever staged there, as stage sets that have
     grown into streets and buildings:
     - an opera palace of 1912;
     - a cabaret of the 1920s;
     - a variety theatre of the 1950s;
     - a rock stage of the 1970s;
     - a circus big top;
     - marionette theatres;
     - painted backdrops as tall as cliffs.
   - **What still plays:** whole audiences sit frozen in their rows, and orchestras play on.
   - **Its sound:** music drifts through the water, muffled and echoing, from performances that
     repeat for ever.
   - **Its size:** really big, made of districts, one per production. You can see 20-35 m in the
     water, and the darkness hides the rest.
5. **The way out.** The last find is the most valuable. Taking it wakes the whole city, and you
   must get out. The company's real reason is revealed at the end.

## Horror rules
- **What it should feel like:** grim, dark and frightening, with moments that make you jump.
  It stays playable:
  - the helmet lamp always works;
  - the dark stays readable (silhouettes, rim light, the lamp's beam in the silt);
  - paths read by light and shape.
- **Creatures:** they are born from the performances. They hunt you and try to kill you, with
  anomaly-horror vibes: wrong proportions, wrong motion, things that freeze when looked at,
  things that copy the audience.
  - One main creature is the most terrifying. It stalks, then lunges.
  - Every design is our own: never copy a creature, name or look from an existing game,
    film or franchise.
- **Fair warning before a real attack:** a sound cue (a whisper from the prompter's box, the
  music skipping, a stalled bubble), then a glimpse, then the attack. Jump scares are paced:
  build-up, release, quiet. Most build-ups are false alarms; real attacks are rarer and land
  hard.
- **Death:** when a creature kills you:
  - you are seized;
  - the view is yanked to its face and shaken violently;
  - darkness tears across the screen, with a scream through the water;
  - then black, and you wake at the last air station.
  - You keep what you found. It is shown by motion, sound and the creature, with no blood
    or body parts.
- **The spooky setting** (`off` / `normal` / `hard`, from the Attendant) scales how often and
  how hard scares come. `off` keeps creatures away, for tests and for anyone who wants to
  explore.

## The gear
- **Scuba kit:** tank, mask, fins, helmet lamp, dive computer (depth, air, compass), radio.
- **Air is almost unlimited:** a full tank lasts a few minutes (`TUNING.dive`, about 4 minutes
  calm, faster when sprinting or panicking). After that you must breathe:
  - surface;
  - reach an air pocket (trapped under domes, balconies, the fly tower);
  - or reach an air station.
  - Low air brings a heartbeat, a narrowing view and the alarm.
  - Running out means blackout, then the last air station.
- **Air stations are the checkpoints.** You set them up as you go deeper (E on a marked
  spot).
- **Underwater:**
  - 3D swimming with fins;
  - bubbles;
  - muffled hearing;
  - silt that the lamp lights up;
  - light shafts near the surface, none deep down.

## Finds (to retrieve)
- Each find has an id (`find.<zone>.<name>`), a value in francs, a weight and a place to stand
  it.
- You carry finds to a salvage basket and send them up.
- The company's list in the journal shows each find as found or missing, with the money earned.

## Where things are (world coordinates, metres; +x east, +z south, y up)
- **The Deep:** zones `deep.<district>` under the Kursaal and the town, from y = -12 down to
  about -90, x -300..300, z -420..120.
  - Streamed by district, each with `low`/`high` cells like the town.
  - The fog distance limits what is drawn, so it stays cheap. The lights stay constant in
    number.
- **The entrance:** the breach in the Kursaal's orchestra pit floor.

## Built on what exists
- **Swimming and water:** `src/player/`, `src/engine/water*`.
- **Echoes:** figures that replay scenes (`src/actors/npc.js`, `src/play/talk.js`). They become
  performers and audiences.
- **The Attendant:** its patrol, sight and catching become the base of the creatures.
- **Audio rooms:** echo by room.
- **Motion:** cloth drifts underwater, and hanging things sway.
- **Rule:** keep the quest, flag, thing and token systems as they are, and give everything an id.
