// The keys shown on the Controls card, in the order they are listed.
// To add a key later (a new tool, a map), add a line here; the card is built from this list.
// `keys` are the caps shown side by side; `action` is what they do, in plain words.
export const CONTROLS = [
  { keys: ['W', 'A', 'S', 'D'], action: 'Move' },
  { keys: ['Mouse'], action: 'Look around' },
  { keys: ['Space'], action: 'Jump, swim up, climb' },
  { keys: ['Shift'], action: 'Sprint' },
  { keys: ['C'], action: 'Crouch, dive' },
  { keys: ['E'], action: 'Use, pick up, put down' },
  { keys: ['Click'], action: 'Throw what you carry' },
  { keys: ['F'], action: 'Flashlight' },
  { keys: ['P'], action: 'Photo mode (ray traced); Enter saves the picture' },
  // [systems]
  { keys: ['J', 'M'], action: 'Journal, map' },
  { keys: ['Q'], action: 'Call the helper; send it where you look' },
  // [/systems]
  { keys: ['Esc'], action: 'Pause' },
];
