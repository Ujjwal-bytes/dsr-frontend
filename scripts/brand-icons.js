// Regenerates every favicon and icon file from the master logo, public/brand/logo.svg.
// To rebrand the icons: replace public/brand/logo.svg (square artwork works best), then run `npm run brand:icons`.
// Output paths come from src/config/brand.js:
//   FAVICON_SVG       copy of logo.svg (modern browsers)
//   FAVICON_PNG_32    32x32 PNG
//   APPLE_TOUCH_ICON  180x180 PNG on an opaque THEME_COLOR background (iOS ignores transparency and rounds the corners itself)
//   FAVICON_ICO       16, 32 and 48 px PNG images packed in one .ico (older browsers, /favicon.ico requests)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { LOGO_SRC, FAVICON_SVG, FAVICON_PNG_32, FAVICON_ICO, APPLE_TOUCH_ICON, THEME_COLOR } from '../src/config/brand.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const out = (servedPath) => path.join(publicDir, servedPath);

// Renders the SVG to a square PNG `size` px wide. `background` fills transparent areas (omit to keep them transparent).
export const renderPng = (svg, size, background) => {
  const opts = { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } };
  if (background) opts.background = background;
  return Buffer.from(new Resvg(svg, opts).render().asPng());
};

// An .ico is a 6-byte header, one 16-byte directory entry per image, then the images; PNG images are allowed inside.
export const packIco = (images) => {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = icon
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 means 256)
    e.writeUInt8(size >= 256 ? 0 : size, 1); // height
    e.writeUInt8(0, 2); // palette colours
    e.writeUInt8(0, 3); // reserved
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
};

const main = () => {
  const logoPath = out(LOGO_SRC);
  if (!fs.existsSync(logoPath)) throw new Error(`Master logo not found: ${logoPath}`);
  const svg = fs.readFileSync(logoPath);

  const write = (servedPath, data) => {
    fs.mkdirSync(path.dirname(out(servedPath)), { recursive: true });
    fs.writeFileSync(out(servedPath), data);
    console.log(`  wrote public${servedPath} (${data.length} bytes)`);
  };

  console.log(`Generating icons from public${LOGO_SRC}`);
  if (path.resolve(out(FAVICON_SVG)) !== path.resolve(logoPath)) write(FAVICON_SVG, svg);
  write(FAVICON_PNG_32, renderPng(svg, 32));
  write(APPLE_TOUCH_ICON, renderPng(svg, 180, THEME_COLOR));
  write(FAVICON_ICO, packIco([16, 32, 48].map((size) => ({ size, png: renderPng(svg, size) }))));
  console.log('Done.');
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
