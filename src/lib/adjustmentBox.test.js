// "Excess / Short & Adjustments" box: the 7 fields in one place, in one order, by collection CODE from the one config; the template's switches still hide or
// show each field; Advance / Advance Adjust / Credit Sale stay collection modes (collections[] and Total Collection); the old summary break-up is gone; and the
// read-only views (DSR List "View", checker review) show the same box with the saved values.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { visibleBoxFields, boxOfRecord, gridCollectionRows, boxCollectionCodes, boxHint } from './adjustmentBox.js';
import { ADJUSTMENT_BOX } from '../config/adjustmentBox.js';
import { collectionRows } from './dsrEntry.js';
import { bundle, fwd } from './appRender.testutil.js';

const ORDER = ['excessShortAmount', 'roundingOffAmount', 'tips', 'discountsComplimentary', 'advance', 'advanceAdjust', 'creditSale'];
const modes = (...keys) => keys.map((key) => ({ key, label: `label of ${key}` }));
const ALL_ON = { showTips: true, showDiscounts: true, showExcessShort: true, showRoundingOff: true };
// As seeded: Layout B offers Advance Adjust and Tips, Layout A neither.
const LAYOUT_B = { ...ALL_ON, collectionModes: modes('CASH', 'UPI', 'CREDIT_SALE', 'ADVANCE', 'ADVANCE_ADJUST') };
const LAYOUT_A = { showDiscounts: true, collectionModes: modes('CASH', 'UPI', 'CREDIT_SALE', 'ADVANCE') };
const ids = (fields) => fields.map((f) => f.id);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

const recordB = {
  _id: 'r1', status: 'SUBMITTED', businessDate: '2025-10-01', templateSnapshot: { templateCode: 'DSR_LAYOUT_B', version: 1, layout: LAYOUT_B },
  // Labels deliberately unlike the real ones: matching is by code only.
  collections: [
    { modeKey: 'CASH', modeLabel: 'Cash', amount: 1000 },
    { modeKey: 'ADVANCE', modeLabel: 'Renamed A', amount: 250.5 },
    { modeKey: 'CREDIT_SALE', modeLabel: 'Something else', amount: 1200 },
    { modeKey: 'ADVANCE_ADJUST', modeLabel: 'Adv adj', amount: 300 },
  ],
  tips: 75, discountsComplimentary: 20, excessShortAmount: -4.5, roundingOffAmount: 0.25,
  netRevenue: 2500, totalTax: 125, grossRevenue: 2625, totalCollection: 2750.5, excessShort: 125.5,
};

test('one config: the 7 fields in the agreed order, the collection modes by code', () => {
  assert.equal(ADJUSTMENT_BOX.title, 'Excess / Short & Adjustments');
  assert.deepEqual(ids(ADJUSTMENT_BOX.fields), ORDER);
  assert.deepEqual(ADJUSTMENT_BOX.fields.map((f) => f.label), ['Manual Excess / Short', 'Rounding Off', 'Tips', 'Discounts / Complimentary', 'Advance', 'Advance Adjust', 'Credit Sale']);
  assert.deepEqual(boxCollectionCodes(), ['ADVANCE', 'ADVANCE_ADJUST', 'CREDIT_SALE']);
  assert.deepEqual(ADJUSTMENT_BOX.fields.filter((f) => f.kind !== 'collection').map((f) => [f.id, f.flag]),
    [['excessShortAmount', 'showExcessShort'], ['roundingOffAmount', 'showRoundingOff'], ['tips', 'showTips'], ['discountsComplimentary', 'showDiscounts']]);
});

