import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  entryIssues, nonNegativeProblem, submitChecklist, DOCUMENT_SLOTS, REVENUE_DOCUMENT_MISSING, FIELD_IDS,
  revenueDocumentCount, documentsOfSlot, collectionRows, isEntered, enteredKeys, visibleCollectionRows, initialCollectionView, SHORT_LIST_MAX,
} from './dsrEntry.js';

const ok = { businessDate: '2026-10-03', outletId: 'o1', revenueDocuments: 1 };

test('the collection lines are every offered mode in template order, then saved modes no longer offered', () => {
  const options = [{ key: 'CASH', label: 'Cash' }, { key: 'UPI', label: 'UPI' }];
  const saved = [{ modeKey: 'HDFC', modeLabel: 'HDFC Card', amount: 7 }, { modeKey: 'UPI', modeLabel: 'Old UPI name', amount: 5 }];
  assert.deepStrictEqual(collectionRows(options, saved), [
    { key: 'CASH', label: 'Cash', selectable: true },
    { key: 'UPI', label: 'UPI', selectable: true },
    { key: 'HDFC', label: 'HDFC Card', selectable: false },
  ]);
  assert.deepStrictEqual(collectionRows(options, []).map((r) => r.key), ['CASH', 'UPI'], 'nothing has to be added first');
  assert.deepStrictEqual(collectionRows(undefined, undefined), []);
});

test('a blank amount counts as not entered; a typed 0 counts as entered, because it is sent', () => {
  assert.deepStrictEqual([isEntered(''), isEntered(undefined), isEntered(null), isEntered('0'), isEntered('12.5')], [false, false, false, true, true]);
  const rows = [{ key: 'CASH' }, { key: 'UPI' }, { key: 'AMEX' }];
  assert.deepStrictEqual(enteredKeys(rows, { CASH: '5', UPI: '', AMEX: '0', OTHER: '9' }), ['CASH', 'AMEX'], 'only listed modes');
});

test('narrowing the list keeps a fixed set of rows, so a row being retyped does not vanish', () => {
  const rows = [{ key: 'CASH' }, { key: 'UPI' }];
  assert.deepStrictEqual(visibleCollectionRows(rows, null), rows);
  assert.deepStrictEqual(visibleCollectionRows(rows, ['UPI']).map((r) => r.key), ['UPI']);
});

test('a reopened DSR with a long list starts on what it holds; a short list or a new DSR shows everything', () => {
  const long = Array.from({ length: SHORT_LIST_MAX + 1 }, (_, i) => ({ key: `M${i}` }));
  assert.deepStrictEqual(initialCollectionView(long, { M2: '10' }), ['M2']);
  assert.strictEqual(initialCollectionView(long, {}), null, 'nothing entered yet');
  assert.strictEqual(initialCollectionView(long.slice(0, SHORT_LIST_MAX), { M2: '10' }), null, 'a short list is shown whole');
});



test('a complete DSR has no issues for save or submit', () => {
  assert.deepStrictEqual(entryIssues(ok), []);
  assert.deepStrictEqual(entryIssues({ ...ok, forSubmit: true }), []);
});

test('Credit Sale, Advance and Advance Adjust accept only zero or a positive amount; so does Manual Excess / Short (its sign comes from the Short / Excess)', () => {
  assert.deepStrictEqual(['', '0', '500', 12.5, undefined].map((v) => nonNegativeProblem(v, 'Credit Sale')), ['', '', '', '', '']);
  assert.strictEqual(nonNegativeProblem('-1', 'Credit Sale'), 'Credit Sale cannot be negative: enter 0 or a positive amount');
  const issues = entryIssues({
    ...ok,
    nonNegative: [{ key: 'col-CREDIT_SALE', label: 'Credit Sale', value: '-500' }, { key: 'col-ADVANCE', label: 'Advance', value: '300' }],
    adjustments: [{ key: 'excessShortAmount', label: 'Manual Excess / Short', value: '-2' }],
  });
  assert.deepStrictEqual(issues, [
    { key: 'excessShortAmount', message: 'Manual Excess / Short: enter the amount without a minus sign. The sign is set from the Short / Excess.' },
    { key: 'col-CREDIT_SALE', message: 'Credit Sale cannot be negative: enter 0 or a positive amount.' },
  ]);
});

