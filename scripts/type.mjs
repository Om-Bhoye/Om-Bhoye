/* Sets the name in Archivo, the portfolio's display face, and saves the outlines to data/name.json.
   SVGs shown through <img> can't load web fonts, so the name ships as vector outlines instead.
   FONT must be a static TrueType instance (fontkit can't vary a WOFF2). Make one with fontTools:
     fonttools varLib.instancer archivo-latin-wdth-normal.woff2 wght=780 wdth=108 -o archivo.woff2
   then re-save it with flavor=None as .ttf. Run once, after changing the name or the instance. */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const FONT = process.env.FONT, TEXT = 'Om Bhoye';
if (!FONT) throw new Error('set FONT to a static Archivo .ttf');
const font = fontkit.openSync(FONT);
const run = font.layout(TEXT);
let x = 0;
const glyphs = run.glyphs.map((g, i) => {
  const p = run.positions[i], out = { d: g.path.toSVG(), x: x + p.xOffset };
  x += p.xAdvance;
  return out;
}).filter(g => g.d);
const data = { text: TEXT, font: 'Archivo 780, width 108', upm: font.unitsPerEm, cap: font.capHeight, desc: font.descent, width: x, glyphs };
await writeFile(fileURLToPath(new URL('../data/name.json', import.meta.url)), JSON.stringify(data) + '\n');
console.log(`name set: ${glyphs.length} glyphs, ${x} units wide (upm ${font.unitsPerEm}, cap ${font.capHeight})`);