test('template rules hide / show each field; nothing shown hides the whole box', () => {
  const codesB = LAYOUT_B.collectionModes.map((m) => m.key);
  assert.deepEqual(ids(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: codesB })), ORDER);
  assert.deepEqual(ids(visibleBoxFields({ layout: LAYOUT_A, collectionCodes: LAYOUT_A.collectionModes.map((m) => m.key) })), ['discountsComplimentary', 'advance', 'creditSale']);
  for (const flag of ['showTips', 'showDiscounts', 'showExcessShort', 'showRoundingOff']) {
    const off = ids(visibleBoxFields({ layout: { ...ALL_ON, [flag]: false }, collectionCodes: codesB }));
    const field = ADJUSTMENT_BOX.fields.find((f) => f.flag === flag).id;
    assert.ok(!off.includes(field), `${flag} off hides ${field}`);
    assert.equal(off.length, 6);
  }
  for (const code of boxCollectionCodes()) {
    const field = ADJUSTMENT_BOX.fields.find((f) => f.code === code).id;
    assert.ok(!ids(visibleBoxFields({ layout: ALL_ON, collectionCodes: codesB.filter((c) => c !== code) })).includes(field), `${code} not offered hides ${field}`);
  }
  assert.deepEqual(visibleBoxFields({ layout: {}, collectionCodes: ['CASH', 'UPI'] }), [], 'nothing visible: the box is hidden');
  // The hint names only what is shown.
  assert.equal(boxHint(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: codesB })), 'Advance, Advance Adjust and Credit Sale count in Total Collection. The other amounts are recorded for reference and are not part of any total.');
  assert.equal(boxHint(visibleBoxFields({ layout: {}, collectionCodes: ['ADVANCE', 'CREDIT_SALE'] })), 'Advance and Credit Sale count in Total Collection.');
  assert.equal(boxHint(visibleBoxFields({ layout: { showTips: true }, collectionCodes: [] })), 'These amounts are recorded for reference and are not part of any total.');
});

test('a saved non-zero manual adjustment stays visible; Tips / Discounts follow the template on the form and also show a saved amount in views', () => {
  assert.deepEqual(ids(visibleBoxFields({ layout: {}, saved: { roundingOffAmount: 0.3 } })), ['roundingOffAmount']);
  assert.deepEqual(ids(visibleBoxFields({ layout: {}, saved: { tips: 5 } })), [], 'entry form: Tips only when the template shows it (as before)');
  assert.deepEqual(ids(visibleBoxFields({ layout: {}, saved: { tips: 5 }, keepSavedReference: true })), ['tips'], 'views: a saved Tips is never hidden (as before)');
  assert.deepEqual(ids(visibleBoxFields({ layout: {}, saved: { ADVANCE: 7 } })), ['advance'], 'a saved Advance is never hidden');
});

test('labels are never matched: a CASH mode named "Advance" stays in the grid and is not in the box', () => {
  const rows = collectionRows([{ key: 'CASH', label: 'Advance' }, { key: 'ADVANCE', label: 'Cash' }]);
  assert.deepEqual(gridCollectionRows(rows).map((r) => r.key), ['CASH']);
  assert.deepEqual(ids(visibleBoxFields({ layout: {}, collectionCodes: ['CASH'] })), []);
});

