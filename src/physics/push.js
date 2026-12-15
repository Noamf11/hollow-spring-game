// push.js: what happens when the player's body meets a loose thing, as plain numbers (no engine,
// no three.js), so the Node tests can check the rule itself. dynamics.js applies it.
//
// The idea is a real collision between a 70 kg person and the thing:
//   - a light thing (a chair, a bottle, a sheet of paper) takes the speed you bring, shared by
//     mass: a 0.5 kg bottle leaves at about your speed, a 4 kg chair nearly so; hit high up, the
//     chair tips over. A thing can ask for a gentler share (paper slides off a shoe, it is not
//     kicked like a ball);
//   - a heavy thing (a crate, a table) stops you like a wall. Walking into it barely moves it:
//     you have to lean in, and the longer you lean, the harder you push, up to what legs and
//     arms can do. So a crate gives way after a moment of shoving, and slower the heavier it is.

// The impulse (N·s, along the push) a light thing gets.
//   vn: how fast you close on it (m/s; nothing when you move away from it)
//   m, mp: its mass and yours (kg)
//   bounce: how springy the meeting is (0.2: it leaves a little faster than you walk)
//   pressing: you touched it the frame before too, so this is a push, not a knock...
//   maxJ: ...and a push is only as hard as legs can push in one frame (force x frame time)
//   share: the thing's own gentleness (1 = all of it; paper about 0.5)
export function shove(vn, m, mp, bounce, pressing, maxJ, share = 1) {
  if (!(vn > 0) || !(m > 0)) return 0;
  const meff = (m * mp) / (m + mp);              // the mass of the pair as the collision feels it
  const J = vn * meff * (1 + bounce) * share;
  return pressing ? Math.min(J, maxJ) : J;
}

// The impulse (N·s) a heavy thing gets from you leaning into it this frame.
//   wn: how fast you want to go into it (the keys you hold, m/s)
//   now: how fast it already moves that way
//   lean: seconds you have been pressing against it without a break
//   P: { pushSpeed, pushForce, leanTime } (TUNING.physics)
// It is pushed toward the speed a 70 kg person can shove that mass at (slower the heavier), but
// only as hard as the lean allows: the force grows with the square of the time leaned, so a
// bump hardly moves it, and after `leanTime` you push with all you have.
export function lean(wn, now, m, mp, leanT, P, dt) {
  if (!(wn > 0.05) || !(m > 0)) return 0;
  const target = (Math.min(wn, P.pushSpeed) * mp) / (mp + m);
  if (now >= target) return 0;
  const k = Math.min(1, Math.max(0, leanT) / P.leanTime);
  return Math.min((target - now) * m, P.pushForce * dt * k * k);
}
