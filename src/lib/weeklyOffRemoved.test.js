// Regression guard: the Weekly Off feature was removed. No screen, form, column, helper or message may bring it back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THIS_FILE = fileURLToPath(import.meta.url);
const sourceFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return sourceFiles(p);
  return /\.(jsx?|tsx?)$/.test(e.name) && p !== THIS_FILE ? [p] : [];
});

test('no source file mentions weekly offs, the weeklyOffDays field, the weekday picker or business-day aging', () => {
  // "expected business days" (Missing DSR Days counts business DATES) is unrelated; only the removed aging field / column header are banned.
  const patterns = [/weekly[\s_-]?offs?/i, /weeklyOffDays|type:\s*'weekdays'|toggleWeekday|weekdayNames|\bbusinessDays\b|'Business Days'/];
  const hits = sourceFiles(src).flatMap((file) => fs.readFileSync(file, 'utf8').split('\n')
    .map((line, i) => (patterns.some((p) => p.test(line)) ? `${path.relative(src, file)}:${i + 1}: ${line.trim()}` : null)).filter(Boolean));
  assert.deepEqual(hits, []);
});

test('the Location Master form only has its code and name; the Outlet Master keeps its opening date', () => {
  const page = fs.readFileSync(path.join(src, 'pages/admin/MasterPage.jsx'), 'utf8');
  const locations = page.slice(page.indexOf('locations: {'), page.indexOf('brands: {'));
  assert.deepEqual([...locations.matchAll(/name: '([a-zA-Z]+)'/g)].map((m) => m[1]), ['locationCode', 'locationName']);
  assert.doesNotMatch(locations, /Operating calendar/);
  assert.match(page, /name: 'openingDate', label: 'Opening date'/);
});
