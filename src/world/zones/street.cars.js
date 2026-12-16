// The cars left on Rue Tiède when the town emptied. They are real cars: each model was made from
// one photograph of a real car, the photo wrapped round its shape (assets/SOURCES.md says which
// photo), or is a photo scan (the car under the tarpaulin, Poly Haven).
//   - a white panel van with pipes on its roof rack, at the north curb west of the bridge
//   - a small dark hatchback at the south curb, and a second one that rolled down into the flood
//   - a saloon under a tarpaulin at the curb in front of the pharmacy
// The models are loaded before the street is built (src/main.js). Where they are not (the Node
// tests), the street stands without them and street.js builds its own sheeted car.
import * as THREE from 'three';
import { ModelSet, isLoaded } from '../kit/models.js';

export const CAR_MODELS = ['car_van_t4', 'car_205', 'covered_car'];
// the sheeted car's place: street.js builds its own stand-in there when the model is missing
export const COVERED = { x: 12.5, z: 44.5 };

// What a player bumps into: the body without its mirrors [length, width, height] in metres.
const BODY = { car_van_t4: [4.71, 1.9, 1.95], car_205: [3.71, 1.6, 1.36], covered_car: [4.38, 1.76, 1.4] };

// A car standing on the roadway at (x, z), its nose toward `heading` (0: south, PI/2: east), its
// wheels flat on the road even where the road falls toward the flood. Every model's nose is its +z.
function onRoad(roadY, x, z, heading) {
  const fall = roadY(x + 0.5) - roadY(x - 0.5);                       // per metre along x
  const up = new THREE.Vector3(-fall, 1, 0).normalize();
  const nose = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  nose.addScaledVector(up, -nose.dot(up)).normalize();
  const side = new THREE.Vector3().crossVectors(up, nose);
  return new THREE.Matrix4().makeBasis(side, up, nose).setPosition(x, roadY(x), z);
}

export function buildStreetCars(b, { roadY }) {
  const s = new ModelSet({ name: 'cars' });
  // parked along the street (nose east or west): a plain box stops the player
  const parked = (name, x, z, heading) => {
    if (!isLoaded(name)) return;
    s.addMatrix(name, onRoad(roadY, x, z, heading));
    const [l, w, h] = BODY[name], y = Math.min(roadY(x - l / 2), roadY(x + l / 2));
    b.solid(x - l / 2, y, z - w / 2, x + l / 2, roadY(x) + h, z + w / 2);
  };
  parked('car_van_t4', -27.0, 36.85, -Math.PI / 2 + 0.02);            // the plumber's van, nose west
  parked('car_205', -9.0, 44.6, Math.PI / 2 - 0.03);                   // nose east, a little out from the curb
  parked('covered_car', COVERED.x, COVERED.z, Math.PI / 2 + 0.04);
  // the one whose handbrake gave: it rolled down the hill and stopped askew, nose under the water
  if (isLoaded('car_205')) s.addMatrix('car_205', onRoad(roadY, 30.5, 42.4, Math.PI / 2 + 0.38), { solid: true });
  if (s.items.length) s.addTo(b);
  return s;
}
