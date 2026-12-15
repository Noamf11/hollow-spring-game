# Where we are

A short note so anyone (a person or a new AI session) can pick up the work. Update it at every
milestone. The plan is milestones M0 to M6 (see the "Build order" in the plan; summary below).

## Milestones
| # | Milestone | State |
|---|---|---|
| M0 | Setup: libraries, server, tests, debug API | done |
| M1 | One room that feels right: the Great Thermal Hall | in progress |
| M2 | Game systems: quests, journal, map, helper robot, the Attendant | not started |
| M3 to M5 | Chapters 1 to 5 and the Encore | not started |
| M6 | Polish, full test pass, final publish | not started |

## M1, as of 14 Dec 2026
Done on master:
- Lighting: sun with shadows, bounce light (`gi.js`), reflections, light shafts, dust in the
  sunbeams, AO, bloom, colour grade. Generated stained-glass windows and hall music in `assets/`.
- Gameplay layer (`src/play/`, `src/game/state.js`, `src/engine/lamps.js`,
  `src/world/zones/greatHall.play.js`): the valve puzzle with the missing red handwheel, the lamp
  switch with its wave of lamps, 8 brass tokens, balls to carry and throw, saved progress.
  Browser test: `node tests/e2e/play.js` (40 checks).
- Tools: `tools/shots.js` (pictures and numbers per bookmark), `npm run publish-check`.

Being built in parallel (each in its own git worktree under `.claude/worktrees/`, each followed by
an independent review and a fix round, then merged into master by the lead):
- player: walk, sprint, crouch, jump, ledge climb, swim, flashlight (built, in review)
- water: surfaces, reflections, ripples, caustics, under water, steam (built, in review)
- hall: architecture detail, materials, stained glass from the generated pictures
- ui: title, pause menu, settings, prompts, toasts
- audio: footsteps, room echo, ambience, music, the play sounds

Next:
1. Merge player and water, run every test, publish a first playable link.
2. Merge hall, ui and audio; publish again.
3. P7, the vibe: warm golden light, calm water, haze (targets in `PROMPTS.md`).
4. The player plays it and judges look and feel; then M2.

## Open questions for the player
- The game's name (working title Hollow Spring).
- The 8-note organ theme (default D F A G E D C D).
- Names for the helper robot and the Attendant.
