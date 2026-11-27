// Collection GL mapping section of the Revenue Head form: which rows it lists, what each picker offers, and what is saved.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  mappingRows, mappingSummary, filterRows, glChoices, withMapping, mappingsEqual, mappingProblems, rowErrorMap, glLabel, viewOptions, nextRowAfter, savedGlOf, mappingChangeCount, searchEnterTarget, focusAfterClear, rowSaveState,
} from './collectionGl.js';

const MODES = [
  { collectionCode: 'CASH', collectionName: 'Cash', status: 'ACTIVE' },
  { collectionCode: 'UPI', collectionName: 'UPI', status: 'ACTIVE' },
  { collectionCode: 'OLD', collectionName: 'Old mode', status: 'INACTIVE' },
  { collectionCode: 'GONE', collectionName: 'Gone mode', status: 'INACTIVE' },
];
const GLS = [
  { glCode: 'G1', glName: 'Cash account', status: 'ACTIVE' },
  { glCode: 'G2', glName: 'Free account', status: 'ACTIVE' },
  { glCode: 'G3', glName: 'NF/FOOD', status: 'ACTIVE' },
  { glCode: 'G4', glName: 'Old account', status: 'INACTIVE' },
  { glCode: 'G5', glName: 'Closed account', status: 'INACTIVE' },
];
const HELD = [{ collectionCode: 'CASH', glCode: 'G1' }, { collectionCode: 'GONE', glCode: 'G4' }];

test('lists every active mode, and an inactive one only while this head maps it', () => {
  assert.deepStrictEqual(mappingRows(MODES, GLS, HELD).map((r) => r.collectionCode), ['CASH', 'UPI', 'GONE']);
  assert.deepStrictEqual(mappingRows(MODES, GLS, []).map((r) => r.collectionCode), ['CASH', 'UPI']);
  assert.deepStrictEqual(mappingRows(MODES, GLS, undefined).map((r) => r.collectionCode), ['CASH', 'UPI'], 'a head with no mappings yet');
});

test('inactive modes come last, whatever the order of the master', () => {
  const mixed = [MODES[3], MODES[0], MODES[1]];
  assert.deepStrictEqual(mappingRows(mixed, GLS, HELD).map((r) => r.collectionCode), ['CASH', 'UPI', 'GONE']);
});

test('the view filter says how many rows each view holds', () => {
  assert.deepStrictEqual(viewOptions(mappingRows(MODES, GLS, HELD)).map((o) => [o.value, o.label]), [['', 'All 3'], ['UNMAPPED', 'Not mapped 1'], ['MAPPED', 'Mapped 1'], ['INACTIVE', 'Inactive 1']]);
  assert.deepStrictEqual(viewOptions([]).map((o) => o.label), ['All 0', 'Not mapped 0', 'Mapped 0'], 'no Inactive view while none exists');
});

test('after a choice, focus goes to the next row that still needs an account', () => {
  const modes = ['A', 'B', 'C', 'D'].map((c) => ({ collectionCode: c, collectionName: c, status: 'ACTIVE' }));
  const rows = mappingRows(modes, GLS, [{ collectionCode: 'B', glCode: 'G1' }]);
  assert.strictEqual(nextRowAfter(rows, 'A').collectionCode, 'C', 'skips a mapped row');
  assert.strictEqual(nextRowAfter(rows, 'D'), null, 'none after the last');
  assert.strictEqual(nextRowAfter(mappingRows(MODES, GLS, [{ collectionCode: 'UPI', glCode: 'G1' }, { collectionCode: 'GONE', glCode: 'G4' }]), 'CASH'), null, 'never an inactive mode');
});

test('a changed row knows what is saved, and changes are counted per mode', () => {
  assert.strictEqual(savedGlOf(HELD, 'CASH'), 'G1');
  assert.strictEqual(savedGlOf(HELD, 'UPI'), '');
  assert.strictEqual(savedGlOf(undefined, 'CASH'), '');
  assert.strictEqual(mappingChangeCount(HELD, [...HELD].reverse()), 0, 'order does not matter');
  assert.strictEqual(mappingChangeCount(withMapping(HELD, 'CASH', 'G2'), HELD), 1, 'changed');
  assert.strictEqual(mappingChangeCount(withMapping(HELD, 'CASH', ''), HELD), 1, 'cleared');
  assert.strictEqual(mappingChangeCount(withMapping(HELD, 'UPI', 'G2'), HELD), 1, 'added');
  assert.strictEqual(mappingChangeCount([], undefined), 0);
});

