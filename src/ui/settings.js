// What the Settings panel offers, grouped as it is laid out (two columns: the first two groups
// on the left, the rest on the right). Each entry edits one key of game.settings.
//
//   type 'choice'  a row of options; `reload: true` means the change only takes effect after the
//                  page reloads (quality changes shaders and buffer sizes), so it waits for Apply
//   type 'range'   a slider. `toSetting` / `fromSetting` convert between what the slider shows
//                  and what is stored (brightness is shown in photographic stops, stored as a factor)
//   type 'toggle'  on or off
//
// Every change except quality is applied the moment it is made, through game.applySettings, so
// the picture behind the panel previews it and it is remembered for the next visit.
const pct = (v) => (v <= 0.001 ? 'Off' : Math.round(v * 100) + '%');

export const SETTING_GROUPS = [
  { title: 'Picture', column: 0, items: [
    { key: 'quality', label: 'Quality', type: 'choice', reload: true,
      options: [['lowest', 'Lowest'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']],
      note: 'Changing quality reloads the page.' },
    { key: 'exposure', label: 'Exposure', type: 'range', min: -2, max: 2, step: 0.1,
      toSetting: (v) => Math.pow(2, v), fromSetting: (x) => Math.log2(x || 1),
      format: (v) => (Math.abs(v) < 0.05 ? '0 stops' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1) + (Math.abs(Math.abs(v) - 1) < 0.05 ? ' stop' : ' stops')) },
    { key: 'fov', label: 'Field of view', type: 'range', min: 60, max: 100, step: 1, format: (v) => Math.round(v) + '°' },
    { key: 'lens', label: 'Lens effects', type: 'range', min: 0, max: 1, step: 0.05, format: pct,
      note: 'Soft lens curve and film grain.' },
    // 50% blurs over half of each frame's movement, like a film camera's shutter (post.js)
    { key: 'motionBlur', label: 'Motion blur', type: 'range', min: 0, max: 1, step: 0.05, format: pct },
    { key: 'hdr', label: 'HDR screen', type: 'choice', reload: true, options: [['auto', 'Auto'], ['off', 'Off']],
      note: 'On an HDR screen (for example a MacBook Pro, in Chrome or Edge), the sun, lamps and glints shine brighter than white. Reloads the page.' },
    { key: 'hdrPeak', label: 'HDR brightness', type: 'range', min: 2, max: 8, step: 0.5, format: (v) => v.toFixed(1) + '× white',
      note: 'How much brighter than white the brightest highlights may be.' },
    // see engine/raytrace.js
    { key: 'raytrace', label: 'Ray tracing', type: 'choice', options: [['off', 'Off'], ['still', 'When still'], ['always', 'Always (slow)']],
      notes: { off: 'The drawn picture only.', still: 'Stand still and the view turns path-traced within seconds. P: photo mode.', always: 'Path-traced even while you move: grainy, and slow.' } },
    { key: 'rtScale', label: 'Ray tracing resolution', type: 'range', min: 0.25, max: 1, step: 0.05, format: (v) => Math.round(v * 100) + '%' },
  ] },
  { title: 'Mood', column: 0, items: [
    { key: 'spooky', label: 'Spooky level', type: 'choice', options: [['off', 'Off'], ['normal', 'Normal'], ['hard', 'Hard']],
      notes: { off: 'Only quiet, empty rooms.', normal: 'Now and then, something feels wrong.', hard: 'The baths do not want you here.' } },
  ] },
  { title: 'Control', column: 1, items: [
    { key: 'sensitivity', label: 'Mouse sensitivity', type: 'range', min: 0.2, max: 3, step: 0.05, format: (v) => v.toFixed(2) + '×' },
    { key: 'invertY', label: 'Invert mouse Y', type: 'toggle' },
    { key: 'headBob', label: 'Head bob', type: 'range', min: 0, max: 1, step: 0.05, format: pct },
  ] },
  { title: 'Performance', column: 1, items: [
    { key: 'fpsMeter', label: 'Frame-rate meter', type: 'toggle',
      note: 'F3 also switches it: frames a second and milliseconds per frame.' },
    { key: 'dynres', label: 'Automatic resolution', type: 'toggle',
      note: 'Fewer pixels while frames run slow, down to half.' },
    // both cost time on every frame and both can go without losing anything the story needs
    { key: 'shafts', label: 'Light shafts', type: 'toggle' },
    { key: 'reflections', label: 'Mirror reflections', type: 'toggle', note: 'Off: the pools show a softer reflection photo.' },
    { key: 'aa', label: 'Smoothing', type: 'choice', options: [['auto', 'Auto'], ['taa', 'Temporal'], ['both', 'Both'], ['fxaa', 'FXAA'], ['off', 'Off']],
      notes: { auto: 'As the quality sets it: FXAA on Medium, Temporal from High up.', taa: 'Averages the last frames: smooth edges and steady thin lines; a little softer.',
        both: 'Temporal, then FXAA: the smoothest and steadiest, and the softest.',
        fxaa: 'Smooths jagged edges within each frame: fast, thin lines may still shimmer.', off: 'Raw pixels: sharpest, with jagged edges.' } },
    { key: 'sharp', label: 'Sharpness', type: 'range', min: 0, max: 1, step: 0.05, format: pct },
  ] },
  { title: 'Sound', column: 1, items: [
    { key: 'volume', label: 'Master volume', type: 'range', min: 0, max: 1, step: 0.05, format: pct },
    { key: 'music', label: 'Music', type: 'range', min: 0, max: 1, step: 0.05, format: pct },
  ] },
];
