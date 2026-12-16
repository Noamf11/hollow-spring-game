// Fetches the typefaces the printed matter is drawn with, at build time only:
//   node tools/print/fonts.js
// They come from the Google Fonts repository on GitHub (github.com/google/fonts, folder ofl/),
// all under the SIL Open Font License. They are used only by tools/print/build.js to draw the
// texture sheets in a headless browser; no font file is ever shipped with the game (the pictures
// are). Every family is listed in assets/SOURCES.md.
//
// Downloads are untrusted data: each family goes into its own new folder under .cache/fonts, the
// folder is made fresh when it does not exist yet, and nothing here runs or parses the font files
// (only the browser's own font sanitiser reads them, when the drawing page loads them).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const FONT_DIR = path.join(root, '.cache/fonts');
const RAW = 'https://raw.githubusercontent.com/google/fonts/main/ofl/';

// family name as the drawing code uses it -> folder in google/fonts/ofl
// Chosen for the periods the Kursaal's paper comes from:
//   1912 bills: wood type and Didone faces (Abril Fatface, Alfa Slab One, Holtwood, Old Standard,
//   Bodoni Moda, Playfair), Roman capitals (Cinzel), art nouveau lettering (Federant, Macondo);
//   1958 signs: geometric sans and deco (Josefin Sans, Limelight, Poiret One, Marcellus);
//   1970s posters: soft serifs (Fraunces, Yeseva One), grotesques (Archivo, Libre Franklin),
//   condensed display (Oswald, Bebas Neue, Staatliches), op-art lines (Monoton), Righteous;
//   newspaper and programme text: PT Serif, Source Serif 4, EB Garamond, Cormorant Garamond;
//   a blackletter masthead (UnifrakturMaguntia); typewriters (Courier Prime, Cutive Mono);
//   handwriting in pencil and ink (Caveat, Reenie Beanie, Nothing You Could Do, Kalam);
//   stencils for crates (Stardos Stencil, Saira Stencil One); music symbols (Noto Music).
export const FONTS = {
  'Abril Fatface': 'abrilfatface', 'Alfa Slab One': 'alfaslabone', 'Holtwood One SC': 'holtwoodonesc',
  'Old Standard TT': 'oldstandardtt', 'Bodoni Moda': 'bodonimoda', 'Playfair Display': 'playfairdisplay',
  'Cinzel': 'cinzel', 'Federant': 'federant', 'Macondo': 'macondo',
  'Josefin Sans': 'josefinsans', 'Limelight': 'limelight', 'Poiret One': 'poiretone', 'Marcellus': 'marcellus',
  'Fraunces': 'fraunces', 'Yeseva One': 'yesevaone', 'Archivo': 'archivo', 'Libre Franklin': 'librefranklin',
  'Oswald': 'oswald', 'Bebas Neue': 'bebasneue', 'Staatliches': 'staatliches', 'Monoton': 'monoton', 'Righteous': 'righteous',
  'PT Serif': 'ptserif', 'Source Serif 4': 'sourceserif4', 'EB Garamond': 'ebgaramond', 'Cormorant Garamond': 'cormorantgaramond',
  'UnifrakturMaguntia': 'unifrakturmaguntia', 'Courier Prime': 'courierprime', 'Cutive Mono': 'cutivemono',
  'Caveat': 'caveat', 'Reenie Beanie': 'reeniebeanie', 'Nothing You Could Do': 'nothingyoucoulddo', 'Kalam': 'kalam',
  'Stardos Stencil': 'stardosstencil', 'Saira Stencil One': 'sairastencilone', 'Noto Music': 'notomusic',
};

// What METADATA.pb says about a family: its licence and its font files with style and weight.
function parseMeta(text) {
  const license = (text.match(/^license:\s*"([^"]+)"/m) || [])[1];
  const fonts = [];
  for (const block of text.split(/\nfonts \{/).slice(1)) {
    const g = (k) => (block.match(new RegExp(`\\b${k}:\\s*"?([^"\\n]+)"?`)) || [])[1];
    fonts.push({ file: g('filename'), style: g('style') || 'normal', weight: Number(g('weight') || 400) });
  }
  // variable fonts: the range of each axis (wght, wdth, ...), so the page can declare it
  const axes = {};
  for (const m of text.matchAll(/axes \{\s*tag:\s*"(\w+)"\s*min_value:\s*([\d.]+)\s*max_value:\s*([\d.]+)/g)) axes[m[1]] = [Number(m[2]), Number(m[3])];
  return { license, fonts, axes };
}

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// Downloads what is missing and writes .cache/fonts/fonts.json: family -> [{ file, style, weight }].
export async function fetchFonts({ log = console.log } = {}) {
  fs.mkdirSync(FONT_DIR, { recursive: true });
  const list = {};
  for (const [family, dir] of Object.entries(FONTS)) {
    const folder = path.join(FONT_DIR, dir);
    const metaFile = path.join(folder, 'METADATA.pb');
    if (!fs.existsSync(metaFile)) {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(metaFile, await get(RAW + dir + '/METADATA.pb'));
    }
    const meta = parseMeta(fs.readFileSync(metaFile, 'utf8'));
    if (meta.license !== 'OFL') throw new Error(`${family}: licence ${meta.license}, not OFL; not used`);
    // only the upright files and the italics we really draw with (keeps the download small)
    const want = meta.fonts.filter((f) => f.file && /\.(ttf|otf)$/.test(f.file) && !f.file.includes('/'));
    const seen = new Set();
    list[family] = [];
    for (const f of want) {
      if (seen.has(f.file)) continue; seen.add(f.file);
      const dest = path.join(folder, path.basename(f.file));
      if (!fs.existsSync(dest)) {
        log(`  ${family}: ${f.file}`);
        fs.writeFileSync(dest, await get(RAW + dir + '/' + encodeURIComponent(f.file)));
      }
      list[family].push({ file: `${dir}/${path.basename(f.file)}`, style: f.style, weight: f.weight, axes: f.file.includes('[') ? meta.axes : null });
    }
  }
  fs.writeFileSync(path.join(FONT_DIR, 'fonts.json'), JSON.stringify(list, null, 1));
  return list;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = await fetchFonts();
  console.log(`${Object.keys(list).length} families in ${path.relative(root, FONT_DIR)}`);
}