test('save checks date, outlet, tax configuration and variation remarks (same messages as before)', () => {
  const issues = entryIssues({
    businessDate: '', outletId: '', taxProblems: [{ message: 'Revenue Head [R1] has no Tax Code.' }], hasVariation: true, variationRemarks: '   ',
  });
  assert.deepStrictEqual(issues.map((i) => i.key), ['businessDate', 'outlet', 'tax', 'variationRemarks']);
  assert.strictEqual(issues[0].message, 'Business Date is required.');
  assert.match(issues[2].message, /^Tax configuration is invalid: Revenue Head \[R1\] has no Tax Code\. Ask an administrator/);
  assert.strictEqual(issues[3].message, 'Variation Remarks are required when Variation is Yes.');
});

test('the Revenue Document and template-required fields are only demanded on submit', () => {
  const input = { ...ok, revenueDocuments: 0, required: [{ key: 'collectionNumber', label: 'Collection Number', value: '  ' }] };
  assert.deepStrictEqual(entryIssues(input), []);
  const issues = entryIssues({ ...input, forSubmit: true });
  assert.deepStrictEqual(issues.map((i) => i.message), [
    'Revenue Document is required. Attach it before submitting.',
    "Collection Number is required by this outlet's template.",
  ]);
});

test('variation remarks: required when Variation is Yes, any length (no minimum, no maximum)', () => {
  assert.strictEqual(entryIssues({ ...ok, hasVariation: true, variationRemarks: 'x' }).length, 0);
  assert.strictEqual(entryIssues({ ...ok, hasVariation: true, variationRemarks: 'x'.repeat(5000) }).length, 0);
  assert.strictEqual(entryIssues({ ...ok, hasVariation: true, variationRemarks: '   ' }).length, 1);
  assert.strictEqual(entryIssues({ ...ok, hasVariation: false, variationRemarks: '' }).length, 0);
});

test('checklist mirrors the submit rules', () => {
  const list = submitChecklist({ revenueDocuments: 0, hasVariation: true, variationRemarks: ' ', required: [{ key: 'finalRemarks', label: 'Final Remarks', value: 'ok' }] });
  assert.deepStrictEqual(list.map((i) => [i.key, i.done]), [['revenueDocument', false], ['finalRemarks', true], ['variationRemarks', false]]);
  assert.deepStrictEqual(submitChecklist({ revenueDocuments: 2 }).map((i) => [i.label, i.done]), [['Revenue Document attached', true]]);
  assert.strictEqual(submitChecklist({ revenueDocuments: 1, taxProblems: [{}] }).at(-1).done, false);
});

test('three document fields: Revenue Document required, Documents 2 and 3 optional, mapped to the existing attachment types', () => {
  assert.deepStrictEqual(DOCUMENT_SLOTS.map((d) => [d.label, d.type, d.required]), [
    ['Revenue Document', 'REVENUE_DOCUMENT', true],
    ['Collection Slips', 'COLLECTION_SLIP', false],
    ['Credit Card Slips', 'CREDIT_CARD_SLIP', false],
    ['Supporting Documents', 'OTHER', false],
  ]);
  assert.strictEqual(FIELD_IDS.revenueDocument, DOCUMENT_SLOTS[0].inputId, 'the submit error focuses the Revenue Document field');
});

test('only a Revenue Document satisfies submission; optional and legacy documents do not', () => {
  const docs = [{ _id: 'a', documentType: 'COLLECTION_SLIP' }, { _id: 'b', documentType: 'CREDIT_CARD_SLIP' }, { _id: 'c', documentType: 'OTHER' }];
  assert.strictEqual(revenueDocumentCount(docs), 0);
  const issues = entryIssues({ ...ok, revenueDocuments: revenueDocumentCount(docs), forSubmit: true });
  assert.deepStrictEqual(issues.map((i) => [i.key, i.message]), [['revenueDocument', REVENUE_DOCUMENT_MISSING]]);
  const withRevenue = [...docs, { _id: 'd', documentType: 'REVENUE_DOCUMENT' }];
  assert.deepStrictEqual(entryIssues({ ...ok, revenueDocuments: revenueDocumentCount(withRevenue), forSubmit: true }), [], 'Documents 2 and 3 may be absent');
  assert.deepStrictEqual(entryIssues({ ...ok, revenueDocuments: 1, forSubmit: true }), [], 'Revenue Document alone is enough');
});

