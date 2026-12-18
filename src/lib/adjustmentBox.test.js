// "Excess / Short & Adjustments" box: the 9 fields in one place, in one order, by collection CODE from the one config; the template's switches still hide or
// show each field; Advance / Advance Adjust / Credit Sale stay collection modes (collections[] and Total Collection); the old summary break-up is gone; and the
// read-only views (DSR List "View", checker review) show the same box with the saved values.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { visibleBoxFields, boxOfRecord, shownBoxFields, gridCollectionRows, boxCollectionCodes, boxHint, boxTotal, countedCollectionTotal, boxFieldIssues, signedCollectionProblem, remarkProblem } from './adjustmentBox.js';
import { entryIssues } from './dsrEntry.js';
import { ADJUSTMENT_BOX } from '../config/adjustmentBox.js';
import { collectionRows } from './dsrEntry.js';
import { bundle, fwd } from './appRender.testutil.js';

const MANUAL = ['manualExcessAmount', 'manualShortAmount', 'roundingOffPlusAmount', 'roundingOffMinusAmount'];
const ORDER = [...MANUAL, 'tips', 'discountsComplimentary', 'advance', 'advanceAdjust', 'creditSale', 'creditSaleAdjust', 'otherAdjustment'];
const ORDER_B = ORDER.filter((id) => id !== 'creditSaleAdjust' && id !== 'otherAdjustment'); // the test's Layout B offers neither
const modes = (...keys) => keys.map((key) => ({ key, label: `label of ${key}` }));
const ALL_ON = { showTips: true, showDiscounts: true, showManualExcess: true, showManualShort: true, showRoundingOffPlus: true, showRoundingOffMinus: true };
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

test('one config: the 11 fields in the agreed order, the collection modes by code', () => {
  assert.equal(ADJUSTMENT_BOX.title, 'Excess / Short & Adjustments');
  assert.deepEqual(ids(ADJUSTMENT_BOX.fields), ORDER);
  assert.deepEqual(ADJUSTMENT_BOX.fields.map((f) => f.label), ['Manual Excess', 'Manual Short', 'Rounding Off (+)', 'Rounding Off (−)', 'Tips', 'Discounts / Complimentary', 'Advance', 'Advance Adjust', 'Credit Sale', 'Credit Sale Adjustment', 'Other Adjustment']);
  assert.deepEqual(boxCollectionCodes(), ['ADVANCE', 'ADVANCE_ADJUST', 'CREDIT_SALE', 'CREDIT_SALE_ADJUST', 'OTHER_ADJUSTMENT']);
  assert.deepEqual(ADJUSTMENT_BOX.fields.filter((f) => f.kind !== 'collection').map((f) => [f.id, f.flag]),
    [['manualExcessAmount', 'showManualExcess'], ['manualShortAmount', 'showManualShort'], ['roundingOffPlusAmount', 'showRoundingOffPlus'], ['roundingOffMinusAmount', 'showRoundingOffMinus'], ['tips', 'showTips'], ['discountsComplimentary', 'showDiscounts']]);
  // fixed signs (rule 2026-12-18); Tips counts + in the Excess / Short check
  assert.deepEqual(ADJUSTMENT_BOX.fields.filter((f) => f.kind === 'manual').map((f) => [f.id, f.sign, f.net, f.legacyFlag]), [
    ['manualExcessAmount', 1, 'excessShortAmount', 'showExcessShort'], ['manualShortAmount', -1, 'excessShortAmount', 'showExcessShort'],
    ['roundingOffPlusAmount', 1, 'roundingOffAmount', 'showRoundingOff'], ['roundingOffMinusAmount', -1, 'roundingOffAmount', 'showRoundingOff'],
  ]);
  assert.equal(ADJUSTMENT_BOX.fields.find((f) => f.id === 'tips').explainSign, 1);
  assert.doesNotMatch(ADJUSTMENT_BOX.fields.find((f) => f.id === 'tips').hint, /reference only/);
});