test('the 7 fields appear only in the box: the Collection grid leaves out Advance / Advance Adjust / Credit Sale, the form has no old sections', async () => {
  const rows = collectionRows(LAYOUT_B.collectionModes);
  assert.deepEqual(gridCollectionRows(rows).map((r) => r.key), ['CASH', 'UPI']);
  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CollectionEntry from ${fwd('components/CollectionEntry.jsx')};
import { AdjustmentBoxFields } from ${fwd('components/AdjustmentBox.jsx')};
export const grid = (rows) => renderToStaticMarkup(<CollectionEntry rows={rows} visibleRows={rows} enteredCount={0} collections={{}} onAmount={() => {}} totalCollection={0} excessShort={0} />);
export const box = (fields, values) => renderToStaticMarkup(<AdjustmentBoxFields fields={fields} valueOf={(f) => values[f.code || f.id]} onChange={() => {}} />);
`);
  const grid = mod.grid(gridCollectionRows(rows));
  assert.doesNotMatch(grid, /col-ADVANCE|col-CREDIT_SALE|col-ADVANCE_ADJUST/);
  assert.match(grid, /id="col-CASH"/);
  const html = mod.box(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: rows.map((r) => r.key) }), { ADVANCE: '12', tips: '3', excessShortAmount: '-1' });
  const order = ['id="esa"', 'id="roa"', 'id="tips"', 'id="disc"', 'id="col-ADVANCE"', 'id="col-ADVANCE_ADJUST"', 'id="col-CREDIT_SALE"'].map((x) => html.indexOf(x));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), `all 7 inputs, in order: ${order}`);
  assert.match(html, /id="esa" type="text"/, 'Manual Excess / Short stays signed (text input)');
  assert.match(html, /id="col-ADVANCE" type="number"[^>]*min="0"/, 'Advance stays a non-negative amount');
  assert.match(html, /id="tips" type="number"[^>]*value="3"/);

  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.doesNotMatch(entry, /sec-recon|Tips and discounts|shownAdjustments\.map\(\(a\) => \{|htmlFor="tips"|htmlFor="disc"/, 'old sections removed');
  assert.equal((entry.match(/<AdjustmentBoxFields/g) || []).length, 1);
  assert.match(entry, /\{boxFields\.length > 0 && \(\s*<Section step=\{next\(\)\} id="sec-adjustments" locked=\{readOnly\} title=\{ADJUSTMENT_BOX\.title\}/, 'hidden when nothing is shown; read-only in display mode');
  assert.match(entry, /<CollectionEntry\s+rows=\{gridLines\}\s+visibleRows=\{visibleCollectionRows\(gridLines, collectionView\)\}/);
});

test('calculation unchanged: the box modes are still typed into `collections`, sent in collections[] and counted in Total Collection', () => {
  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.match(entry, /if \(f\.kind === 'collection'\) setCollections\(\(c\) => \(\{ \.\.\.c, \[f\.code\]: v \}\)\);/);
  assert.match(entry, /const totalCollection = collectionLines\.reduce\(\(s, m\) => s \+ toNumber\(collections\[m\.key\]\), 0\);/, 'Total Collection still sums every line (grid + box)');
  assert.match(entry, /collections: collectionLines\s+\.filter\(\(m\) => collections\[m\.key\] !== undefined && collections\[m\.key\] !== ''\)\s+\.map\(\(m\) => \(\{ modeKey: m\.key, amount: toNumber\(collections\[m\.key\]\) \}\)\),/);
  assert.match(entry, /tips: toNumber\(tips\),\s+discountsComplimentary: toNumber\(discounts\),/);
  // collectionLines (what totals and the payload use) still holds the box codes.
  const lines = collectionRows(LAYOUT_B.collectionModes);
  const typed = { CASH: '100', ADVANCE: '50', ADVANCE_ADJUST: '25', CREDIT_SALE: '10' };
  assert.equal(lines.reduce((s, m) => s + Number(typed[m.key] || 0), 0), 185);
});

test('the summary break-up is gone everywhere', () => {
  for (const f of ['../components/ExcessShortBreakup.jsx', './excessShortBreakup.js', '../config/excessShortBreakup.js']) assert.equal(fs.existsSync(new URL(f, import.meta.url)), false, f);
  for (const f of ['../pages/outlet/DSREntry.jsx', '../components/DsrView.jsx']) assert.doesNotMatch(read(f), /ExcessShortBreakup|excess-short-breakup|Break-up|breakupOf|Unexplained/, f);
});

test('read-only views (DSR List "View", checker review) show the same box with the saved values, in the same order, and no break-up', async () => {
  assert.deepEqual(boxOfRecord(recordB).map((f) => [f.id, f.value]),
    [['excessShortAmount', -4.5], ['roundingOffAmount', 0.25], ['tips', 75], ['discountsComplimentary', 20], ['advance', 250.5], ['advanceAdjust', 300], ['creditSale', 1200]]);
  const a = boxOfRecord({ templateSnapshot: { layout: LAYOUT_A }, collections: [{ modeKey: 'CASH', amount: 5 }] });
  assert.deepEqual(a.map((f) => [f.id, f.value]), [['discountsComplimentary', 0], ['advance', 0], ['creditSale', 0]], 'Layout A: offered but empty shows 0');
  assert.deepEqual(boxOfRecord({ templateSnapshot: { layout: {} }, collections: [] }), [], 'old DSR: no box');

  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DsrView from ${fwd('components/DsrView.jsx')};
export const view = (record) => renderToStaticMarkup(<DsrView data={{ record, details: [], attachments: [], taxColumns: [] }} onDownload={() => {}} />);
`);
  const html = mod.view(recordB);
  assert.doesNotMatch(html, /Break-up|excess-short-breakup|Unexplained/);
  const box = html.slice(html.indexOf('data-testid="adjustment-box"'));
  assert.ok(html.includes('data-testid="adjustment-box"'));
  assert.match(html, /Excess \/ Short &amp; Adjustments/);
  let at = 0;
  for (const [id, shown] of [['excessShortAmount', '-4.50'], ['roundingOffAmount', '0.25'], ['tips', '75.00'], ['discountsComplimentary', '20.00'], ['advance', '250.50'], ['advanceAdjust', '300.00'], ['creditSale', '1,200.00']]) {
    const m = box.slice(at).match(new RegExp(`data-field="${id}"[\\s\\S]*?<dd[^>]*>([^<]*)</dd>`));
    assert.ok(m, `${id} in the box, in order`);
    assert.equal(m[1], shown, id);
    at += m.index + 1;
  }
  // Each field once: the Collection list no longer repeats the box modes, the old separate Tips / adjustment panels are gone; Total collection is the saved one.
  const collectionPart = html.slice(html.indexOf('>Collection</h4>'), html.indexOf('data-testid="adjustment-box"'));
  assert.match(collectionPart, />Cash</);
  assert.doesNotMatch(collectionPart, /Renamed A|Something else|Adv adj/);
  assert.match(collectionPart, /Total collection[\s\S]*?2,750\.50/);
  assert.doesNotMatch(html, /recorded separately, not in totals|manual, not in totals|aria-label="Manual adjustments"/);
  assert.equal((html.match(/>Tips</g) || []).length, 1);
});

