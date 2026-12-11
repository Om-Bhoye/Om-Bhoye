/* Turns src/photo.jpg into the hero portrait: the photo averaged down to a grid of cells, one flat colour per
   cell, saved as data/portrait.png (each cell CELL_PX square, so browsers never blur it) plus data/portrait.json
   with the grid size. build.mjs lays contribution-style cell gaps over it, so the photo reads as a graph.
   Run once after changing the photo:  npm run portrait   (needs the sharp dev dependency) */
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL('../' + p, import.meta.url));
const COLS = Number(process.env.COLS || 72);
const CROP = { left: 46, top: 10, width: 308, height: 376 };  // head and shoulders, crossed arms at the bottom edge
const ROWS = Math.round(COLS * CROP.height / CROP.width);
const CELL_PX = 12;                                              // pixels per cell in the PNG (2x the drawn size)

const cells = await sharp(at('src/photo.jpg'))
  .extract(CROP)
  .sharpen({ sigma: 0.8 })
  .modulate({ saturation: 1.06 })
  .resize(COLS, ROWS, { kernel: 'mitchell', fit: 'fill' })
  .removeAlpha()
  .raw()
  .toBuffer();

const png = await sharp(cells, { raw: { width: COLS, height: ROWS, channels: 3 } })
  .resize(COLS * CELL_PX, ROWS * CELL_PX, { kernel: 'nearest' })
  .png({ palette: true, colours: 128, dither: 0, compressionLevel: 9, effort: 10 })
  .toBuffer();

await writeFile(at('data/portrait.png'), png);
await writeFile(at('data/portrait.json'), JSON.stringify({ cols: COLS, rows: ROWS, cellPx: CELL_PX, note: 'cell colours of src/photo.jpg, see scripts/portrait.mjs' }) + '\n');
console.log(`portrait: ${COLS} x ${ROWS} cells, ${(png.length / 1024).toFixed(1)} KB`);
