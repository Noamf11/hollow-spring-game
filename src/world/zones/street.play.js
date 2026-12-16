// Rue Tiède: what you can DO here (the architecture is in street.js and street.hotel.js).
//
// The street's part of P2's loop (docs/town.md, "P2's own loop: the bolted hotel"):
//   The hotel's revolving door is bolted from inside. Trying it sets `hotel.triedDoor`, which
//   starts the side quest `town.hotel`, and the refusal points up at the laundry bridge. Once
//   the door has been opened from inside (`hotel.frontDoorOpen`, hotel.play.js) there is nothing
//   left to try here: you walk through.
//   Two of the town's brass tokens lie in the street: t6 on the bridge's west girder (the
//   balance over the collapsed bay), t8 in the flooded souvenir shop's doorway, a metre down.
//   A packing crate lies on the bridge's planks under the roof hatch: a step back up.
//   The street's lamps (brackets, the marquee's globes, the pharmacy's cross) come on when
//   `street.lampsOn` is set (town.play.js sets it at dusk, docs/town.md "When the clock moves").
//
// Ids (for prompts and tests): things 'street.hotelDoor'; carryables 'street.bridgeCrate';
// tokens 'town.t6', 'town.t8' (set "town"); flags read 'street.lampsOn', 'hotel.frontDoorOpen';
// flag set 'hotel.triedDoor'.
import * as THREE from 'three';
import { T } from './town.layout.js';
import { materials } from './greatHall.play.js';

const Z = 'street';

export function playStreet(play, zone, game) {
  const M = materials(game);
  const add = (o, layer = 0) => { if (layer) o.traverse((c) => c.layers.set(layer)); zone.group.add(o); return o; };
  const st = play.state;
  // [coop] a world flag changed here is saved and told to the others when playing together
  const share = (id, v = true) => (game.net ? game.net.share(id, v) : st.setFlag(id, v));
  zone.title ??= 'Rue Tiède';

  // ------------------------------------------------------------------ the hotel's front door
  const D = T.doors.hotelFront;
  play.thing({
    id: 'street.hotelDoor', zone: Z, pos: [D.x, D.floor + 1.1, D.z - 1.0], radius: 0.9,
    // (once it is open it says nothing: the way in is the gap of the folded wings)
    prompt: () => (st.flag(D.flag) ? null : { key: 'E', text: 'Push the revolving door' }),
    use: () => {
      if (st.flag(D.flag)) return;
      if (!st.flag('hotel.triedDoor')) share('hotel.triedDoor', true);
      if (game.audio) game.audio.play('clank', { pos: [D.x, D.floor + 1.1, D.z - 1.0], volume: 0.7 });
      if (game.ui) game.ui.toast('Bolted from inside. The baths’ laundry bridge leads into the first floor.', 4);
    },
  });

  // ------------------------------------------------------------------ brass tokens t6 and t8
  for (const n of ['t6', 't8']) {
    const p = T.tokens[n].pos;
    const coin = new THREE.Mesh(M.coinGeo, M.coin);
    const glint = new THREE.Sprite(M.glint.clone()); glint.scale.setScalar(0.2);
    add(coin, 3); add(glint, 2);
    play.token({ id: `town.${n}`, zone: Z, set: 'town', pos: p, mesh: coin, glint });
  }

  // ------------------------------------------------------------------ the crate on the bridge
  // 15 kg of laundry soap, 0.7 x 0.6 x 0.5 m: under the hatch it is a step up from the planks
  // (y 4.4) towards the roof (6.8); light enough to carry and push.
  const BR = T.roofs.bridge;
  const crateMat = game.mats._streetCrate || (game.mats._streetCrate = M.wood);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), crateMat);
  crate.castShadow = true; crate.receiveShadow = true;
  add(crate);
  play.carryable({
    id: 'street.bridgeCrate', zone: Z, name: 'the soap crate', mesh: crate, upright: true,
    pos: [(BR.x0 + BR.x1) / 2 + 0.3, BR.floor + 0.3, BR.hatch.z + 0.6],
    rigid: { parts: [{ box: [0.35, 0.3, 0.25] }], mass: 15, friction: 0.8, restitution: 0.02 },
    sound: 'crateThud',
  });

  // ------------------------------------------------------------------ the street's lamps
  // street.js registers them (groups `brackets`, `marquee`, `cross`); they follow the flag,
  // nearest the square first, as the current comes down the street.
  let lit = null;
  const follow = (instant) => {
    const on = !!st.flag('street.lampsOn');
    if (on === lit) return;
    lit = on;
    if (game.lamps) game.lamps.set(Z, null, on, { from: [-36, 4, 40], stagger: 0.2, instant });
  };
  follow(true);
  zone.updaters.push(() => follow(false));
}