test('documents are grouped into their field; OTHER uploads are the Supporting Documents and hold many files, like the slips', () => {
  assert.deepStrictEqual(DOCUMENT_SLOTS.map((s) => [s.type, s.multiple]), [['REVENUE_DOCUMENT', false], ['COLLECTION_SLIP', true], ['CREDIT_CARD_SLIP', true], ['OTHER', true]]);
  const docs = [{ _id: 'r', documentType: 'REVENUE_DOCUMENT' }, { _id: 'o', documentType: 'OTHER' }, { _id: 's', documentType: 'CREDIT_CARD_SLIP' }];
  assert.deepStrictEqual(documentsOfSlot(docs, 'REVENUE_DOCUMENT').map((d) => d._id), ['r']);
  assert.deepStrictEqual(documentsOfSlot(docs, 'COLLECTION_SLIP'), []);
  assert.deepStrictEqual(documentsOfSlot(docs, 'OTHER').map((d) => d._id), ['o']);
});

test('business date: today means the business day in India time (IST), never UTC or the browser zone', async () => {
  const { businessTodayKey, isFutureDateKey, FUTURE_DATE_MESSAGE } = await import('./dsrEntry.js');
  // 00:30 IST on 15 Aug 2026 is still 14 Aug in UTC: the IST day has already begun.
  assert.strictEqual(businessTodayKey(new Date('2026-08-14T19:00:00.000Z')), '2026-08-15');
  assert.strictEqual(businessTodayKey(new Date('2026-08-14T18:29:59.000Z')), '2026-08-14', 'one second before midnight IST');
  assert.strictEqual(businessTodayKey(new Date('2026-08-15T18:29:59.000Z')), '2026-08-15', '23:59:59 IST is still the same day');
  const today = '2026-08-15';
  assert.deepStrictEqual(['2026-08-14', '2026-08-15', '2026-08-16', '2027-01-01', '', 'garbage'].map((k) => isFutureDateKey(k, today)), [false, false, true, true, false, false]);
  // The form refuses a future date on save and submit with the server's own message; today and earlier pass.
  for (const forSubmit of [false, true]) {
    assert.deepStrictEqual(entryIssues({ ...ok, forSubmit, today, businessDate: '2026-08-16' }).map((i) => [i.key, i.message]), [['businessDate', FUTURE_DATE_MESSAGE]]);
    assert.deepStrictEqual(entryIssues({ ...ok, forSubmit, today, businessDate: '2026-08-15' }), []);
    assert.deepStrictEqual(entryIssues({ ...ok, forSubmit, today, businessDate: '2026-08-14' }), []);
  }
  assert.strictEqual(FUTURE_DATE_MESSAGE, 'Business date cannot be in the future.');
});

test('one outlet + one date = one DSR: helpers and the rule that blocks a second DSR on a new form', async () => {
  const { EDITABLE_STATUSES, isEditableStatus, existingDsrMessage, initialBusinessDate, isDateKey, SUBMITTED_MESSAGE } = await import('./dsrEntry.js');
  assert.deepStrictEqual(EDITABLE_STATUSES, ['SAVED', 'SENT_BACK']);
  assert.deepStrictEqual(['SAVED', 'SENT_BACK', 'SUBMITTED', 'POSTED'].map(isEditableStatus), [true, true, false, false], 'SUBMITTED / POSTED open in display mode');
  assert.strictEqual(existingDsrMessage('SUBMITTED'), 'A DSR for this outlet and date already exists (status: SUBMITTED).');
  assert.strictEqual(SUBMITTED_MESSAGE, 'DSR submitted for checker review');
  // a new form refuses to save a second DSR for an outlet + date that already has one (the server's unique index is the final guard)
  const issues = entryIssues({ ...ok, today: '2026-10-10', existing: { status: 'SAVED' } });
  assert.deepStrictEqual(issues.map((i) => i.key), ['businessDate']);
  assert.match(issues[0].message, /already exists \(status: SAVED\)/);
  assert.deepStrictEqual(entryIssues({ ...ok, today: '2026-10-10', existing: null }), [], 'no DSR for that outlet + date: nothing to stop');
  // ?date= on a new form (after switching outlet): a real, non-future date, otherwise today
  assert.strictEqual(initialBusinessDate('?date=2026-10-05', '2026-10-10'), '2026-10-05');
  for (const bad of ['?date=2026-10-11', '?date=2026-02-30', '?date=x', '', '?other=1']) assert.strictEqual(initialBusinessDate(bad, '2026-10-10'), '2026-10-10', bad);
  assert.deepStrictEqual(['2026-10-05', '2026-02-29', '2028-02-29', '', '10/05/2026'].map(isDateKey), [true, false, true, false, false]);
});

