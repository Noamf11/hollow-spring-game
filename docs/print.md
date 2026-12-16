# Printed matter: the sheets and how to place them

Everything printed in the Kursaal (posters, the programme of the last night, tickets, notices,
sheet music, the newspaper, signs, plates, labels, photographs, the letters of the "Ce soir"
board) is drawn and aged by code at build time and packed into four 2048 px atlas pages in
`assets/print/` (colour with torn-edge alpha, and a normal map with roughness). The game only
loads those pages and `assets/print/index.json`; the drawing code in `tools/print/` is never
published.

## Placing sheets in a zone

```js
import * as print from '../kit/print.js';

await print.load({ quality: Q });                 // once, before building the zone

// on a wall: pos is the centre of the sheet on the wall, normal the way the wall faces
print.poster(b, 'poster.printemps', { pos: [-3, 1.7, -2.99], normal: [0, 0, 1] });
print.poster(b, 'notice.fire', { pos, normal, rot: 0.03, peel: 0.5, corner: 1 });   // a corner peeling off
print.poster(b, 'score.spread', { pos, normal, up, bulge: 0.6 });                   // an open book on a stand
print.poster(b, 'sign.sortie', { pos, normal, size: 0.12 });                        // size = height; [w, h] = exact

// lying on a seat or the floor, bent
print.paper(b, 'programme.cover', { pos: [-1.24, 0.425, 1.2], yaw: 0.35, bend: 0.01, curl: 'roll' });
print.paper(b, 'news.front', { pos: [-0.3, 0, 1.9], yaw: -0.5, bend: 0.03, curl: 'tent' });

// drifting papers: area on a floor at height y, drifting towards -z, keeping out of boxes [x0, z0, x1, z1]
print.scatter(b, ['programme.inner', 'ticket.parterre', 'cloak.117'], { x0, z0, x1, z1, y: 0 }, 30,
  { drift: [0, -1], avoid: [[-1.7, 0.8, -0.8, 1.8]], seed: 11 });

// sheets soaked on water (the water area and level)
print.floating(b, ['music.violin1', 'programme.cover'], { x0, z0, x1, z1, level: -0.12 }, 14, { seed: 3 });

// the letter board: one sheet per letter; the board itself is the sheet 'board.ce-soir'
print.poster(b, 'board.ce-soir', { pos, normal, lift: 0.004 });
print.letters(b, 'CE SOIR 20 H 30\nCONCERT DE P INTEMPS', { pos, normal, height: 0.042, lead: 1.75 });
```

All paper on one atlas page becomes one mesh: four draw calls at most, however many sheets.
Sheets cast no shadows, are not solid and are not seen by the light probes. Every function
returns what it placed (`[{ name, page, corners }]`). `print.info(name)` gives a sheet's page,
rectangle and printed size in metres; `print.names()` lists them all. An unknown name throws.

A working example of every call is the test room `tools/print/scene.js`
(`node tests/e2e/print.js --port P` builds it and takes pictures into `shots/print/`).

## The sheets (146), printed sizes in metres

- Season posters 1978/79: `poster.printemps` (0.60 x 0.80, the concert of the last night),
  `poster.season`, `poster.jazz`, `poster.noel`, `poster.bal`, `poster.recital`, `poster.operette`,
  `poster.trio`, `poster.cine`, `poster.requiem`, `poster.cloture` (0.40 x 0.60), `poster.theDansant` (0.30 x 0.42)
- Older bills: `bill.1912`, `bill.1913` (0.50 x 0.75), `bill.1925`, `bill.1958` (0.40 x 0.60)
- Programme of the last night: `programme.cover`, `programme.back` (0.15 x 0.21), `programme.inner` (0.30 x 0.21, open)
- Tickets: `ticket.parterre`, `ticket.balcon`, `ticket.loge` (0.15 x 0.06);
  cloakroom tickets `cloak.12`, `cloak.47`, `cloak.103`, `cloak.117`, `cloak.208`, `cloak.233` (0.04 x 0.07)
- Bar: `menu.bar` (0.20 x 0.29)
- Call board: `notice.avis`, `notice.rehearsals`, `notice.fire`, `notice.coach` (0.21 x 0.30),
  `notice.rota` (0.30 x 0.21), `notice.sourdine` (0.10 x 0.15), `cuesheet` (0.30 x 0.21),
  `calendar.1979-03` (0.24 x 0.34)
- Music: `music.violin1`, `music.cello`, `music.oboe`, `music.page` (0.24 x 0.32), `music.folder` (0.25 x 0.33),
  the conductor's score open at bar 147 `score.spread` (0.56 x 0.38)
- Newspaper of the morning after: `news.front`, `news.back` (0.38 x 0.54)
- Signs: `sign.parterre`, `sign.balcon`, `sign.vestiaire`, `sign.loges` (0.50 x 0.13), `sign.sortie`,
  `sign.sortie-left` (0.42 x 0.15), `sign.toilettes`, `sign.bar`, `sign.fumer`, `sign.artistes`
- Plates: doors `door.1` to `door.6` (0.11 x 0.08), boxes `box.1` to `box.6` (0.15 x 0.06),
  seat-row letters `row.A` to `row.X` (0.04)
- Letter board: `board.ce-soir` (0.70 x 0.52) and its letters `letter.A` to `letter.Z`, `letter.0` to
  `letter.9`, `letter.E-acute`, `letter.dash`, `letter.dot`, `letter.colon`, `letter.slash`,
  `letter.amp`, `letter.apos`, `letter.comma` (0.05 high); `print.letterName(c)` maps a character
- Crates: `crate.fragile`, `crate.organ`, `crate.eaux`, `crate.rail` (labels), `crate.stencil` (black paint
  sprayed on the wood: put it on pale wood)
- Photographs (faded monochrome, for frames): `photo.facade1912`, `photo.founder`,
  `photo.orchestra1958`, `photo.snapshot1977`, `photo.postcard`

## Rebuilding the atlases

`node tools/print/build.js` (Playwright and Python with Pillow; it fetches the OFL fonts into
`.cache/fonts` the first time) draws every sheet of `tools/print/sheets/`, ages it
(`tools/print/lib/age.js`: paper colour and fibre, sun fading, foxing, water rings and tide
lines, folds and creases, torn edges), packs and encodes the pages, and writes the contact sheet
`shots/print/contact.png`. It fails over the 10 MB budget. `node tools/print/preview.js name`
draws single sheets for looking at while working on them. A new sheet is a function in
`tools/print/sheets/*.js` and a line in its list; the unit tests check that every sheet there is
in the index.
