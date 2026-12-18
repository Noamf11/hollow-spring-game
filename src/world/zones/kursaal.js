// The Kursaal: the flooded 1912 concert hall (docs/kursaal.md). Two halves are built into one
// zone: the front of house (kursaal.front.js: portico, vestibule, foyer, stairs, galleries) and
// the hall (kursaal.hall.js: the auditorium wall, auditorium, stage, fly tower). Where they meet
// is written down in kursaal.layout.js.
import { ZoneBuilder } from '../kit/builder.js';
import { buildFront } from './kursaal.front.js';
import { buildHall } from './kursaal.hall.js';
import { K } from './kursaal.layout.js';
import { H } from './kursaal.hall.plan.js';
import { dressKursaal, attachDressing } from './kursaal.dress.js';

// dress: false builds the architecture alone (tests compare the two). detail: 0 for plainer
// repeated pieces (seats, balusters, garlands) at low and medium quality.
export function buildKursaal(mats, { dress = true, detail = 1 } = {}) {
  const b = new ZoneBuilder('kursaal', mats);
  b.detail = detail;
  buildFront(b);
  buildHall(b);
  // where the air comes in (docs/motion.md): the front door that stands ajar, the doors from the
  // foyer into the stalls and the circles. (The fly tower's smoke vents: kursaal.hall.fly.js.)
  const V = K.vestibule, front = V.doors.find((d) => d.ajar);
  b.draft({ id: 'frontDoor', at: [front.x, 1.6, V.z1], dir: [0, 0, -1], strength: 1.0, radius: front.w / 2, reach: 16 });
  for (const d of K.WALL.stallsDoors) b.draft({ id: `stallsDoor${d.x < 0 ? 'W' : 'E'}`, at: [d.x, d.sill + d.h / 2, K.WALL.z0], dir: [0, 0, -1], strength: 0.45, radius: d.w / 2, reach: 12 });
  for (const d of K.WALL.circleDoors) b.draft({ id: `circleDoor${d.x < 0 ? 'W' : 'E'}`, at: [d.x, d.sill + d.h / 2, K.WALL.z0], dir: [0, 0, -1], strength: 0.35, radius: d.w / 2, reach: 10 });
  // what the last evening left behind (kursaal.dress.js): after the architecture, whose floors
  // and counters it rests on
  const dressing = dress ? dressKursaal(b) : null;
  rooms(b);
  const zone = b.build();
  zone.title = 'the Kursaal';
  // The air in the hall is still and clean (no steam, as in the baths): the sun's shafts through
  // the boards and the broken laylight are a faint haze, not smoke (world.js sets it per zone).
  zone.haze = 0.007;
  // parts that move by themselves or on cue (the fire curtain, the chandelier), by id. (Not
  // zone.movers: that is the physics' list of loose things you can stand on.)
  zone.parts = b.parts || {};
  if (dressing) attachDressing(zone, dressing);
  return zone;
}

// ---------------------------------------------------------------- rooms and doorways
// The Kursaal is too big to draw whole every frame: from the portico you cannot see the stage,
// and from the stage you cannot see the street. So the zone names its rooms, the regions each
// room shows, and the openings between them (see src/engine/cells.js); what no opening on screen
// leads to is not drawn. The sun comes from the south-west and its light travels north-east, so
// the hall cannot throw a shadow into the front of house, nor the front into the hall: each half
// only needs its own shadows.
// The dressing's areas (kursaal.dress.js) are parts too: the front's things are seen from all of
// the front, the hall's from the auditorium and the stage, and from anywhere else only through
// an opening.
const FRONT = ['street', 'vestibule', 'foyerShell', 'foyer', 'wall', 'dress:foyer'];
const HALL = ['wall', 'house', 'seats', 'stage', 'fly', 'corridors', 'backOuter', 'booth', 'dress:hall', 'dress:backstage', 'dress:booth'];