test('summary boxes show totals only: Manual Excess / Short and Rounding Off appear only in the Excess / Short & Adjustments box', async () => {
  // Entry form summary (also the maker's display mode): no adjustment lines.
  const entry = read('../pages/outlet/DSREntry.jsx');
  const aside = entry.slice(entry.indexOf('aria-label="DSR summary"'), entry.indexOf('Before you {submitLabel'));
  assert.ok(aside.includes('Excess / short'), 'the summary keeps its totals');
  assert.doesNotMatch(aside, /shownAdjustments|adjustments\[|Manual adjustments|Rounding Off|Manual Excess/);
  // DSR List "View" / checker review: the figures strip above the box has no adjustment lines; the box has them once.
  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DsrView from ${fwd('components/DsrView.jsx')};
export const view = (record) => renderToStaticMarkup(<DsrView data={{ record, details: [], attachments: [], taxColumns: [] }} onDownload={() => {}} />);
`);
  const html = mod.view(recordB);
  const box = html.slice(html.indexOf('data-testid="adjustment-box"'));
  const outside = html.slice(0, html.indexOf('data-testid="adjustment-box"'));
  for (const label of ['Manual Excess / Short', 'Rounding Off']) {
    assert.doesNotMatch(outside, new RegExp(label), `${label} not in the summary or elsewhere`);
    assert.equal((box.match(new RegExp(`>${label}<`, 'g')) || []).length, 1, `${label} once, in the box`);
  }
});
