// The Kursaal's little story, as rules (docs/kursaal.md, "What to do in P1"). Pure logic, no
// three.js, so Node can test it; src/world/zones/kursaal.play.js draws what these rules decide.
//
//   1. The stage is dark and the iron fire curtain hangs half lowered. On the night of the flood
//      the stage manager pulled the main fuse of the stage lighting, so the rising water would not
//      short it, and left it on his desk. Find it in his box at stage right (swim to the stage,
//      climb out at stage right) and fit it in the fuse cabinet.
//   2. Throw the main switch beside it: the stage work lights come on, and with them the power for
//      the curtain winch.
//   3. Hold E on the winch: its motor winds the curtain up while you hold the handle, and a pawl
//      holds it wherever you let go. At the top the organ stands in the light, and its lowest pipe
//      starts to breathe.
//   4. Play the organ: one key sounds (the rest come later in the game).
// Around the hall: 8 brass tokens and the first 2 score pages.
//
// Every name is written out here once, so prompts, tests and the play file say the same thing.

export const ZONE = 'kursaal';
const id = (n) => `${ZONE}.${n}`;

export const KURSAAL = {
  // things used with E (play.thing) and the one you carry (play.carryable)
  things: { fuseBox: id('fuseBox'), mainSwitch: id('mainSwitch'), winch: id('winch'), organ: id('organ') },
  fuse: id('fuse'),
  // saved progress (GameState flags). winchWound is a number 0..1: how far the curtain has been
  // wound up (the pawl keeps it, and so does the save). breachFound: the diver's lamp has seen the
  // hole in the orchestra pit's floor (the dive story, docs/dive.md: the way down to the Deep).
  flags: { fuseFitted: id('fuseFitted'), lightsOn: id('lightsOn'), winchWound: id('winchWound'), curtainUp: id('curtainUp'), organPlayed: id('organPlayed'), breachFound: id('breachFound') },
  // the dive's air station here (src/play/dive.js; setting it up sets `<id>.set`): on the level
  // strip just inside the west stalls door, where the water begins. pos is its foot; yaw the way
  // it faces (you wake a step east of it, in the side aisle, facing it).
  station: { id: id('station1'), pos: [-10.2, -0.44, -88.1], yaw: Math.PI / 2 },
  // The breach in the pit floor (the same hole deep.layout.js names DEEP.shaft.breach): seen once
  // the eyes are this close to its middle, under water in the pit.
  breach: { pos: [0, -4.2, -111], see: 3.2, hole: { rx: 1.35, rz: 1.0 } },   // the hole drawn in the pit floor; within `see` m you have seen it
  tokens: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => id('t' + i)),
  pages: [1, 2].map((i) => id('score' + i)),
  lampGroup: 'workLights',        // the lamps the main switch powers (kursaal.hall.stage.js)
  // How long the winch's motor takes to wind the curtain from where it hangs at the start to the
  // top, if you hold the handle all the way (s). One number for the rules and the e2e test.
  windSeconds: 6,
};

// Where the story stands, from the saved flags: the next thing to do.
//   'fuse'    the fuse is not fitted (find it, carry it to the cabinet)
//   'lights'  fitted, but the main switch is off
//   'winch'   the lights are on; the curtain is not up yet
//   'organ'   the curtain is up; the organ has not been played
//   'done'
export function nextStep(flag) {
  const F = KURSAAL.flags;
  if (!flag(F.fuseFitted)) return 'fuse';
  if (!flag(F.lightsOn)) return 'lights';
  if (!flag(F.curtainUp)) return 'winch';
  if (!flag(F.organPlayed)) return 'organ';
  return 'done';
}

// The main switch only does something with a fuse in the cabinet. Switching off is always allowed
// (the lights go out, and the winch stops: it runs on the same circuit).
export const switchLive = (flag) => !!flag(KURSAAL.flags.fuseFitted);
export const winchPowered = (flag) => !!flag(KURSAAL.flags.fuseFitted) && !!flag(KURSAAL.flags.lightsOn);
// The organ's wind only comes once the curtain is up (its lowest pipe starts to breathe then).
export const organReady = (flag) => !!flag(KURSAAL.flags.curtainUp);

// How far the curtain is wound (0..1), from the saved number. A curtain counted as up is wound
// all the way, whatever the number says (an old save, or one written halfway through a frame).
export function woundOf(flag) {
  if (flag(KURSAAL.flags.curtainUp)) return 1;
  const w = Number(flag(KURSAAL.flags.winchWound, 0));
  return Number.isFinite(w) ? Math.min(1, Math.max(0, w)) : 0;
}

// The winch: while powered and held, it winds at 1/seconds per second; let go, the pawl holds it.
// Returns the new wound (0..1).
export function windStep(wound, dt, { powered, held, seconds = KURSAAL.windSeconds }) {
  const w = Number.isFinite(wound) ? Math.min(1, Math.max(0, wound)) : 0;
  if (!powered || !held || !(dt > 0) || !(seconds > 0)) return w;
  return Math.min(1, w + dt / seconds);
}

// The curtain's height (its part's level: 0 = down, 1 = up) for a wound: from where it hung at
// the start (`start`, half lowered) up to the top.
export const curtainLevel = (wound, start) => start + (1 - start) * Math.min(1, Math.max(0, wound));

// Seconds still to hold the handle for the rest of the way up (the hold that play.js times).
export const holdLeft = (wound, seconds = KURSAAL.windSeconds) => Math.max(0.05, (1 - Math.min(1, Math.max(0, wound))) * seconds);

// What the player is told at each thing, from the state. Short, plain, and a hint when it refuses.
export function prompts(flag) {
  const F = KURSAAL.flags, fitted = !!flag(F.fuseFitted), on = !!flag(F.lightsOn), up = !!flag(F.curtainUp);
  return {
    fuseBox: fitted ? null : { text: 'The fuse holder is empty' },
    mainSwitch: { key: 'E', text: on ? 'Switch off the stage lights' : 'Switch on the stage lights' },
    winch: up ? null : winchPowered(flag) ? { key: 'E', text: 'Wind up the fire curtain' } : { text: 'The winch motor has no power' },
    organ: up ? { key: 'E', text: 'Play the organ' } : { text: 'The keys go down without a sound' },
  };
}

// Why a thing refuses, as a toast.
export const HINTS = {
  fuseBox: 'An empty fuse holder. The fuse must be somewhere in this box.',
  deadSwitch: 'The lever drops with a dead clack. No fuse, no current.',
  winch: 'The winch is electric. Its motor needs power from the stage.',
  organ: 'No wind in the pipes. The organ is waiting for something.',
};