function rooms(b) {
  const VE = K.vestibule, FY = K.foyer, W = K.WALL, P = H.prosc;
  // first match wins: the rooms, then the street round them
  b.cell('stage', [-15, -5, -128.5, 15, 25, P.z], ['stage', 'fly', 'dress:hall', 'dress:backstage'], { shadows: HALL });
  b.cell('hall', [-12.5, -5, P.z, 12.5, 21, -86.5], ['house', 'seats', 'wall', 'booth', 'dress:hall', 'dress:booth'], { shadows: HALL });
  // the corridors behind the auditorium's side walls (kursaal.hall.back.js), seen from the hall
  // only through the box doors
  for (const [id, x0, x1] of [['corridorW', -15.5, -12.5], ['corridorE', 12.5, 15.5]]) b.cell(id, [x0, -3, P.z, x1, 13.5, H.back], ['corridors', 'backOuter'], { shadows: HALL });
  b.cell('foyer', [FY.x0, -1, -86.5, FY.x1, FY.h + 0.6, FY.z1], ['foyerShell', 'foyer', 'wall', 'dress:foyer'], { shadows: FRONT });
  b.cell('vestibule', [VE.x0, -1, VE.z0, VE.x1, VE.h + 1, VE.z1], ['vestibule', 'dress:foyer'], { shadows: FRONT });
  // outside: the steps, the portico and the strips of street beside the foyer (whose walls and
  // the hall's end wall show from there)
  b.cell('street', [-17, -2, -86.5, 17, 40, -45], ['street', 'vestibule', 'foyerShell', 'wall', 'backOuter', 'dress:foyer'], { shadows: FRONT });
  // From the square (or anywhere else outside the cells): the outer skin, and the doors and
  // windows open only from the forecourt's edge (see engine/cells.js reach)
  b.outside = { cell: 'street', regions: ['street', 'foyerShell', 'wall', 'backOuter'], far: 28 };
  // The seats are 106 000 triangles (1300 of them, instanced). Seen from the vestibule through
  // an arch and then a stalls door, they are a few dark pixels at the end of a dark room: only
  // drawn through an opening that covers at least 1 % of the screen.
  b.minRect = { seats: 0.01, 'dress:hall': 0.01,
    // the same for the foyer seen from the square: through the far front door and an arch, or a
    // window, it is a dark patch of a few dozen pixels, and it was 100 000 triangles of the
    // bandstand's view (over the budget). From the steps and the forecourt the door is big enough.
    foyer: 0.005, 'dress:foyer': 0.005 };

  const xq = (z, x0, x1, y0, y1) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  const zq = (x, z0, z1, y0, y1) => [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]];
  // the front doors: the middle pair stands ajar; the shut pairs only show through their fanlights
  for (const d of VE.doors) b.portal('street', 'vestibule', xq(VE.z1, d.x - d.w / 2, d.x + d.w / 2, d.ajar ? 0 : d.h, d.h + 0.6));
  // the three arches from the vestibule into the foyer (kursaal.front.js ARCHES)
  for (const [x, w, top] of [[-4.2, 2.2, 4.0], [0, 2.6, 4.3], [4.2, 2.2, 4.0]]) b.portal('vestibule', 'foyer', xq(VE.z0, x - w / 2, x + w / 2, 0, top));
  // the foyer's windows: four in the south wall over the vestibule's roof, four in the west wall
  for (const [x, w, y0, y1] of [[-10.35, 1.5, 6.5, 9.05], [-4.6, 1.8, 6.6, 9.1], [4.6, 1.8, 6.6, 9.1], [10.35, 1.5, 6.5, 9.05]]) b.portal('street', 'foyer', xq(VE.z0, x - w / 2, x + w / 2, y0, y1));
  const bay = (FY.z1 - K.wall / 2 - FY.z0) / 4;
  for (let i = 0; i < 4; i++) { const zc = FY.z0 + bay * (i + 0.5); b.portal('street', 'foyer', zq(FY.x0, zc - 1.0, zc + 1.0, 6.3, 9.7)); }
  // from the foyer into the stalls and onto the dress circle
  for (const d of [...W.stallsDoors, ...W.circleDoors]) b.portal('foyer', 'hall', xq(-86.5, d.x - d.w / 2, d.x + d.w / 2, d.sill || 0, (d.sill || 0) + d.h));
  // the box doors and the circle doors in the auditorium's side walls, on both levels (the frames
  // in kursaal.hall.back.js corridor())
  for (const [id, sx] of [['corridorW', -1], ['corridorE', 1]]) for (const lv of [H.dress.top, H.upper.top]) {
    for (const zc of [-88.3, ...[0, 1, 2].map((i) => (H.boxes.z[i] + H.boxes.z[i + 1]) / 2)]) {
      const w = zc === -88.3 ? 1.1 : 0.9, h = zc === -88.3 ? 2.3 : 2.2;
      b.portal('hall', id, zq(sx * 12.5, zc - w / 2, zc + w / 2, lv, lv + h));
    }
  }
  // the proscenium arch, from the stage's level to its crown
  b.portal('hall', 'stage', xq(P.z, -P.w / 2, P.w / 2, H.stage.y - 0.12, P.h + H.stage.y));
}
