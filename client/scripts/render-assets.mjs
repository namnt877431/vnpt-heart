#!/usr/bin/env node
/**
 * Render the SVG art to PNG so it can be looked at without running the game,
 * and build one review sheet that puts every asset side by side.
 *
 *   npm run render:assets                       # every SVG under public/assets/images
 *   npm run render:assets -- robot bld-         # only files whose name contains a filter
 *   npm run render:assets -- --scale 3 --out .asset-preview
 *
 * Output (git-ignored, default `.asset-preview/`):
 *   <group>/<name>.png   each asset at --scale × its viewBox (default 2, like the game)
 *   sheet.png            every asset on checker / light / dark backgrounds, plus a
 *                        small "game size" copy, so style drift (line weight, light
 *                        direction, palette) and weak silhouettes show at a glance
 *
 * Review checklist for each asset: one light direction (top-left), one outline colour
 * per asset, 4–6 shades per material, silhouette readable at game size on light and
 * dark, base of buildings/characters at the bottom centre, no text in the image.
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'public/assets/images');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const SCALE = Number(opt('scale', '2'));
const OUT = join(ROOT, opt('out', '.asset-preview'));
const filters = args.filter((a) => !a.startsWith('--'));

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.svg') ? [p] : [];
  });

const files = walk(SRC)
  .filter((p) => !basename(p).startsWith('_'))
  .filter((p) => !filters.length || filters.some((f) => basename(p).includes(f)))
  .sort();
if (!files.length) {
  console.error('No SVG matched.');
  process.exit(1);
}

const render = (svg, opts = {}) => new Resvg(svg, { font: { loadSystemFonts: true }, ...opts }).render();
const dataUri = (png) => `data:image/png;base64,${png.toString('base64')}`;

/** Size of the SVG as drawn (width/height attributes, else viewBox). */
const sizeOf = (svg) => {
  const vb = svg.match(/viewBox="([^"]+)"/)?.[1]?.split(/[\s,]+/).map(Number);
  const w = Number(svg.match(/<svg[^>]*\swidth="([\d.]+)"/)?.[1] ?? vb?.[2] ?? 100);
  const h = Number(svg.match(/<svg[^>]*\sheight="([\d.]+)"/)?.[1] ?? vb?.[3] ?? 100);
  return { w, h };
};

const items = [];
for (const file of files) {
  const svg = readFileSync(file, 'utf8');
  const { w, h } = sizeOf(svg);
  const img = render(svg, { fitTo: { mode: 'width', value: Math.round(w * SCALE) } });
  const png = img.asPng();
  const rel = relative(SRC, file).replace(/\\/g, '/').replace(/\.svg$/, '.png');
  mkdirSync(dirname(join(OUT, rel)), { recursive: true });
  writeFileSync(join(OUT, rel), png);
  items.push({ name: basename(file, '.svg'), w, h, png, pw: img.width, ph: img.height });
  console.log(`${rel}  ${img.width}×${img.height}`);
}

// Review sheet: one row per asset — checker, light, dark (each fitted in a CELL box)
// and a "game size" copy at 1/2 of the drawn size on the map's sky colour.
const CELL = 260;
const PAD = 16;
const LABEL = 28;
const BGS = [
  { id: 'checker', fill: 'url(#checker)', label: 'trong suốt' },
  { id: 'light', fill: '#f4f7fc', label: 'nền sáng' },
  { id: 'dark', fill: '#0a2266', label: 'nền tối' },
  { id: 'sky', fill: '#7cc4ff', label: 'cỡ trong game' },
];
const rowH = CELL + LABEL + PAD;
const sheetW = PAD + BGS.length * (CELL + PAD);
const sheetH = PAD + items.length * rowH;

const fit = (it, box) => {
  const k = Math.min(box / it.pw, box / it.ph);
  return { w: it.pw * k, h: it.ph * k };
};

const rows = items
  .map((it, r) => {
    const y = PAD + r * rowH;
    const cells = BGS.map((bg, c) => {
      const x = PAD + c * (CELL + PAD);
      // game-size cell: the map draws SVGs at about half their drawn size on phones
      const box = bg.id === 'sky' ? Math.min(CELL, Math.max(it.w, it.h) * 0.5) : CELL - 12;
      const { w, h } = fit(it, box);
      const ix = x + (CELL - w) / 2;
      const iy = y + LABEL + (CELL - h) / 2;
      const head = c === 0 ? `<text x="${x}" y="${y + 19}" class="t b">${it.name}  (${it.w}×${it.h})</text>` : '';
      return `${head}<text x="${x + CELL}" y="${y + 19}" class="t s" text-anchor="end">${bg.label}</text>
<rect x="${x}" y="${y + LABEL}" width="${CELL}" height="${CELL}" rx="10" fill="${bg.fill}" stroke="#c9d5ea"/>
<image x="${ix}" y="${iy}" width="${w}" height="${h}" href="${dataUri(it.png)}"/>`;
    });
    return cells.join('\n');
  })
  .join('\n');

const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}" viewBox="0 0 ${sheetW} ${sheetH}">
<defs>
  <pattern id="checker" width="16" height="16" patternUnits="userSpaceOnUse">
    <rect width="16" height="16" fill="#ffffff"/><rect width="8" height="8" fill="#dde3ee"/><rect x="8" y="8" width="8" height="8" fill="#dde3ee"/>
  </pattern>
  <style>.t{font-family:"Segoe UI",Arial,sans-serif;fill:#0a2266}.b{font-size:16px;font-weight:700}.s{font-size:12px;fill:#5b6b8c}</style>
</defs>
<rect width="100%" height="100%" fill="#ffffff"/>
${rows}
</svg>`;

writeFileSync(join(OUT, 'sheet.png'), render(sheet).asPng());
console.log(`\n${items.length} asset(s) -> ${relative(ROOT, OUT)}/  (review: ${relative(ROOT, join(OUT, 'sheet.png'))})`);
