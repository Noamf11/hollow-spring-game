# Hollow Spring

A first-person exploration and horror game that runs in a web browser (three.js, WebGL2, plain JavaScript modules, no build step).

**Play the current build:** https://noamf11.github.io/hollow-spring-game/

**Source:** https://github.com/Noamf11/hollow-spring-game

## The game
You are a salvage diver. A sketchy, slightly awkward company hires you to bring back precious things (props, instruments, awards, programmes) from the flooded buildings of an abandoned spa town. The pay is worth it.

- **Above the water, calm:** a quiet spa-town square at golden hour. You meet the company's contact at a van in the square, then get your scuba kit.
- **The Great Hall and the Kursaal:** a flooded 1912 concert hall. A breach in the orchestra pit floor leads down.
- **Below, horror:** a vast, timeless drowned city holding every play and concert ever performed there. It has districts for opera (1912), cabaret (1920s), variety (1950s), rock (1970s), the circus and marionettes. Music drifts through the water. Anomaly creatures live there, and one of them hunts you.
- **Rules of fear:**
  - Scares come with fair warnings and are paced.
  - Death is implied, never gory, and you go back to the last air station.
  - Your air lasts a few minutes between breaths; air pockets and air stations refill it.
  - A spooky setting scales the scares.

The full design is in [docs/dive.md](docs/dive.md). It wins over older docs where they disagree.

## Run it on your computer
```bash
npm run serve
```
Then open the address it prints. Useful address switches:
- `?q=lowest|low|medium|high|ultra`: quality.
- `gi=0`: no bounce light, so it starts fast.
- `test=1`: test mode.

## Controls
| Key | Action |
|---|---|
| WASD | move |
| Mouse | look |
| Space | jump, swim up, climb |
| Shift | sprint |
| C | crouch, dive |
| E | use, pick up, put down |
| Click | throw what you carry |
| F | flashlight |
| P | photo mode (ray traced) |
| J / M | journal / map |
| Q | call the helper |
| Esc | pause |

## Where things are
- `src/engine/`: drawing (materials, light, baked lightmaps, water, post effects, wind).
- `src/world/kit/`: the construction kit.
- `src/world/zones/`: one file per area, plus `<zone>.play.js` for what you can do there.
- `src/player/`, `src/physics/`: movement and collision (Rapier).
- `src/play/`: using, carrying and throwing things, talking.
- `src/game/`: rules, quests, dialogue and save. These files do not import three.js, so Node can test them.
- `src/audio/`, `src/ui/`; `tools/` (bake, shots, perf, publish-check); `tests/unit`, `tests/e2e`.
- `docs/`: design briefs. `progress/progress.json`: what is done and what is left (`npm run progress`).

## Checking work
- `npm test`: unit tests.
- `node tests/e2e/play.js --port 8211`: plays the hall in a headless browser.
- `node tools/shots.js --q medium --marks all`: pictures from every bookmark.
- `npm run publish-check`: the published copy loads with no errors.

## Branches
`main` is the tested, playable game. Work in progress (the Kursaal, the town, the dive and creatures, the drowned city, the story) is merged into `main` as each part passes its tests.

## For AI helpers (ChatGPT, Codex, Claude)
Read [AGENTS.md](AGENTS.md) first: it holds the rules, the speed budgets and how to check work. Then read [docs/dive.md](docs/dive.md). Keep every gameplay number in `src/tuning.js`. This is an original game: never copy another game's name, rooms, art, music or code.