test('progress and every filter agree, with active and inactive mappings', () => {
  const modes = [...['A', 'B', 'C'].map((c) => ({ collectionCode: c, collectionName: c, status: 'ACTIVE' })), { collectionCode: 'X', collectionName: 'X', status: 'INACTIVE' }];
  const rows = mappingRows(modes, GLS, [{ collectionCode: 'A', glCode: 'G1' }, { collectionCode: 'X', glCode: 'G2' }]);
  const summary = mappingSummary(rows);
  const counts = Object.fromEntries(viewOptions(rows).map((o) => [o.value, Number(o.label.match(/\d+$/)[0])]));
  assert.deepStrictEqual(summary, { total: 3, mapped: 1 });
  assert.strictEqual(counts.MAPPED, summary.mapped, 'Mapped is the number in the progress');
  assert.strictEqual(counts.MAPPED + counts.UNMAPPED, summary.total, 'the progress total is every active mode');
  assert.strictEqual(counts.MAPPED + counts.UNMAPPED + counts.INACTIVE, counts[''], 'the views add up to All');
  for (const o of viewOptions(rows)) assert.strictEqual(filterRows(rows, { view: o.value }).length, counts[o.value], `${o.value} lists what it says`);
});

test('D1 regression: Enter in the search box opens a row and can never save the form', () => {
  const rows = mappingRows(MODES, GLS, HELD);
  assert.strictEqual(searchEnterTarget(rows).collectionCode, 'CASH');
  assert.strictEqual(searchEnterTarget(filterRows(rows, { view: 'INACTIVE' })), null, 'an inactive row cannot be opened');
  assert.strictEqual(searchEnterTarget([]), null);
  // The box sits inside the Revenue Head <form>, so a browser submits the form on Enter unless the handler stops it.
  const src = fs.readFileSync(new URL('../components/CollectionGlMapping.jsx', import.meta.url), 'utf8');
  const box = src.match(/<input\s+id="cgl-search"[\s\S]*?\/>/);
  assert.ok(box, 'the search box');
  assert.match(box[0], /onKeyDown=\{onSearchKeyDown\}/);
  assert.match(src, /const onSearchKeyDown = \(e\) => \{\s*if \(e\.key !== 'Enter'\) return;\s*e\.preventDefault\(\);/, 'preventDefault comes first');
  const picker = fs.readFileSync(new URL('../components/GlPicker.jsx', import.meta.url), 'utf8');
  assert.match(picker, /e\.key === 'Enter'\) \{ e\.preventDefault\(\);/, 'the picker search does the same');
});

test('after clearing a row, focus stays on it, or moves to the nearest row that can still be used', () => {
  const modes = ['A', 'B', 'C'].map((c) => ({ collectionCode: c, collectionName: c, status: 'ACTIVE' }));
  const before = mappingRows(modes, GLS, [{ collectionCode: 'A', glCode: 'G1' }, { collectionCode: 'B', glCode: 'G2' }]);
  const after = mappingRows(modes, GLS, [{ collectionCode: 'B', glCode: 'G2' }]);
  assert.strictEqual(focusAfterClear(before, after, 'A'), 'A', 'the row is still listed');
  const mappedBefore = filterRows(before, { view: 'MAPPED' });
  const mappedAfter = filterRows(after, { view: 'MAPPED' });
  assert.strictEqual(focusAfterClear(mappedBefore, mappedAfter, 'A'), 'B', 'it left the Mapped view: the next row');
  assert.strictEqual(focusAfterClear(mappedAfter, [], 'B'), null, 'nothing left: the caller uses the search box');
  const inactive = [{ collectionCode: 'C', status: 'ACTIVE' }, { collectionCode: 'X', status: 'INACTIVE' }];
  assert.strictEqual(focusAfterClear(inactive, [inactive[0]], 'X'), 'C', 'a cleared inactive mode leaves the list: an earlier row if none follows');
});

test('a row says whether its value is saved', () => {
  const saved = [{ collectionCode: 'CASH', glCode: 'G1' }];
  const row = (collectionCode, glCode, extra = {}) => ({ collectionCode, glCode, mapped: Boolean(glCode), glInactive: false, ...extra });
  const edit = { editing: true };
  assert.strictEqual(rowSaveState(row('CASH', 'G1'), saved, edit), 'SAVED');
  assert.strictEqual(rowSaveState(row('CASH', 'G2'), saved, edit), 'UNSAVED', 'changed');
  assert.strictEqual(rowSaveState(row('CASH', ''), saved, edit), 'UNSAVED', 'cleared');
  assert.strictEqual(rowSaveState(row('UPI', 'G2'), saved, edit), 'UNSAVED', 'added');
  assert.strictEqual(rowSaveState(row('UPI', ''), saved, edit), 'NONE');
  assert.strictEqual(rowSaveState(row('CASH', 'G1', { glInactive: true }), saved, edit), 'NONE', 'an inactive GL is not presented as settled');
  assert.strictEqual(rowSaveState(row('CASH', 'G2'), saved, { ...edit, hasError: true }), 'ERROR');
  assert.strictEqual(rowSaveState(row('CASH', 'G1'), [], { editing: false }), 'UNSAVED', 'nothing is stored yet on a new head');
  assert.strictEqual(rowSaveState(row('CASH', ''), [], { editing: false }), 'NONE');
});

test('D2 regression: the form has no always-present wrapper above its content', () => {
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /formError \? '' : 'hidden'/);
  assert.match(page, /\{formError && \(\s*<div ref=\{formTopRef\}>/);
});

test('D10 regression: Save stays disabled after a conflict until the form is reloaded', () => {
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /disabled=\{submitting \|\| formConflict\}/);
  assert.match(page, /if \(submittingRef\.current \|\| formConflict\) return;/, 'Enter cannot get round the button');
  assert.match(page, /const resetForm = \(\) => \{ setFormError\(''\); setFormConflict\(false\);/, 'reloading clears it');
});

test('a row reads as mapped, not mapped, or holding an inactive GL', () => {
  const [cash, upi, gone] = mappingRows(MODES, GLS, HELD);
  assert.deepStrictEqual([cash.mapped, cash.glInactive, cash.gl.glName], [true, false, 'Cash account']);
  assert.deepStrictEqual([upi.mapped, upi.gl], [false, null]);
  assert.strictEqual(gone.glInactive, true);
  assert.strictEqual(mappingRows(MODES, GLS, [{ collectionCode: 'CASH', glCode: 'NOPE' }])[0].glInactive, true, 'a GL that no longer exists');
});

test('the summary counts active modes only', () => {
  assert.deepStrictEqual(mappingSummary(mappingRows(MODES, GLS, HELD)), { total: 2, mapped: 1 });
});

test('search covers the mode and the account; the view narrows by mapped state', () => {
  const rows = mappingRows(MODES, GLS, HELD);
  assert.deepStrictEqual(filterRows(rows, { query: 'upi' }).map((r) => r.collectionCode), ['UPI']);
  assert.deepStrictEqual(filterRows(rows, { query: 'cash account' }).map((r) => r.collectionCode), ['CASH']);
  assert.deepStrictEqual(filterRows(rows, { query: 'g1' }).map((r) => r.collectionCode), ['CASH']);
  assert.deepStrictEqual(filterRows(rows, { view: 'UNMAPPED' }).map((r) => r.collectionCode), ['UPI']);
  assert.deepStrictEqual(filterRows(rows, { view: 'MAPPED' }).map((r) => r.collectionCode), ['CASH'], 'active modes, as progress counts them');
  assert.deepStrictEqual(filterRows(rows, { view: 'INACTIVE' }).map((r) => r.collectionCode), ['GONE']);
});

test('the picker offers active accounts and explains the ones it refuses on this head', () => {
  const rows = mappingRows(MODES, GLS, HELD);
  const byCode = Object.fromEntries(glChoices(GLS, rows, { rowCode: 'UPI', itemGlCode: 'G3' }).map((c) => [c.glCode, c]));
  assert.strictEqual(byCode.G2.disabled, false);
  assert.deepStrictEqual([byCode.G1.disabled, byCode.G1.reason], [true, 'Used by Cash']);
  assert.deepStrictEqual([byCode.G3.disabled, byCode.G3.reason], [true, 'Item revenue GL']);
  assert.strictEqual(byCode.G5, undefined, 'an inactive account is not offered');
});

test('a row keeps its current account, also an inactive one', () => {
  const rows = mappingRows(MODES, GLS, HELD);
  const own = glChoices(GLS, rows, { rowCode: 'CASH' }).find((c) => c.glCode === 'G1');
  assert.deepStrictEqual([own.current, own.disabled], [true, false]);
  const inactive = glChoices(GLS, rows, { rowCode: 'GONE' }).find((c) => c.glCode === 'G4');
  assert.deepStrictEqual([inactive.current, inactive.disabled], [true, false]);
});

test('an account freed on one row can be chosen on another', () => {
  const freed = glChoices(GLS, mappingRows(MODES, GLS, withMapping(HELD, 'CASH', '')), { rowCode: 'UPI' }).find((c) => c.glCode === 'G1');
  assert.strictEqual(freed.disabled, false);
});

test('the picker search matches the GL code or name', () => {
  const rows = mappingRows(MODES, GLS, HELD);
  assert.deepStrictEqual(glChoices(GLS, rows, { rowCode: 'UPI', query: 'free' }).map((c) => c.glCode), ['G2']);
  assert.deepStrictEqual(glChoices(GLS, rows, { rowCode: 'UPI', query: 'g3' }).map((c) => c.glCode), ['G3']);
  assert.strictEqual(glLabel(GLS[0]), 'G1 · Cash account');
  assert.strictEqual(glLabel(null), '');
});

test('changing a row replaces it; a blank GL removes it, so the mode is not mapped', () => {
  assert.deepStrictEqual(withMapping([], 'CASH', 'G1'), [{ collectionCode: 'CASH', glCode: 'G1' }]);
  assert.deepStrictEqual(withMapping([{ collectionCode: 'CASH', glCode: 'G1' }], 'CASH', 'G2'), [{ collectionCode: 'CASH', glCode: 'G2' }]);
  assert.deepStrictEqual(withMapping([{ collectionCode: 'CASH', glCode: 'G1' }], 'CASH', ''), []);
  assert.deepStrictEqual(withMapping(undefined, 'CASH', 'G1'), [{ collectionCode: 'CASH', glCode: 'G1' }]);
});

test('unsaved changes are detected whatever the row order, and an empty head has none', () => {
  const a = [{ collectionCode: 'CASH', glCode: 'G1' }, { collectionCode: 'UPI', glCode: 'G2' }];
  assert.strictEqual(mappingsEqual(a, [...a].reverse()), true);
  assert.strictEqual(mappingsEqual([], undefined), true);
  assert.strictEqual(mappingsEqual(a, [a[0]]), false);
  assert.strictEqual(mappingsEqual([{ collectionCode: 'CASH', glCode: 'G2' }], [{ collectionCode: 'CASH', glCode: 'G1' }]), false);
});

test('problems: the Item revenue GL, or one GL on two modes of the head', () => {
  assert.deepStrictEqual(mappingProblems([{ collectionCode: 'CASH', glCode: 'G1' }], 'G2', MODES), []);
  const item = mappingProblems([{ collectionCode: 'CASH', glCode: 'G1' }], 'G1', MODES);
  assert.deepStrictEqual(item.map((p) => p.collectionCode), ['CASH']);
  assert.match(item[0].message, /Item revenue GL/);
  const twice = mappingProblems([{ collectionCode: 'CASH', glCode: 'G1' }, { collectionCode: 'UPI', glCode: 'G1' }], 'G2', MODES);
  assert.deepStrictEqual(twice.map((p) => p.collectionCode), ['UPI']);
  assert.match(twice[0].message, /already used for Cash/);
});

test('server row errors become a lookup by collection code', () => {
  assert.deepStrictEqual(rowErrorMap([{ collectionCode: 'CASH', message: 'x' }, { collectionCode: '', message: 'y' }]), { CASH: 'x' });
  assert.deepStrictEqual(rowErrorMap(undefined), {});
  assert.deepStrictEqual(rowErrorMap(['text']), {});
});