test('template rules hide / show each field; nothing shown hides the whole box', () => {
  const codesB = LAYOUT_B.collectionModes.map((m) => m.key);
  assert.deepEqual(ids(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: codesB })), ORDER_B);
  assert.deepEqual(ids(visibleBoxFields({ layout: LAYOUT_A, collectionCodes: LAYOUT_A.collectionModes.map((m) => m.key) })), ['discountsComplimentary', 'advance', 'creditSale']);
  for (const flag of ['showTips', 'showDiscounts', 'showManualExcess', 'showManualShort', 'showRoundingOffPlus', 'showRoundingOffMinus']) {
    const off = ids(visibleBoxFields({ layout: { ...ALL_ON, [flag]: false }, collectionCodes: codesB }));
    const field = ADJUSTMENT_BOX.fields.find((f) => f.flag === flag).id;
    assert.ok(!off.includes(field), `${flag} off hides ${field}`);
    assert.equal(off.length, ORDER_B.length - 1);
  }
  for (const code of boxCollectionCodes()) {
    const field = ADJUSTMENT_BOX.fields.find((f) => f.code === code).id;
    assert.ok(!ids(visibleBoxFields({ layout: ALL_ON, collectionCodes: codesB.filter((c) => c !== code) })).includes(field), `${code} not offered hides ${field}`);
  }
  assert.deepEqual(visibleBoxFields({ layout: {}, collectionCodes: ['CASH', 'UPI'] }), [], 'nothing visible: the box is hidden');
  // a template saved before the four fields: its old switch shows both fields of the pair; a new switch wins over it
  assert.deepEqual(ids(visibleBoxFields({ layout: { showExcessShort: true } })), ['manualExcessAmount', 'manualShortAmount']);
  assert.deepEqual(ids(visibleBoxFields({ layout: { showRoundingOff: true } })), ['roundingOffPlusAmount', 'roundingOffMinusAmount']);
  assert.deepEqual(ids(visibleBoxFields({ layout: { showRoundingOff: true, showRoundingOffPlus: false, showRoundingOffMinus: true } })), ['roundingOffMinusAmount']);
  // The hint names only what is shown.
  assert.equal(boxHint(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: codesB })), 'Advance, Advance Adjust and Credit Sale are not added to Total Collection. The other amounts are recorded for reference and are not part of any total.');
  assert.equal(boxHint(visibleBoxFields({ layout: {}, collectionCodes: ['ADVANCE', 'CREDIT_SALE'] })), 'Advance and Credit Sale are not added to Total Collection.');
  assert.equal(boxHint(visibleBoxFields({ layout: { showTips: true }, collectionCodes: [] })), 'These amounts are recorded for reference and are not part of any total.');
});

