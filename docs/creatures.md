# The creatures of the drowned city (decided 15 Dec 2026)

Our own designs. None copies a creature, name or look from another game, film or franchise.
Rules: `src/game/hunt.js`, `src/game/anomalies.js`. Figures, director wiring and the kill:
`src/actors/creature.js`, `src/actors/anomalies.js` (the lesser anomalies below are not built yet;
the hunting anomalies are). It hunts in zones named `deep.*`; `?hunt=1` tries it in any water. Numbers:
`TUNING.hunt`. Sounds: `src/audio/cues.js` (whisper, joints, stinger, scream, limbCreak, knuckles, murmur). Pacing and warnings: `docs/dive.md`, Horror rules.

## The Understudy (the main creature)
Every company kept an understudy: someone who learned every part and waited in the wings for a
night that never came. Under the Kursaal the waiting went on for a century, and the waiting grew
into a body. It wants the one thing an understudy wants: to take your place.

- **Shape.** A performer who should not exist. About 3 m from the hem to the crown, thin as a
  coat on a hanger. The spine is too long: seven joints where a person has three, so it bends
  like a bow in places a back cannot. The neck is long enough to fold. Each arm has an extra
  joint between the elbow and the wrist and bends backwards at it; the white stage gloves end in
  fingers as long as a hand.
- **The mask.** A pale porcelain face, calm, with narrow slanted eye slits, no nose, and a thin
  closed smile that is too wide. A crack runs from the brow down through the left eye; a line of
  worn gilt rims it. The mask does not move with the head: whatever the head does under it
  (snapping sideways, tipping upside down), the mask stays level and turned to you. It catches
  the lamp from very far and glows faintly in the dark, so the first thing you see of it is
  always a face hanging where nothing should be.
- **The costume.** Oxblood stage velvet gone black, a collar of tarnished gold braid, and a long
  train that has rotted into strips. Below the waist there are no legs, only the strips, which
  drift like weed and never hang still. Sleeves end in ragged ribbons.
- **How it moves.** Bones driven by code. Drifting, it hangs upright with its gloved hands
  slowly opening and closing. Stalking, it pulls itself through the water with long, slow
  over-arm strokes, the spine rippling like an eel's. The head twitches to new angles in single
  frames, never in between.
- **The rule it lives by: the tableau.** It is a performer, and your lamp is its spotlight. In
  the beam it must hold its pose, exactly, like an actor in a tableau: no breath, nothing but
  the strips of the costume moving in the water. In the dark between cues it moves, and it moves
  fast when your back is turned. You hear it then: knuckles and joints popping, cloth dragging
  through water. Held in the light long enough, the scene ends: it takes a slow, deep bow and
  sinks back into the dark.
- **The attack.** Stage left, in the dark at the edge of the beam: a glimpse. Then it closes in
  while you look away. Within a few metres it draws back (the warning: a sharp intake, the mask
  tilting) and lunges, arms flung wide.
- **The kill.** It seizes you; the view is yanked to the mask and shaken; darkness tears across
  the picture; a scream through the water; black. You wake at the last air station with your
  finds. Motion, sound and the mask only: no blood, no body parts.
- **Escape.** Break its line of sight (it searches, then gives up), reach an air pocket or an
  air station (it will not enter them: it waits at the edge, staring, then leaves), squeeze into
  a gap too tight for it, or hold it in the lamp until it bows.
- **Its voice.** A singer's held note slowed down and breaking, pitched where no voice sits,
  heard muffled through the water; under it the creak of the joints. The lunge has its own
  stinger: a brass-and-strings stab with a choir's shriek inside it.

## The hunting anomalies (built 16 Dec 2026)
An attack does not always send the Understudy (`TUNING.hunt.attackKinds`: about half the time).
Each of these kills like it does, and each gives a fair warning first: its own sound and a sight of
it, and it may not move until that warning is over (`tell`). Built with the people's kit, in the
Deep's figure material, one draw call.
- **The mannequin.** A chorus performer in pale robes, standing on the floor as on its stage. A
  wooden creak, and it is there. It moves only while you are not looking at it, creaking each time
  it starts, and each time you look back it stands in a different pose; at your shoulder it reaches.
- **The stagehand.** Thin, in a cap and overalls, scuttling upside down along whatever is over you,
  its head turned right round so its face looks down. Its knuckles tick on the boards. Over you it
  stops and ticks (with the stinger), then drops. Your lamp drives it back up into the dark.
- **The risen.** In a theatre, every head in the rows turns to you at once with a low murmur. Then
  one of them is out of its seat, standing. It drifts after you slowly while you watch, quickly when
  you do not; the lamp holds it. When it is over, it is back in its seat.
The drowned audiences themselves are not quite people any more: arms and necks a little too long,
shoulders hunched, heads tilted further over than a neck should hold, faces in shadow, under veils
or loose wet hair, with only the milky glint of the eyes. Watchers' heads creep round to follow you
at the dim edge of your view and hold still in the lamp; whoever the lamp has just left has turned
a little in its seat toward you by the time you light it again.

## Lesser anomalies (for the director to place)
Cheap things that are wrong. They frighten and raise your panic (you breathe faster); they do
not kill.
- **The attentive spectator.** One drowned theatregoer in a row of empty seats, grey as the
  silt. Its head turns to follow you, smoothly, past where a neck can turn, all the way round.
  Light it and it stops; look away and it is looking again.
- **The prompter's hand.** From the prompter's box at the lip of a stage, a long white glove
  reaches out, palm up, fingers curling as if feeding you your line. A hiss of a whisper comes
  with it. Lit, it snaps back into the box.
- **The marionette.** A child-sized puppet in a faded harlequin costume drops from the flies on
  its strings, jerks to a stop at head height, swings, and lifts its painted face to you.

## The scare director
`calm` → `unease` → `build-up` → `false alarm` or `attack` → `release` → `quiet`. Time, depth,
the spooky setting and how recently you were scared set the pace. Every build-up gives the same
four warnings (a whisper from nowhere, the drifting music skipping, your bubbles stalling, the
lamp flickering once); most end in a false alarm (a glimpse, a lesser anomaly, or nothing);
few end in an attack. After any scare comes a quiet stretch with nothing at all. `off` keeps
every creature away.
