// The product is branded SalesTrack from one config file (src/config/brand.js). "DSR" stays the business term for the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as brand from '../config/brand.js';
import { brandHtml } from '../../vite.config.js';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(src, '..');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const sourceFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return sourceFiles(p);
  return /\.jsx?$/.test(e.name) && !/\.test\.js$/.test(e.name) ? [p] : [];
});

test('the brand config names the product and its logo files, which exist in public/', () => {
  assert.equal(brand.APP_NAME, 'SalesTrack');
  for (const key of ['LOGO_SRC', 'FAVICON_SVG', 'FAVICON_PNG_32', 'FAVICON_ICO', 'APPLE_TOUCH_ICON']) {
    assert.match(brand[key], /^\//, key);
    assert.ok(fs.existsSync(path.join(root, 'public', brand[key])), `${key}: public${brand[key]} is missing`);
  }
});

test('no source file or index.html still shows the old product name', () => {
  const files = [...sourceFiles(src), path.join(root, 'index.html')];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!/DSR Portal|DSR Management System|DSR Management API/i.test(text), `${path.relative(root, file)} still names the old product`);
  }
});

test('the product name is written only in config/brand.js; the sidebar and login page read it from there', () => {
  const others = sourceFiles(src).filter((f) => !f.endsWith(path.join('config', 'brand.js')));
  for (const file of others) assert.ok(!fs.readFileSync(file, 'utf8').includes('SalesTrack'), `${path.relative(src, file)} hard-codes the name`);
  const sidebar = read('components/Sidebar.jsx');
  assert.match(sidebar, /import \{ APP_NAME, LOGO_SRC \} from '\.\.\/config\/brand'/);
  // Beside the visible name the logo is decorative (alt=""); shown alone it carries the name.
  assert.match(sidebar, /src=\{LOGO_SRC\}\s+alt=\{showName \? '' : APP_NAME\}/, 'logo alt text');
  assert.match(sidebar, /showName = true/, 'the name is shown by default');
  const login = read('pages/Login.jsx');
  assert.match(login, /<Logo onDark \/>/, 'brand panel');
  assert.match(login, /<Logo className="lg:hidden" \/>/, 'small screens');
  assert.match(login, /Sign in to continue to \{APP_NAME\}/);
});

test('index.html takes its title, meta tags and icons from the brand config', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const out = brandHtml().transformIndexHtml.handler(html);
  assert.ok(!/%BRAND_/.test(out), 'every placeholder is filled');
  assert.match(out, /<title>SalesTrack — Daily sales reporting<\/title>/);
  assert.match(out, /<meta name="application-name" content="SalesTrack" \/>/);
  assert.match(out, /<link rel="icon" href="\/favicon\.ico" sizes="48x48" \/>/);
  assert.match(out, /<link rel="icon" type="image\/svg\+xml" href="\/brand\/favicon\.svg" \/>/);
  assert.match(out, /<link rel="icon" type="image\/png" sizes="32x32" href="\/brand\/favicon-32x32\.png" \/>/);
  assert.match(out, /<link rel="apple-touch-icon" sizes="180x180" href="\/brand\/apple-touch-icon\.png" \/>/);
  assert.throws(() => brandHtml().transformIndexHtml.handler('<title>%BRAND_NOPE%</title>'), /BRAND_NOPE/);
});

test('"DSR" stays the name of the report itself in the navigation', () => {
  const sidebar = read('components/Sidebar.jsx');
  for (const label of ['>New DSR<', '>DSR List<', '>Verification Queue<']) assert.ok(sidebar.includes(label), label);
});

test('users never see database or host information in the sidebar or on the login page', () => {
  for (const file of ['components/Sidebar.jsx', 'pages/Login.jsx']) {
    const text = read(file);
    assert.ok(!/mongo/i.test(text), `${file} mentions MongoDB`);
    assert.ok(!/health/i.test(text), `${file} calls a health endpoint`);
    assert.ok(!/\.host\b|>LOCAL</.test(text), `${file} shows a database host or environment badge`);
  }
});

test('npm run brand:icons regenerates every icon from public/brand/logo.svg', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['brand:icons'], 'node scripts/brand-icons.js');
  const script = fs.readFileSync(path.join(root, 'scripts', 'brand-icons.js'), 'utf8');
  for (const key of ['LOGO_SRC', 'FAVICON_SVG', 'FAVICON_PNG_32', 'FAVICON_ICO', 'APPLE_TOUCH_ICON']) assert.ok(script.includes(key), key);
  const { renderPng, packIco } = await import('../../scripts/brand-icons.js');
  const svg = fs.readFileSync(path.join(root, 'public', brand.LOGO_SRC));
  const png = renderPng(svg, 32);
  assert.equal(png.readUInt32BE(16), 32, 'PNG width');
  assert.equal(png.readUInt32BE(20), 32, 'PNG height');
  const ico = packIco([16, 48].map((size) => ({ size, png: renderPng(svg, size) })));
  assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4), ico[6], ico[22]], [1, 2, 16, 48], 'icon type, count and sizes');
  // The served favicon.ico holds 16, 32 and 48 px images.
  const served = fs.readFileSync(path.join(root, 'public', brand.FAVICON_ICO));
  assert.deepEqual([served.readUInt16LE(4), served[6], served[22], served[38]], [3, 16, 32, 48]);
});