test('a saved non-zero manual adjustment stays visible; Tips / Discounts follow the template on the form and also show a saved amount in views', () => {
  assert.deepEqual(ids(visibleBoxFields({ layout: {}, saved: { roundingOffPlusAmount: 0.3 } })), ['roundingOffPlusAmount']);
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
export const box = (fields, values, totalValueOf) => renderToStaticMarkup(<AdjustmentBoxFields fields={fields} valueOf={(f) => values[f.code || f.id]} onChange={() => {}} totalValueOf={totalValueOf} />);
`);
  const grid = mod.grid(gridCollectionRows(rows));
  assert.doesNotMatch(grid, /col-ADVANCE|col-CREDIT_SALE|col-ADVANCE_ADJUST/);
  assert.match(grid, /id="col-CASH"/);
  const html = mod.box(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: rows.map((r) => r.key) }), { ADVANCE: '12', tips: '3', manualShortAmount: '-1' });
  const order = ['id="mea"', 'id="msa"', 'id="rop"', 'id="rom"', 'id="tips"', 'id="disc"', 'id="col-ADVANCE"', 'id="col-ADVANCE_ADJUST"', 'id="col-CREDIT_SALE"'].map((x) => html.indexOf(x));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), `all 9 inputs, in order: ${order}`);
  for (const id of ['mea', 'msa', 'rop', 'rom']) assert.match(html, new RegExp(`id="${id}" type="text"`), 'a manual field stays a text input, so a typed minus sign gets its message');
  assert.match(html, /id="col-ADVANCE" type="number"[^>]*min="0"/, 'Advance stays a non-negative amount');
  assert.match(html, /id="tips" type="number"[^>]*value="3"/);

  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.doesNotMatch(entry, /sec-recon|Tips and discounts|shownAdjustments\.map\(\(a\) => \{|htmlFor="tips"|htmlFor="disc"/, 'old sections removed');
  assert.equal((entry.match(/<AdjustmentBoxFields/g) || []).length, 1);
  assert.match(entry, /\{boxShown\.length > 0 && \(\s*<Section step=\{next\(\)\} id="sec-adjustments" locked=\{readOnly\} title=\{ADJUSTMENT_BOX\.title\}/, 'hidden when nothing is shown; read-only in display mode');
  assert.match(entry, /<CollectionEntry\s+rows=\{gridLines\}\s+visibleRows=\{visibleCollectionRows\(gridLines, collectionView\)\}/);
});

test('the box modes are still typed into `collections` and saved in collections[], but are NOT counted in Total Collection', () => {
  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.match(entry, /if \(f\.kind === 'collection'\) setCollections\(\(c\) => \(\{ \.\.\.c, \[f\.code\]: v \}\)\);/);
  assert.match(entry, /const totalCollection = countedCollectionTotal\(collectionLines\.map\(\(m\) => m\.key\), \(k\) => toNumber\(collections\[k\]\)\);/, 'Total Collection sums the grid modes only');
  assert.doesNotMatch(entry, /collectionLines\.reduce\(/, 'no other sum of every line (grid + box)');
  assert.match(entry, /collections: collectionLines\s+\.filter\(\(m\) => collections\[m\.key\] !== undefined && collections\[m\.key\] !== ''\)\s+\.map\(\(m\) => \{/);
  assert.match(entry, /return \{ modeKey: m\.key, amount: toNumber\(collections\[m\.key\]\) \};/, 'every mode but a signed one (Other Adjustment) as before');
  assert.match(entry, /tips: toNumber\(tips\),\s+discountsComplimentary: toNumber\(discounts\),/);
  // collectionLines (what the payload uses) still holds the box codes; Total Collection counts only the grid modes.
  const lines = collectionRows(LAYOUT_B.collectionModes);
  const typed = { CASH: '100', ADVANCE: '50', ADVANCE_ADJUST: '25', CREDIT_SALE: '10' };
  assert.ok(['ADVANCE', 'ADVANCE_ADJUST', 'CREDIT_SALE'].every((k) => lines.some((m) => m.key === k)));
  assert.equal(countedCollectionTotal(lines.map((m) => m.key), (k) => Number(typed[k] || 0)), 100);
  assert.equal(countedCollectionTotal(['cash', 'advance', 'Credit_Sale'], (k) => ({ cash: 7, advance: 5, Credit_Sale: 3 })[k]), 7, 'matched by code, any case');
  assert.equal(countedCollectionTotal([], () => 1), 0);
  // every hint of the box says it is outside Total Collection
  for (const f of ADJUSTMENT_BOX.fields) assert.doesNotMatch(f.hint, /Counted in Total Collection/, f.id);
});

test('the summary break-up is gone everywhere', () => {
  for (const f of ['../components/ExcessShortBreakup.jsx', './excessShortBreakup.js', '../config/excessShortBreakup.js']) assert.equal(fs.existsSync(new URL(f, import.meta.url)), false, f);
  for (const f of ['../pages/outlet/DSREntry.jsx', '../components/DsrView.jsx']) assert.doesNotMatch(read(f), /ExcessShortBreakup|excess-short-breakup|Break-up|breakupOf|Unexplained/, f);
});

test('read-only views (DSR List "View", checker review) show the same box with the saved values, in the same order, and no break-up', async () => {
  assert.deepEqual(boxOfRecord(recordB).map((f) => [f.id, f.value]),
    [['manualExcessAmount', 0], ['manualShortAmount', 4.5], ['roundingOffPlusAmount', 0.25], ['roundingOffMinusAmount', 0], ['tips', 75], ['discountsComplimentary', 20], ['advance', 250.5], ['advanceAdjust', 300], ['creditSale', 1200]]);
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
  // recordB was saved before the four fields (signed -4.50 / 0.25): read as Manual Short 4.50 and Rounding Off (+) 0.25
  for (const [id, shown] of [['manualShortAmount', '4.50'], ['roundingOffPlusAmount', '0.25'], ['tips', '75.00'], ['discountsComplimentary', '20.00'], ['advance', '250.50'], ['advanceAdjust', '300.00'], ['creditSale', '1,200.00']]) {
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

test('summary boxes show totals only: the manual fields appear only in the Excess / Short & Adjustments box', async () => {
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
  for (const label of ['Manual Short', 'Rounding Off']) assert.doesNotMatch(outside, new RegExp(label), `${label} not in the summary or elsewhere`);
  for (const label of ['>Manual Short<', '>Rounding Off (+)<']) assert.equal(box.split(label).length - 1, 1, `${label} once, in the box`);
});

// ---- One "Total" row at the bottom of the box (display only) -----------------------------------------------------------------------------------------------------
const codesOf = (layout) => layout.collectionModes.map((m) => m.key);
const totalOf = (layout, typed) => boxTotal(visibleBoxFields({ layout, collectionCodes: codesOf(layout) }), (f) => typed[f.code || f.id]);
const totalCell = (html) => (html.match(/data-testid="adjustment-box-total"[\s\S]*?<dd[^>]*>([^<]*)<\/dd>/) || [])[1];
// The old subtotal rows' labels and helper texts as whole elements (no field hint says it counts in Total Collection any more).
const OLD_ROWS = />Counted in Total Collection<|>Recorded for reference only<|>Included in Total Collection<|>Not part of any total<|data-subtotal|adjustment-box-subtotals|aria-label="Subtotals"/;
const BOX_RENDER = `import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdjustmentBoxFields } from ${fwd('components/AdjustmentBox.jsx')};
import DsrView from ${fwd('components/DsrView.jsx')};
export const box = (fields, values, totalValueOf) => renderToStaticMarkup(<AdjustmentBoxFields fields={fields} valueOf={(f) => values[f.code || f.id]} onChange={() => {}} totalValueOf={totalValueOf} />);
export const view = (record) => renderToStaticMarkup(<DsrView data={{ record, details: [], attachments: [], taxColumns: [] }} onDownload={() => {}} />);
`;

test('the Total row comes from the one config; the old subtotal groups are gone', () => {
  assert.deepEqual(ADJUSTMENT_BOX.total, { label: 'Total', hint: 'Sum of the amounts in this box. Display only; not added to Total Collection.' });
  assert.equal(ADJUSTMENT_BOX.groups, undefined);
  for (const f of ADJUSTMENT_BOX.fields) assert.equal(f.group, undefined, f.id);
});

test('one total of ALL visible fields, signed: Layout B (all 7) vs Layout A (Discounts, Advance, Credit Sale)', () => {
  // The manual fields are typed as amounts; the Total counts each with its fixed sign (rule 2026-12-18).
  const typed = { ADVANCE: '100', ADVANCE_ADJUST: '25.5', CREDIT_SALE: '1000', manualExcessAmount: '4.5', roundingOffPlusAmount: '0.25', tips: '75', discountsComplimentary: '20' };
  // 4.5 + 0.25 + 75 + 20 + 100 + 25.5 + 1000
  assert.equal(totalOf(LAYOUT_B, typed), 1225.25);
  // Layout A: hidden fields are not counted even though typed values exist: 20 + 100 + 1000.
  assert.equal(totalOf(LAYOUT_A, typed), 1120);
  // A typed minus sign is invalid there now; never -0; blank means 0; summed in paise.
  assert.equal(totalOf(LAYOUT_B, { manualExcessAmount: '500', roundingOffPlusAmount: '0.5', ADVANCE: '100' }), 600.5);
  assert.equal(totalOf(LAYOUT_B, { manualShortAmount: '500', roundingOffMinusAmount: '0.5', ADVANCE: '100' }), -400.5, 'the minus fields reduce it');
  assert.equal(totalOf(LAYOUT_B, { manualShortAmount: '-500', ADVANCE: '100' }), null);
  assert.ok(Object.is(totalOf(LAYOUT_B, { manualExcessAmount: '0', roundingOffMinusAmount: '' }), 0));
  assert.equal(totalOf(LAYOUT_B, {}), 0);
  assert.equal(totalOf(LAYOUT_B, { ADVANCE: '0.1', CREDIT_SALE: '0.2' }), 0.3);
});

test('no visible field: no Total row', () => {
  assert.equal(boxTotal([], () => '1'), undefined);
  assert.equal(boxTotal(visibleBoxFields({ layout: {}, collectionCodes: ['CASH', 'UPI'] }), () => '1'), undefined);
});

test('an invalid value in ANY field shows the Total as "—" (null) until fixed', () => {
  const base = { ADVANCE: '100', CREDIT_SALE: '50', manualExcessAmount: '2', tips: '5' };
  for (const [key, bad] of [
    ['manualExcessAmount', 'abc'], ['manualExcessAmount', '-'], ['manualShortAmount', '-2'], ['roundingOffPlusAmount', '-0.4'], ['roundingOffMinusAmount', '1.234'], ['tips', '-5'], ['discountsComplimentary', '1e3'],
    ['ADVANCE', '-1'], ['ADVANCE_ADJUST', 'x'], ['CREDIT_SALE', '10.001'],
  ]) assert.equal(totalOf(LAYOUT_B, { ...base, [key]: bad }), null, `${key}=${bad}`);
  assert.equal(totalOf(LAYOUT_B, { ...base, manualExcessAmount: '2.50' }), 157.5, 'fixed: the total is back');
  // An invalid value in a field the template hides does not matter (it is not in the box).
  assert.equal(totalOf(LAYOUT_A, { ...base, tips: 'abc' }), 150);
});

test('entry form box: the Total row under the inputs follows the typed values on every render (live), "—" for an invalid value, minus sign and Indian grouping', async () => {
  const mod = await bundle(BOX_RENDER);
  const fieldsB = visibleBoxFields({ layout: LAYOUT_B, collectionCodes: codesOf(LAYOUT_B) });
  const first = mod.box(fieldsB, { ADVANCE: '100000', CREDIT_SALE: '23456.7', manualExcessAmount: '10.5', roundingOffPlusAmount: '0.25' });
  assert.ok(first.indexOf('data-testid="adjustment-box-total"') > first.indexOf('id="col-CREDIT_SALE"'), 'under the inputs');
  assert.match(first, /<dl class="[^"]*border-t[^"]*"[^>]*data-testid="adjustment-box-total"/, 'under a thin divider');
  assert.equal(totalCell(first), '1,23,467.45');
  assert.match(first, />Total<\/span>[\s\S]*?Sum of the amounts in this box\. Display only; not added to Total Collection\./);
  assert.equal((first.match(/data-testid="adjustment-box-total"/g) || []).length, 1, 'exactly one total row');
  assert.doesNotMatch(first, OLD_ROWS, 'old subtotal rows are gone');
  // The user types: Advance changes, Tips gets a value -> the total changes.
  assert.equal(totalCell(mod.box(fieldsB, { ADVANCE: '100', CREDIT_SALE: '23456.7', manualExcessAmount: '10.5', roundingOffPlusAmount: '0.25', tips: '10' })), '23,577.45');
  // Negative total: minus sign. Manual Short counts with its fixed − sign.
  assert.equal(totalCell(mod.box(fieldsB, { manualShortAmount: '1234567.5', ADVANCE: '7' })), '-12,34,560.50');
  // Mid-typing an invalid amount: "—".
  assert.equal(totalCell(mod.box(fieldsB, { ADVANCE: '100', manualExcessAmount: '-' })), '—');
  // Layout A: Discounts + Advance + Credit Sale only (Advance Adjust and Tips are not shown, so not counted).
  const fieldsA = visibleBoxFields({ layout: LAYOUT_A, collectionCodes: codesOf(LAYOUT_A) });
  assert.equal(totalCell(mod.box(fieldsA, { ADVANCE: '1', ADVANCE_ADJUST: '99', CREDIT_SALE: '2', tips: '50', discountsComplimentary: '3' })), '6.00');
  // No visible field: no row.
  assert.doesNotMatch(mod.box([], {}), /adjustment-box-total/);
  // The entry form passes the live form state (the same valueOf the inputs use) to the box: no separate copy that could lag behind.
  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.match(entry, /const boxValueOf = \(f\) => \(f\.kind === 'collection' \? collections\[f\.code\] : f\.kind === 'manual' \? adjustments\[f\.id\] : f\.id === 'tips' \? tips : discounts\);/);
  assert.match(entry, /valueOf=\{boxValueOf\}/);
  // Display mode lists only the fields with an amount; editing shows them all.
  assert.match(entry, /const boxShown = readOnly \? boxFields\.filter\(/);
  assert.match(entry, /fields=\{boxShown\}/);
});

test('read-only views (DSR List "View", checker review; same component) show the Total from the saved values', async () => {
  const mod = await bundle(BOX_RENDER);
  const html = mod.view(recordB);
  const box = html.slice(html.indexOf('data-testid="adjustment-box"'));
  // Saved: -4.50 + 0.25 + 75 + 20 + 250.50 + 300 + 1,200 = 1,841.25.
  assert.equal(totalCell(box), '1,841.25');
  assert.ok(box.indexOf('data-testid="adjustment-box-total"') > box.indexOf('data-field="creditSale"'), 'at the bottom of the box');
  assert.doesNotMatch(html, OLD_ROWS, 'old subtotal rows are gone');
  // Negative total from saved values.
  const neg = mod.view({ ...recordB, tips: 0, discountsComplimentary: 0, excessShortAmount: -1234567.5, roundingOffAmount: -0.5 });
  assert.equal(totalCell(neg), '-12,32,817.50');
  // Layout A record: Discounts 20 + Advance 10 (+ Credit Sale 0); saved Tips / manual amounts of 0 are not shown.
  const a = mod.view({ ...recordB, templateSnapshot: { layout: LAYOUT_A }, collections: [{ modeKey: 'CASH', amount: 5 }, { modeKey: 'ADVANCE', amount: 10 }], tips: 0, excessShortAmount: 0, roundingOffAmount: 0 });
  assert.equal(totalCell(a), '30.00');
  // Nothing else changed: the saved Total collection is shown as before, and the box total appears nowhere outside the box.
  assert.match(html, /Total collection[\s\S]*?2,750\.50/);
  assert.doesNotMatch(html.slice(0, html.indexOf('data-testid="adjustment-box"')), /adjustment-box-total|Sum of the amounts in this box/);
});

test('the box total is not in the entry form summary and changes no calculation', () => {
  const entry = read('../pages/outlet/DSREntry.jsx');
  const aside = entry.slice(entry.indexOf('aria-label="DSR summary"'), entry.indexOf('Before you {submitLabel'));
  assert.doesNotMatch(aside, /boxTotal|AdjustmentBoxTotal|Sum of the amounts in this box/);
  assert.doesNotMatch(entry, /boxTotal|boxSubtotals/, 'the form computes nothing new; the box renders the row from the same valueOf');
  assert.doesNotMatch(read('./dsrEntry.js'), /boxTotal|boxSubtotals/);
});

// ---- Read-only views list only the adjustment fields with an amount (2026-12-13) --------------------------------------------------------------------------------
test('shownBoxFields keeps only non-zero amounts, in order; blank and 0 (and -0) are left out', () => {
  const f = (id, value) => ({ id, value });
  assert.deepEqual(shownBoxFields([f('a', 0), f('b', -4.5), f('c', -0), f('d', 0.01), f('e', 0)]).map((x) => x.id), ['b', 'd']);
  assert.deepEqual(shownBoxFields([]), []);
  assert.deepEqual(boxOfRecord(recordB).length, 9, 'boxOfRecord itself is unchanged (still every visible field, 0 when empty)');
});

test('DSR view: only the adjustments with a value, with label, amount and "Posts to"; Total only then; no section when none; entry form unchanged', async () => {
  const mod = await bundle(BOX_RENDER);
  const fieldsOf = (html) => [...html.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]);
  // One or two adjustments: Rounding Off (with its account) and Credit Sale; every other field is 0 or blank.
  const two = mod.view({
    ...recordB, collections: [{ modeKey: 'CASH', amount: 1000 }, { modeKey: 'CREDIT_SALE', amount: 1200 }, { modeKey: 'ADVANCE', amount: 0 }],
    tips: 0, discountsComplimentary: null, manualExcessAmount: 0, manualShortAmount: 0, roundingOffPlusAmount: 0.25, roundingOffMinusAmount: 0, roundingOffGlCode: 'GL4001',
  });
  const box = two.slice(two.indexOf('data-testid="adjustment-box"'));
  assert.deepEqual(fieldsOf(box), ['roundingOffPlusAmount', 'creditSale']);
  assert.match(box, />Rounding Off \(\+\)<[\s\S]*?Posts to: GL4001[\s\S]*?<dd[^>]*>0\.25<\/dd>/);
  assert.match(box, />Credit Sale<[\s\S]*?<dd[^>]*>1,200\.00<\/dd>/);
  assert.doesNotMatch(box, />Tips<|>Advance<|>Manual Excess<|>Manual Short<|>Rounding Off \(−\)</);
  assert.equal(totalCell(box), '1,200.25');
  // Collection is unchanged: the saved Total collection, and Cash only.
  assert.match(two, /Total collection[\s\S]*?2,750\.50/);
  // None: no section, no Total row, no heading.
  const none = mod.view({ ...recordB, collections: [{ modeKey: 'CASH', amount: 1000 }], tips: 0, discountsComplimentary: 0, excessShortAmount: 0, roundingOffAmount: null });
  assert.doesNotMatch(none, /data-testid="adjustment-box"|adjustment-box-total|Excess \/ Short &amp; Adjustments/);
  // Entry form: every visible field, zeros and blanks included.
  const form = mod.box(visibleBoxFields({ layout: LAYOUT_B, collectionCodes: codesOf(LAYOUT_B) }), {});
  assert.equal(fieldsOf(form).length, 9);
});

// 2026-12-13: no box field is in Total Collection (rule of 2026-12-11), so no Collection note may say otherwise, in the view or on the entry form.
test('no "Includes … from Excess / Short & Adjustments" / "Total collection also counts" note under Collection', async () => {
  const mod = await bundle(BOX_RENDER);
  const html = mod.view(recordB); // Advance, Advance Adjust and Credit Sale all have amounts
  const collectionPart = html.slice(html.indexOf('>Collection</h4>'), html.indexOf('data-testid="adjustment-box"'));
  assert.doesNotMatch(collectionPart, /Includes|from Excess/);
  assert.match(collectionPart, /Total collection[\s\S]*?2,750\.50/, 'the saved Total collection is shown as before');
  for (const file of ['../pages/outlet/DSREntry.jsx', '../components/DsrView.jsx']) assert.doesNotMatch(read(file), /also counts|>Includes \{|boxCollectionLabels/, file);
});

test('Credit Sale Adjustment: a box field after Credit Sale, never in Total Collection or the grid, 0 or positive only, shown in the view only when filled', async () => {
  const layout = { ...LAYOUT_B, collectionModes: [...LAYOUT_B.collectionModes, { key: 'CREDIT_SALE_ADJUST', label: 'Credit Sale Adjustment' }] };
  const codes = layout.collectionModes.map((m) => m.key);
  assert.deepEqual(ids(visibleBoxFields({ layout, collectionCodes: codes })), ORDER.filter((id) => id !== 'otherAdjustment'));
  assert.deepEqual(gridCollectionRows(layout.collectionModes).map((m) => m.key), ['CASH', 'UPI'], 'not in the Collection grid');
  assert.equal(countedCollectionTotal(codes, (k) => ({ CASH: 100, CREDIT_SALE: 50, CREDIT_SALE_ADJUST: 30 })[k] || 0), 100, 'not in Total Collection');
  assert.equal(totalOf(layout, { CREDIT_SALE: '50', CREDIT_SALE_ADJUST: '30.5' }), 80.5, 'in the box Total');
  for (const bad of ['-1', '10.001', 'x']) assert.equal(totalOf(layout, { CREDIT_SALE_ADJUST: bad }), null, bad);
  // the read-only view (DSR List "View" and the checker's review use the same box): only when it holds an amount
  const mod = await bundle(BOX_RENDER);
  const fieldsOf = (html) => [...html.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]);
  const plain = { ...recordB, tips: 0, discountsComplimentary: null, excessShortAmount: 0, roundingOffAmount: 0 };
  const boxOf = (html) => html.slice(html.indexOf('data-testid="adjustment-box"'));
  const filled = boxOf(mod.view({ ...plain, collections: [{ modeKey: 'CASH', amount: 1000 }, { modeKey: 'CREDIT_SALE', amount: 1200 }, { modeKey: 'CREDIT_SALE_ADJUST', amount: 300 }] }));
  assert.deepEqual(fieldsOf(filled), ['creditSale', 'creditSaleAdjust']);
  assert.match(filled, />Credit Sale Adjustment<[\s\S]*?<dd[^>]*>300\.00<\/dd>/);
  const empty = boxOf(mod.view({ ...plain, collections: [{ modeKey: 'CASH', amount: 1000 }, { modeKey: 'CREDIT_SALE', amount: 1200 }, { modeKey: 'CREDIT_SALE_ADJUST', amount: 0 }] }));
  assert.ok(!fieldsOf(empty).includes('creditSaleAdjust'), 'not filled: not shown');
});

test('Other Adjustment: signed (+ or -), never 0, never in Total Collection; a remark (max 50) is required with an amount and blocks Save and Submit; the view shows the remark', async () => {
  const f = ADJUSTMENT_BOX.fields.find((x) => x.code === 'OTHER_ADJUSTMENT');
  assert.deepEqual([f.id, f.kind, f.signed, f.remark.max], ['otherAdjustment', 'collection', true, 50]);
  const layout = { ...LAYOUT_B, collectionModes: [...LAYOUT_B.collectionModes, { key: 'OTHER_ADJUSTMENT', label: 'Other Adjustment' }] };
  const codes = layout.collectionModes.map((m) => m.key);
  assert.ok(ids(visibleBoxFields({ layout, collectionCodes: codes })).includes('otherAdjustment'));
  assert.ok(!gridCollectionRows(layout.collectionModes).some((m) => m.key === 'OTHER_ADJUSTMENT'), 'not in the Collection grid');
  assert.equal(countedCollectionTotal(codes, (k) => ({ CASH: 100, OTHER_ADJUSTMENT: -40 })[k] || 0), 100, 'not in Total Collection');
  // the amount: + or -, 2 decimals, not 0; blank = not entered
  assert.deepEqual(['', '25', '-25.5', '+3'].map((v) => signedCollectionProblem(f, v)), ['', '', '', '']);
  assert.match(signedCollectionProblem(f, '0'), /Other Adjustment cannot be 0/);
  assert.match(signedCollectionProblem(f, '1.234'), /2 decimal/);
  assert.equal(totalOf(layout, { OTHER_ADJUSTMENT: '-40' }), -40, 'a negative is valid in the box Total');
  assert.equal(totalOf(layout, { CREDIT_SALE: '-40' }), null, 'Credit Sale still refuses a negative');
  // the remark: required with an amount, at most 50 characters
  assert.equal(remarkProblem(f, '', ''), '', 'no amount: no remark needed');
  assert.match(remarkProblem(f, '-10', '  '), /a remark is required/);
  assert.match(remarkProblem(f, '10', 'r'.repeat(51)), /at most 50 characters/);
  assert.equal(remarkProblem(f, '10', 'r'.repeat(50)), '');
  // entryIssues blocks Save and Submit alike
  const boxIssues = boxFieldIssues([f], () => '-10', () => '');
  assert.deepEqual(boxIssues, [{ key: 'col-OTHER_ADJUSTMENT-remark', message: 'Other Adjustment: a remark is required with the amount (at most 50 characters).' }]);
  for (const forSubmit of [false, true]) {
    assert.ok(entryIssues({ forSubmit, businessDate: '2026-12-01', outletId: 'o', boxIssues, revenueDocuments: 1 }).some((i) => i.key === 'col-OTHER_ADJUSTMENT-remark'), `forSubmit=${forSubmit}`);
  }
  assert.deepEqual(boxFieldIssues([f], () => '0', () => 'x').map((i) => i.key), ['col-OTHER_ADJUSTMENT']);
  // the read-only view (DSR List "View", checker review): amount and remark, only when filled
  const mod = await bundle(BOX_RENDER);
  const fieldsOf = (html) => [...html.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]);
  const plain = { ...recordB, tips: 0, discountsComplimentary: null, excessShortAmount: 0, roundingOffAmount: 0 };
  const boxOf = (html) => html.slice(html.indexOf('data-testid="adjustment-box"'));
  const filled = boxOf(mod.view({ ...plain, collections: [{ modeKey: 'CASH', amount: 1000 }, { modeKey: 'OTHER_ADJUSTMENT', amount: -75.5, remark: 'Staff meal recovery' }] }));
  assert.deepEqual(fieldsOf(filled), ['otherAdjustment']);
  assert.match(filled, />Other Adjustment<[\s\S]*?Remark: Staff meal recovery[\s\S]*?<dd[^>]*>-75\.50<\/dd>/);
  const none = boxOf(mod.view({ ...plain, collections: [{ modeKey: 'CASH', amount: 1000 }] }));
  assert.ok(!fieldsOf(none).includes('otherAdjustment'), 'not filled: not shown');
  // the entry form box: a signed amount input and the remark input under it
  const form = mod.box(visibleBoxFields({ layout, collectionCodes: codes }), { OTHER_ADJUSTMENT: '-10' });
  assert.match(form, /id="col-OTHER_ADJUSTMENT-remark"[^>]*maxLength="50"|maxLength="50"[^>]*id="col-OTHER_ADJUSTMENT-remark"/);
});