test('DSR entry page: submit stays on the page in display mode; existing DSRs open in place; no separate view page', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  // after Submit: the same entry page at the DSR's own URL, reloaded from the server, read-only; no redirect to the list or a view page
  assert.match(src, /navigate\(`\/outlet\/dsr\/\$\{savedId\}\/edit`, \{ replace: true, state: \{ submitted: wasSentBack \? 'resubmitted' : 'submitted' \} \}\);/);
  assert.doesNotMatch(src, /dsrViewLink|DSRRecordView/);
  assert.match(src, /\}, \[id, selectedOutlet\?\._id, location\.key\]\);/, 'the same URL with new state reloads the DSR from the server');
  assert.match(src, /setExisting\(res\.data\.data\);/);
  assert.doesNotMatch(src, /can no longer be edited\.`\)/, 'a SUBMITTED / POSTED DSR loads (display mode) instead of an error');
  // display mode: every section locked, documents without add / replace / delete, no Save / Submit anywhere
  assert.match(src, /<fieldset disabled=\{locked\}/);
  for (const id of ['sec-revenue', 'sec-collection', 'sec-adjustments', 'sec-remarks']) assert.match(src, new RegExp(`id="${id}"\\s+locked=\\{readOnly\\}`), id);
  // the date section stays usable in display mode (its date field navigates); it has no other editable entry
  assert.match(src, /id="sec-ident" title=/);
  assert.match(src, /const canAdd = !readOnly && /);
  assert.match(src, /const fixed = readOnly \|\| Boolean\(document\.addedAfterSubmit\);[\s\S]*\{!fixed && <>\s*<label/, 'Replace / Delete hidden in display mode (and on documents added after submit)');
  assert.match(src, /\{!readOnly && \(\s*<div className="card p-5">/, 'checklist and Save / Submit hidden (side panel)');
  assert.match(src, /\{!readOnly && \(\s*<div className="sticky bottom-0/, 'Save / Submit hidden (bottom bar)');
  assert.match(src, /const figures = readOnly \?/, 'display mode shows the saved figures, not a fresh preview');
  // one outlet + one date = one DSR: the lookup runs on a new form for the outlet + date, and opens the existing DSR in place
  assert.match(src, /API\.get\('\/dsr\/lookup', \{ params: \{ outletId: selectedOutlet\._id, businessDate \} \}\)/);
  assert.match(src, /\}, \[editing, selectedOutlet\?\._id, businessDate\]\);/);
  assert.match(src, /navigate\(`\/outlet\/dsr\/\$\{record\._id\}\/edit`, \{ replace: true, state: \{ existing: record\.status \} \}\)/);
  assert.match(src, /existing: editing \? null : found/, 'a new form cannot save a second DSR');
  // the separate view page is gone
  assert.strictEqual(fs.existsSync(new URL('../pages/outlet/DSRRecordView.jsx', import.meta.url)), false);
  assert.doesNotMatch(fs.readFileSync(new URL('../App.jsx', import.meta.url), 'utf8'), /DSRRecordView|path="\/outlet\/dsr\/:id"/);
});


test('on an opened DSR the date field navigates to that day; it never changes the DSR\'s own date and future dates stay blocked', async () => {
  const { dateNavigationTarget, DATE_PICK_HINT, initialBusinessDate } = await import('./dsrEntry.js');
  const today = '2026-12-10';
  // another past date (or today): the new form for that date, whose lookup opens that day's DSR or stays empty
  assert.strictEqual(dateNavigationTarget('2026-12-05', '2026-12-07', today), '/outlet/dsr/new?date=2026-12-05');
  assert.strictEqual(dateNavigationTarget('2025-01-31', '2026-12-07', today), '/outlet/dsr/new?date=2025-01-31', 'no earliest-date limit');
  assert.strictEqual(dateNavigationTarget(today, '2026-12-07', today), `/outlet/dsr/new?date=${today}`);
  // stay put: the same date, a future date, an invalid or cleared value, or no known today
  for (const [picked, why] of [['2026-12-07', 'same date'], ['2026-12-11', 'future'], ['2026-02-30', 'not a date'], ['', 'cleared']]) {
    assert.strictEqual(dateNavigationTarget(picked, '2026-12-07', today), null, why);
  }
  assert.strictEqual(dateNavigationTarget('2026-12-05', '2026-12-07', ''), null);
  // the target is accepted by the new form as its starting date
  assert.strictEqual(initialBusinessDate(dateNavigationTarget('2026-12-05', '2026-12-07', today).split('new')[1], today), '2026-12-05');
  assert.strictEqual(DATE_PICK_HINT, "Pick a date to open that day's DSR.");

  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /disabled=\{editing\}/, 'the date field is no longer locked on an opened DSR');
  assert.match(src, /onChange=\{\(e\) => \(editing \? goToDate\(e\.target\.value\) : setBusinessDate\(e\.target\.value\)\)\}/, 'an opened DSR navigates instead of changing its date');
  assert.match(src, /max=\{today\}/, 'the picker still blocks future dates');
  assert.match(src, /editing \? DATE_PICK_HINT/);
  assert.doesNotMatch(src, /Fixed once the DSR is saved/);
});

test('the DSR entry form has no WBS field and never sends a WBS (the server copies it from the outlet)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /id="wbs"|htmlFor="wbs"|setWbs|WBS_MAX|WBS_HINT/, 'no WBS input on the form');
  assert.doesNotMatch(src, /outletWbs:/, 'the save payload carries no outletWbs');
  const lib = await import('./dsrEntry.js');
  assert.strictEqual(lib.WBS_MAX, undefined);
  assert.strictEqual(lib.WBS_HINT, undefined);
});

test('Manual Excess / Short and Rounding Off: amounts only, sign from the Short / Excess, live note and check; a mismatch blocks Save and Submit (rule 2026-12-15)', async () => {
  const { unsignedAdjustmentProblem, splitCheck, savedAsText, SPLIT_KEY, entryIssues: issuesOf } = await import('./dsrEntry.js');
  // a typed minus sign is refused with a clear message; 0 / positive / 2 decimals are fine
  assert.strictEqual(unsignedAdjustmentProblem('-1000', 'Manual Excess / Short'), 'Manual Excess / Short: enter the amount without a minus sign. The sign is set from the Short / Excess');
  assert.strictEqual(unsignedAdjustmentProblem('-', 'Rounding Off'), 'Rounding Off: enter the amount without a minus sign. The sign is set from the Short / Excess');
  assert.deepStrictEqual(['', '0', '1000', '0.40', ' 7 '].map((v) => unsignedAdjustmentProblem(v, 'X')), ['', '', '', '', '']);
  assert.match(unsignedAdjustmentProblem('1.234', 'X'), /2 decimal/);
  // Short 1001 = 1000 + 1
  const ok = splitCheck(-1001, '1000', '1');
  assert.deepStrictEqual([ok.ok, ok.kind, ok.message], [true, 'Short', 'Adjustments -1,001.00 explain the Excess/Short of -1,001.00.']);
  assert.deepStrictEqual(ok.lines, [{ label: 'Manual Excess / Short', cents: -100000 }, { label: 'Rounding Off', cents: -100 }]);
  assert.strictEqual(savedAsText('1000', -1001), 'Saved as −1,000.00 (Short)');
  assert.strictEqual(savedAsText('1', -1001), 'Saved as −1.00 (Short)');
  // Excess 200.40 = 200 + 0.40
  assert.strictEqual(splitCheck(200.4, '200', '0.40').ok, true);
  assert.strictEqual(savedAsText('0.40', 200.4), 'Saved as 0.40 (Excess)');
  // zero: both must be 0
  assert.deepStrictEqual([splitCheck(0, '', '0').ok, splitCheck(0, '', '0').message], [true, 'No Excess / Short: no adjustment needed.']);
  assert.strictEqual(splitCheck(0, '', '0.40').message, 'Adjustments must explain the Excess/Short of 0.00. Still unexplained: -0.40.');
  assert.strictEqual(savedAsText('', -5), 'Saved as 0.00');
  // mismatch: the server's message, and it blocks Save and Submit
  const split = splitCheck(-1001, '1000', '0.50');
  assert.strictEqual(split.message, 'Adjustments must explain the Excess/Short of -1,001.00. Still unexplained: -0.50.');
  for (const forSubmit of [false, true]) {
    assert.deepStrictEqual(issuesOf({ forSubmit, businessDate: '2026-12-01', outletId: 'o', revenueDocuments: 1, split }), [{ key: SPLIT_KEY, message: split.message }]);
  }
  assert.deepStrictEqual(issuesOf({ businessDate: '2026-12-01', outletId: 'o', split: splitCheck(-1001, '1000', '1') }), [], 'a match blocks nothing');
  assert.strictEqual(savedAsText('-5', -1), '', 'no note for an invalid amount');
});

test('ALL adjustments explain the Excess / Short (rule 2026-12-16): credit-sale-only Short, Advance Adjust, a mix with Manual + Rounding Off, a mismatch', async () => {
  const { splitCheck, savedAsText, SPLIT_KEY, entryIssues: issuesOf } = await import('./dsrEntry.js');
  const { explainPartsOf } = await import('./adjustmentBox.js');
  const { ADJUSTMENT_BOX } = await import('../config/adjustmentBox.js');
  const fields = ADJUSTMENT_BOX.fields;
  const all = ['ADVANCE', 'ADVANCE_ADJUST', 'CREDIT_SALE', 'CREDIT_SALE_ADJUST', 'OTHER_ADJUSTMENT'];
  const partsOf = (values, codes = all) => explainPartsOf(fields, codes, (f) => values[f.code]);
  // the signs, and only the fields the template shows (Tips and the manual fields are never parts)
  assert.deepStrictEqual(partsOf({ ADVANCE: '20', ADVANCE_ADJUST: '5', CREDIT_SALE: '100', CREDIT_SALE_ADJUST: '10', OTHER_ADJUSTMENT: '-1' }).map((p) => [p.label, p.value]),
    [['Advance', 20], ['Advance Adjust', -5], ['Credit Sale', -100], ['Credit Sale Adjustment', 10], ['Other Adjustment', -1]]);
  assert.deepStrictEqual(partsOf({ CREDIT_SALE: '100', ADVANCE: '20' }, ['CREDIT_SALE']).map((p) => p.label), ['Credit Sale']);
  // credit-sale-only Short: nothing left for Manual / Rounding Off
  const credit = splitCheck(-1000, '', '', partsOf({ CREDIT_SALE: '1000' }));
  assert.deepStrictEqual([credit.ok, credit.message, credit.unexplained], [true, 'Adjustments -1,000.00 explain the Excess/Short of -1,000.00.', 0]);
  assert.deepStrictEqual(credit.lines.map((l) => [l.label, l.cents]), [['Credit Sale', -100000], ['Manual Excess / Short', 0], ['Rounding Off', 0]]);
  // Advance Adjust (-)
  assert.strictEqual(splitCheck(-250.5, '', '', partsOf({ ADVANCE_ADJUST: '250.50' })).ok, true);
  // a mix: Short 1,001.40; Credit Sale -1,500, Advance +300, Other +150 leave +48.60: Manual 48 + Rounding 0.60 are POSITIVE
  const mix = splitCheck(-1001.4, '48', '0.60', partsOf({ CREDIT_SALE: '1500', ADVANCE: '300', OTHER_ADJUSTMENT: '150' }));
  assert.deepStrictEqual([mix.ok, mix.rest, mix.sign, mix.total], [true, 4860, 1, -100140]);
  assert.strictEqual(savedAsText('48', mix.rest / 100), 'Saved as 48.00 (Excess)');
  // mismatch: blocks Save and Submit with the server's message
  const short = splitCheck(-1000, '', '', partsOf({ CREDIT_SALE: '900' }));
  assert.deepStrictEqual([short.ok, short.unexplained, short.message], [false, -10000, 'Adjustments must explain the Excess/Short of -1,000.00. Still unexplained: -100.00.']);
  for (const forSubmit of [false, true]) assert.deepStrictEqual(issuesOf({ forSubmit, businessDate: '2026-12-01', outletId: 'o', revenueDocuments: 1, split: short }), [{ key: SPLIT_KEY, message: short.message }]);
  // the live note lists each part, the total, the Excess / Short and what is still unexplained
  const box = fs.readFileSync(new URL('../components/AdjustmentBox.jsx', import.meta.url), 'utf8');
  for (const text of ['check.lines.map', 'Total adjustments', 'Excess / Short (Total Collection − Gross Revenue)', 'Still unexplained']) assert.ok(box.includes(text), text);
  const entry = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  assert.match(entry, /explainPartsOf\(boxFields, \(layout\?\.layout\?\.collectionModes \|\| \[\]\)\.map\(\(m\) => m\.key\)/, 'only the template\'s fields count');
});
