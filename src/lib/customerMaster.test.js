import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  asOptions, customerOptions, glOptions, optionLabel, pickerChoices, describeValue, customerMappingRows, withCustomerMapping, customerRowEditMode, customerMappingsEqual,
  customerMappingChangeCount, filterCustomerRows, customerRowErrors, glRowErrors, adjustmentDraftOf, adjustmentChanged, adjustmentProblems, adjustmentPayload, LINK_TYPES, linkTypesOf,
  signedAmountProblem, signedAmountValue, signedAmountText, customerCodeProblem, customerNameProblem,
} from './customerMaster.js';
import { postingSaveProblem, postingTargetChanged, modeFormProblem, incompleteBannerText, postingTargetText, INCOMPLETE_MESSAGE, INCOMPLETE_BADGE, BOTH_MESSAGE } from './postingTarget.js';
import { entryIssues, ADJUSTMENT_FIELDS, FIELD_IDS } from './dsrEntry.js';
import { dsrAdjustments } from './dsrDetail.js';

const customers = customerOptions([
  { customerCode: 'C1', customerName: 'Alpha Foods', status: 'ACTIVE' },
  { customerCode: 'C2', customerName: 'Beta Hotels', status: 'ACTIVE' },
  { customerCode: 'C9', customerName: 'Old Customer', status: 'INACTIVE' },
]);

test('options from master records', () => {
  assert.deepEqual(customers[0], { code: 'C1', name: 'Alpha Foods', status: 'ACTIVE' });
  assert.deepEqual(glOptions([{ glCode: 'G1', glName: 'Cash' }]), [{ code: 'G1', name: 'Cash', status: 'ACTIVE' }]);
  assert.deepEqual(asOptions(null, 'a', 'b'), []);
  assert.strictEqual(optionLabel(customers[1]), 'C2 · Beta Hotels');
  assert.strictEqual(optionLabel(null), '');
});

test('picker (Outlet customer dropdown): active customers, searchable by code or name, current value first and kept even if inactive', () => {
  assert.deepEqual(pickerChoices(customers).map((c) => c.code), ['C1', 'C2'], 'inactive customers are not offered');
  assert.deepEqual(pickerChoices(customers, { query: 'beta' }).map((c) => c.code), ['C2']);
  assert.deepEqual(pickerChoices(customers, { query: 'c1' }).map((c) => c.code), ['C1']);
  const withInactive = pickerChoices(customers, { current: 'C9' });
  assert.deepEqual(withInactive.map((c) => [c.code, c.current, c.inactive]), [['C9', true, true], ['C1', false, false], ['C2', false, false]]);
  assert.deepEqual(pickerChoices(customers, { current: 'C2' })[0].code, 'C2');
});

test('describeValue: active, inactive, missing (an existing outlet code not in the master) and none', () => {
  assert.strictEqual(describeValue(customers, 'C1').state, 'ACTIVE');
  assert.strictEqual(describeValue(customers, 'C9').state, 'INACTIVE');
  assert.deepEqual(describeValue(customers, '2300092'), { code: '2300092', option: null, state: 'MISSING' });
  assert.strictEqual(describeValue(customers, '').state, 'NONE');
});

test('customer form checks match the schema', () => {
  assert.strictEqual(customerCodeProblem('ab-12_c'), null);
  assert.match(customerCodeProblem('ABCDEFGHIJK'), /at most 10/);
  assert.match(customerCodeProblem('BAD CODE'), /letters, digits/);
  assert.strictEqual(customerCodeProblem(''), null, 'blank is the required check\'s job');
  assert.strictEqual(customerNameProblem('Acme Foods Pvt Ltd'), null);
  assert.match(customerNameProblem('Line\nbreak'), /one line/);
});

const modes = [
  { collectionCode: 'CASH', collectionName: 'Cash', status: 'ACTIVE' },
  { collectionCode: 'UPI', collectionName: 'UPI', status: 'ACTIVE' },
  { collectionCode: 'OLD', collectionName: 'Old mode', status: 'INACTIVE' },
  { collectionCode: 'GONE', collectionName: 'Gone mode', status: 'INACTIVE' },
];

test('revenue head customer mapping rows: active modes, then inactive modes still mapped; inactive / missing customers flagged', () => {
  const rows = customerMappingRows(modes, customers, [{ collectionCode: 'UPI', customerCode: 'C9' }, { collectionCode: 'OLD', customerCode: 'C1' }, { collectionCode: 'CASH', customerCode: 'NOPE' }]);
  assert.deepEqual(rows.map((r) => r.collectionCode), ['CASH', 'UPI', 'OLD'], 'GONE is not mapped and inactive, so not listed');
  assert.deepEqual(rows.map((r) => [r.mapped, r.customerInactive]), [[true, true], [true, true], [true, false]]);
  assert.strictEqual(rows[2].customer.name, 'Alpha Foods');
});

test('revenue head customer mappings: change, clear, compare, count, filter', () => {
  const start = [{ collectionCode: 'CASH', customerCode: 'C1' }];
  const next = withCustomerMapping(start, 'UPI', 'C1');
  assert.deepEqual(next, [{ collectionCode: 'CASH', customerCode: 'C1' }, { collectionCode: 'UPI', customerCode: 'C1' }], 'one customer may serve several modes');
  assert.deepEqual(withCustomerMapping(next, 'CASH', ''), [{ collectionCode: 'UPI', customerCode: 'C1' }]);
  assert.ok(customerMappingsEqual(next, [...next].reverse()));
  assert.ok(!customerMappingsEqual(next, start));
  assert.strictEqual(customerMappingChangeCount(next, start), 1);
  assert.strictEqual(customerMappingChangeCount(undefined, undefined), 0);
  const rows = customerMappingRows(modes, customers, next);
  assert.deepEqual(filterCustomerRows(rows, 'alpha').map((r) => r.collectionCode), ['CASH', 'UPI']);
  assert.deepEqual(filterCustomerRows(rows, 'upi').map((r) => r.collectionCode), ['UPI']);
});

test('server row errors are split between the GL tab and the customer tab (independent mappings)', () => {
  const errors = [{ collectionCode: 'CASH', message: 'gl problem' }, { collectionCode: 'UPI', message: 'customer problem', kind: 'customer' }];
  assert.deepEqual(customerRowErrors(errors), { UPI: 'customer problem' });
  assert.deepEqual(glRowErrors(errors), [{ collectionCode: 'CASH', message: 'gl problem' }]);
  assert.deepEqual(customerRowErrors('x'), {});
});

test('Excess / Short, Rounding Off and Tips mapping: Post to outlet customer, a GL or a customer (never both); only Tips may be Not set', () => {
  const gls = glOptions([{ glCode: 'G1', glName: 'Excess', status: 'ACTIVE' }, { glCode: 'G2', glName: 'Other', status: 'ACTIVE' }, { glCode: 'G9', glName: 'Old', status: 'INACTIVE' }]);
  const opts = { gls, customers };
  assert.deepEqual(LINK_TYPES.map((t) => t.value), ['GL', 'CUSTOMER', 'NONE']);
  assert.deepEqual(linkTypesOf({ glOnly: true }).map((t) => t.value), ['GL', 'NONE'], 'Tips: never a customer');
  assert.deepEqual(linkTypesOf({}).map((t) => t.value), ['GL', 'CUSTOMER'], 'Excess / Short, Rounding Off: no Not set choice');
  // drafts from the server
  assert.deepEqual(adjustmentDraftOf({}), { postToOutletCustomer: false, linkType: '', glCode: '', customerCode: '' }, 'not mapped yet: no type chosen');
  assert.deepEqual(adjustmentDraftOf({ linkType: 'GL', glCode: 'G1' }), { postToOutletCustomer: false, linkType: 'GL', glCode: 'G1', customerCode: '' });
  assert.strictEqual(adjustmentDraftOf({ customerCode: 'C1' }).linkType, 'CUSTOMER');
  assert.strictEqual(adjustmentDraftOf({ linkType: null, updatedAt: '2026-12-15' }).linkType, '', 'an old mapping saved without a link: no type chosen');
  assert.strictEqual(adjustmentDraftOf({ glOnly: true, linkType: null, updatedAt: '2026-12-15' }).linkType, 'NONE', 'Tips saved without a GL');
  assert.strictEqual(adjustmentDraftOf({ postToOutletCustomer: true, linkType: 'OUTLET' }).postToOutletCustomer, true);
  // only the chosen link is ever sent: never both; ticked or Not set sends neither
  assert.deepEqual(adjustmentPayload({ linkType: 'GL', glCode: 'G1', customerCode: 'C1' }), { postToOutletCustomer: false, glCode: 'G1', customerCode: '' });
  assert.deepEqual(adjustmentPayload({ linkType: 'CUSTOMER', glCode: 'G1', customerCode: 'C1' }), { postToOutletCustomer: false, glCode: '', customerCode: 'C1' });
  assert.deepEqual(adjustmentPayload({ linkType: 'NONE', glCode: 'G1' }), { postToOutletCustomer: false, glCode: '', customerCode: '' });
  assert.deepEqual(adjustmentPayload({ postToOutletCustomer: true, linkType: 'GL', glCode: 'G1' }), { postToOutletCustomer: true, glCode: '', customerCode: '' });
  // nothing set is refused before sending (Tips excepted); ticked is fine
  assert.deepEqual(adjustmentProblems({ linkType: '' }, {}, opts), [{ field: 'linkType', message: INCOMPLETE_MESSAGE }]);
  assert.deepEqual(adjustmentProblems({ linkType: 'NONE' }, {}, opts), [{ field: 'linkType', message: INCOMPLETE_MESSAGE }]);
  assert.deepEqual(adjustmentProblems({ linkType: 'NONE' }, { glOnly: true }, opts), [], 'Tips may stay Not set');
  assert.deepEqual(adjustmentProblems({ postToOutletCustomer: true, linkType: '' }, {}, opts), []);
  assert.deepEqual(adjustmentProblems({ linkType: 'GL', glCode: '' }, {}, opts).map((p) => p.field), ['glCode']);
  assert.deepEqual(adjustmentProblems({ linkType: 'CUSTOMER', customerCode: '' }, {}, opts).map((p) => p.field), ['customerCode']);
  // valid choices; an inactive or unknown new value is refused; an unchanged inactive one is kept
  assert.deepEqual(adjustmentProblems({ linkType: 'GL', glCode: 'G1' }, {}, opts), []);
  assert.deepEqual(adjustmentProblems({ linkType: 'CUSTOMER', customerCode: 'C2' }, {}, opts), []);
  assert.match(adjustmentProblems({ linkType: 'GL', glCode: 'G9' }, {}, opts)[0].message, /inactive/);
  assert.match(adjustmentProblems({ linkType: 'CUSTOMER', customerCode: 'NOPE' }, {}, opts)[0].message, /does not exist/);
  assert.deepEqual(adjustmentProblems({ linkType: 'GL', glCode: 'G9' }, { glCode: 'G9' }, opts), []);
  // change detection compares what would be sent
  const saved = { linkType: 'GL', glCode: 'G1', customerCode: '' };
  assert.ok(!adjustmentChanged({ linkType: 'GL', glCode: 'G1', customerCode: 'C1' }, saved), 'a customer picked and then abandoned is not a change');
  assert.ok(adjustmentChanged({ linkType: 'CUSTOMER', glCode: 'G1', customerCode: 'C1' }, saved), 'switching to a customer is');
  assert.ok(adjustmentChanged({ linkType: 'GL', glCode: 'G2' }, saved));
  assert.ok(adjustmentChanged({ postToOutletCustomer: true, linkType: 'GL', glCode: 'G1' }, saved), 'ticking is a change');
  assert.ok(!adjustmentChanged({ postToOutletCustomer: true, linkType: '' }, { postToOutletCustomer: true }), 'an unconfigured Excess / Short reads as ticked');
});

test('Collection Master "Post to outlet customer": save rule on the form, ticked hides GL / Customer; list column and text', () => {
  assert.strictEqual(postingSaveProblem({ glCode: 'G1', customerCode: 'C1' }), 'Fill either Customer or GL, not both');
  assert.strictEqual(postingSaveProblem({ glCode: 'G1', customerCode: 'C1', postToOutletCustomer: true }), null);
  for (const row of [{ postToOutletCustomer: true }, { glCode: 'G1' }, { customerCode: 'C1' }, { glCode: '  ', customerCode: 'C1' }]) assert.strictEqual(postingSaveProblem(row), null);
  for (const row of [{}, { postToOutletCustomer: false, glCode: ' ', customerCode: '' }]) assert.strictEqual(postingSaveProblem(row), "Tick 'Post to outlet customer' or fill Customer or GL.");
  assert.deepEqual([{ postToOutletCustomer: true, glCode: 'G1' }, { glCode: 'G1' }, { customerCode: 'C1' }, {}, { glCode: 'G', customerCode: 'C' }].map(postingTargetText),
    ['Outlet customer', 'GL', 'Customer', 'Not set', 'GL and customer: fix']);
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  const config = page.slice(page.indexOf("  'collection-modes': {"), page.indexOf("  customers: {"));
  assert.match(config, /name: 'postToOutletCustomer', label: 'Post to outlet customer', type: 'checkbox'/);
  assert.strictEqual((config.match(/hiddenWhen: \(d\) => d\.postToOutletCustomer === true/g) || []).length, 2, 'GL and Customer are hidden when ticked');
  assert.match(config, /formCheck: \(d, record\) => modeFormProblem\(d, record\),/);
  assert.match(page, /config\.formCheck\?\.\(formData, editingRecord\)/, 'the check knows the row being edited');
  assert.match(config, /serverMatch: \/\^Post to outlet customer\|\^Tick 'Post to outlet customer'\//, "the server's message goes next to the checkbox");
  assert.match(page, /header: 'Post to outlet customer'/);
  assert.match(page, /validateFields\(formFields\.filter\(\(f\) => !f\.hiddenWhen\?\.\(formData\)\), formData\)/);
});

test('Collection Master save rule: a new mode, or one whose tick / GL / Customer changes, needs one of them; an old empty mode can still be renamed or (de)activated', () => {
  // new modes
  assert.deepEqual(modeFormProblem({ collectionName: 'X' }, null), { field: 'postToOutletCustomer', message: INCOMPLETE_MESSAGE }, 'nothing set: refused');
  for (const d of [{ postToOutletCustomer: true }, { customerCode: 'C1' }, { glCode: 'G1' }]) assert.strictEqual(modeFormProblem(d, null), null, JSON.stringify(d));
  assert.deepEqual(modeFormProblem({ glCode: 'G1', customerCode: 'C1' }, null), { field: 'customerCode', message: BOTH_MESSAGE });
  // an old mode with nothing set: name / status edits are not refused; changing the tick, GL or customer is checked
  const old = { collectionName: 'Old', postToOutletCustomer: false, glCode: '', customerCode: '', status: 'ACTIVE' };
  assert.strictEqual(postingTargetChanged({ ...old, collectionName: 'Renamed' }, old), false);
  assert.strictEqual(modeFormProblem({ ...old, collectionName: 'Renamed', status: 'INACTIVE' }, old), null);
  assert.strictEqual(modeFormProblem({ ...old, glCode: 'G1' }, old), null, 'filled: fine');
  assert.deepEqual(modeFormProblem({ ...old, glCode: 'G1', customerCode: 'C1' }, old), { field: 'customerCode', message: BOTH_MESSAGE });
  const oldBoth = { ...old, glCode: 'G1', customerCode: 'C1' };
  assert.deepEqual(modeFormProblem({ ...oldBoth, collectionName: 'Renamed' }, oldBoth), { field: 'customerCode', message: BOTH_MESSAGE }, 'an old row with both: still refused until one is removed');
  // a filled mode emptied, or unticked with nothing set: refused
  assert.deepEqual(modeFormProblem({ ...old, glCode: '' }, { ...old, glCode: 'G1' }), { field: 'postToOutletCustomer', message: INCOMPLETE_MESSAGE });
  assert.deepEqual(modeFormProblem({ ...old, postToOutletCustomer: false }, { ...old, postToOutletCustomer: true }), { field: 'postToOutletCustomer', message: INCOMPLETE_MESSAGE });
  // codes compare as the server stores them (trimmed, upper case); a ticked row ignores GL / Customer
  assert.strictEqual(postingTargetChanged({ ...old, glCode: ' g1 ' }, { ...old, glCode: 'G1' }), false);
  assert.strictEqual(postingTargetChanged({ postToOutletCustomer: true, glCode: 'G1' }, { postToOutletCustomer: true }), false);
  // the banner
  assert.strictEqual(incompleteBannerText(1), '1 mode is incomplete');
  assert.strictEqual(incompleteBannerText(22), '22 modes are incomplete');
});

test('incomplete rows: red badge on the Collection Master list and the adjustment cards, a banner with the count, and a "Show incomplete only" filter', () => {
  assert.strictEqual(INCOMPLETE_BADGE, 'Incomplete — set tick, Customer or GL');
  const badge = fs.readFileSync(new URL('../components/IncompleteBadge.jsx', import.meta.url), 'utf8');
  assert.match(badge, /border-rose-300 bg-rose-50[^`]*text-rose-800/, 'red');
  assert.match(badge, /<AlertCircle[^>]*\/> \{INCOMPLETE_BADGE\}/, 'icon and words, not colour only');
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /\{r\.incomplete === true && <div className="mt-1"><IncompleteBadge \/><\/div>\}/, 'the badge comes from the server and goes once the row is filled');
  assert.match(page, /const incompleteFilter = type === 'collection-modes' && incompleteOnly \? \{ incomplete: 'true' \} : \{\};/);
  assert.match(page, /usePagedList\(`\/\$\{type\}`, \{ limit: MASTER_PAGE_SIZES\[0\], baseParams: incompleteFilter \}\)/);
  assert.match(page, /Number\(list\.extra\.incompleteCount\) \|\| 0/);
  assert.match(page, /\{incompleteCount > 0 && \(\s*<Notice tone="warning" title=\{incompleteBannerText\(incompleteCount\)\}>/, 'the banner, only when some are incomplete');
  assert.match(page, /checked=\{incompleteOnly\} onChange=\{\(e\) => setIncompleteOnly\(e\.target\.checked\)\} \/>\s*Show incomplete only/);
  assert.match(page, /const clearFilters = \(\) => \{ list\.setSearch\(''\); list\.setStatus\(''\); setIncompleteOnly\(false\); \};/);
  assert.match(page, /filters=\{\{ search: list\.search, status: list\.status, sort: list\.sort, \.\.\.incompleteFilter \}\}/, 'the export follows the filter');
  const card = fs.readFileSync(new URL('../components/AdjustmentMappings.jsx', import.meta.url), 'utf8');
  assert.match(card, /\{mapping\.incomplete === true && <IncompleteBadge \/>\}/);
  assert.doesNotMatch(card, /\{problemOf\('linkType'\)\}\./, 'no double full stop after the message');
});

test('manual amounts: positive, zero, negative and decimals; validation; values sent; text on reopen', () => {
  for (const ok of ['', '0', '12', '-12.5', '+3.75', '.5', '-0.01', '1000000000000']) assert.strictEqual(signedAmountProblem(ok, 'Rounding Off'), null, ok);
  assert.match(signedAmountProblem('abc', 'Rounding Off'), /^Rounding Off: enter a number/);
  assert.match(signedAmountProblem('1.234', 'X'), /2 decimal/);
  assert.match(signedAmountProblem('2000000000000', 'X'), /too large/);
  assert.strictEqual(signedAmountValue(''), 0);
  assert.strictEqual(signedAmountValue('-12.5'), -12.5);
  assert.strictEqual(signedAmountValue('0.1'), 0.1);
  assert.ok(Object.is(signedAmountValue('-0'), 0), 'never -0');
  assert.strictEqual(signedAmountText(0), '');
  assert.strictEqual(signedAmountText(-3.25), '-3.25');
  assert.strictEqual(signedAmountText(undefined), '');
});

test('DSR entry: the four adjustments are fields with ids and are validated like the other fields', () => {
  assert.deepEqual(ADJUSTMENT_FIELDS.map((a) => [a.key, a.flag, a.sign]), [
    ['manualExcessAmount', 'showManualExcess', 1], ['manualShortAmount', 'showManualShort', -1], ['roundingOffPlusAmount', 'showRoundingOffPlus', 1], ['roundingOffMinusAmount', 'showRoundingOffMinus', -1],
  ]);
  assert.deepEqual(ADJUSTMENT_FIELDS.map((a) => FIELD_IDS[a.key]), ['mea', 'msa', 'rop', 'rom']);
  const issues = entryIssues({ businessDate: '2026-06-01', outletId: 'o1', adjustments: [{ key: 'manualShortAmount', label: 'Manual Short', value: '1.239' }, { key: 'roundingOffPlusAmount', label: 'Rounding Off (+)', value: '-0.5' }] });
  assert.deepEqual(issues.map((i) => [i.key, i.message]), [
    ['manualShortAmount', 'Manual Short: use at most 2 decimal places.'],
    ['roundingOffPlusAmount', 'Rounding Off (+): enter the amount without a minus sign. The sign is fixed by the field.'],
  ]);
  assert.deepEqual(entryIssues({ businessDate: '2026-06-01', outletId: 'o1' }), [], 'no adjustments shown: nothing new to check');
});

test('DSR views show the adjustments by name: those the template turns on, and any saved non-zero amount; a DSR saved before the four fields is read from its signed values', () => {
  assert.deepEqual(dsrAdjustments({ templateSnapshot: { layout: { showExcessShort: true } }, excessShortAmount: -4 }),
    [{ key: 'manualExcessAmount', label: 'Manual Excess', value: 0 }, { key: 'manualShortAmount', label: 'Manual Short', value: 4 }]);
  assert.deepEqual(dsrAdjustments({ templateSnapshot: { layout: {} }, roundingOffAmount: 0.3 }).map((a) => [a.key, a.value]), [['roundingOffPlusAmount', 0.3]]);
  assert.deepEqual(dsrAdjustments({ templateSnapshot: { layout: { showManualShort: true } }, manualShortAmount: 1000, roundingOffMinusAmount: 0.4 }).map((a) => [a.label, a.value]),
    [['Manual Short', 1000], ['Rounding Off (−)', 0.4]]);
  assert.deepEqual(dsrAdjustments({ templateSnapshot: { layout: { showTips: true } } }), [], 'old DSR: no flags, no amounts');
  assert.deepEqual(dsrAdjustments({}), []);
  assert.deepEqual(dsrAdjustments({ templateSnapshot: { layout: { showExcessShort: true, showRoundingOff: true } } }).map((a) => a.value), [0, 0, 0, 0]);
});

test('wiring: Customer Master page, Outlet customer picker, collection mode mappings, revenue head customer tab, template flags, reports', () => {
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /customers: \{\s+title: 'Customer Master'/);
  assert.match(page, /name: 'customerCode', label: 'Customer', type: 'picker', options: 'customers'/, 'outlet customer is a dropdown, stored in customerCode');
  assert.match(page, /name: 'glCode', label: 'GL account', type: 'picker', options: 'gls'/);
  assert.match(page, /type: 'collection-customer'/);
  assert.match(page, /\{type === 'collection-modes' && <AdjustmentMappings \/>\}/, 'Excess / Short and Rounding Off are mapped in the Collection Master');
  assert.doesNotMatch(page, /type === 'customers' && <AdjustmentMappings/, 'not in the Customer Master');
  const tm = fs.readFileSync(new URL('../pages/admin/TemplateManager.jsx', import.meta.url), 'utf8');
  assert.match(tm, /layout: \{ revenueHeads: \[\], taxColumns: \[\], collectionModes: \[\], \.\.\.layoutSwitchesOf\(\{\}\) \}/, 'off by default');
  const app = fs.readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="\/admin\/customers" element=\{master\('customers', 'CUSTOMER_READ'\)\}/);
  const reports = fs.readFileSync(new URL('../pages/reports/ReportsPage.jsx', import.meta.url), 'utf8');
  assert.match(reports, /ADJUSTMENT_BOX\.fields\.filter\(\(f\) => f\.kind === 'manual'\)\.map\(\(f\) => \(\{ header: f\.label/, 'the four fields by name');
  const entry = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  assert.ok(entry.indexOf('id="sec-collection"') < entry.indexOf('id="sec-adjustments"'), 'the adjustments box comes right after Collection');
  assert.ok(entry.indexOf('id="sec-adjustments"') < entry.indexOf('id="sec-docs"'));
});

test('revenue head customer tab: an inactive mode\'s customer can only be cleared (and the clear undone), never changed', () => {
  const saved = [{ collectionCode: 'OLD', customerCode: 'C1' }];
  // what is on the form now: OLD still holds C1
  let rows = customerMappingRows(modes, customers, saved, saved);
  const byCode = (code) => rows.find((r) => r.collectionCode === code);
  assert.strictEqual(customerRowEditMode(byCode('CASH')), 'PICK', 'an active mode can be chosen, changed or cleared');
  assert.strictEqual(customerRowEditMode(byCode('OLD')), 'CLEAR_ONLY', 'an inactive mode with a customer: read-only, clear only');
  assert.strictEqual(byCode('GONE'), undefined, 'an inactive mode with no customer is not listed');
  // after Clear: the row stays listed, cleared, and can be restored to the same stored customer
  rows = customerMappingRows(modes, customers, [], saved);
  assert.strictEqual(customerRowEditMode(byCode('OLD')), 'CLEARED');
  assert.strictEqual(byCode('OLD').savedCustomerCode, 'C1');
  assert.deepStrictEqual(withCustomerMapping([], 'OLD', byCode('OLD').savedCustomerCode), saved, 'undo restores exactly the stored customer');
  // on a new head (nothing saved) a cleared inactive row is simply gone
  assert.strictEqual(customerMappingRows(modes, customers, [], []).some((r) => r.collectionCode === 'OLD'), false);
  assert.strictEqual(customerRowEditMode({ status: 'INACTIVE', mapped: false }), 'NONE');
  // the tab renders a picker only for PICK rows; inactive rows get Clear / Undo, no picker
  const tab = fs.readFileSync(new URL('../components/CollectionCustomerMapping.jsx', import.meta.url), 'utf8');
  assert.match(tab, /\{mode === 'PICK' && \(\s*<CodePicker/);
  assert.match(tab, /\{mode === 'CLEAR_ONLY' && \(/);
  assert.match(tab, /\{mode === 'CLEARED' && \(/);
  assert.strictEqual((tab.match(/<CodePicker/g) || []).length, 1, 'one picker, for active modes only');
});

test('manual amounts: invalid text is an error, never a silent 0; negatives and 2 decimals still work', () => {
  for (const bad of ['abc', '12abc', '1,000', '--1', '-', '.', '+', '1e3', '12.5.1', '١٢']) {
    assert.match(signedAmountProblem(bad, 'Manual Excess / Short') || '', /^Manual Excess \/ Short: enter a number/, bad);
  }
  for (const good of ['-12.5', '0', '-0.01', '250.50', ' 7 ']) assert.strictEqual(signedAmountProblem(good, 'X'), null, good);
  assert.match(signedAmountProblem('-1.234', 'X'), /2 decimal/);
  // the form refuses to save while the text is invalid (the issue blocks the save, and its message names the field)
  const issues = entryIssues({ businessDate: '2026-06-01', outletId: 'o1', adjustments: [{ key: 'manualExcessAmount', label: 'Manual Excess', value: 'abc' }] });
  assert.deepStrictEqual(issues.map((i) => [i.key, i.message]), [['manualExcessAmount', 'Manual Excess: enter a number, for example 12.50.']]);
  // the signed input is a text box that keeps what was typed (a number input would hand the page '' for invalid text); other amounts are unchanged
  const input = fs.readFileSync(new URL('../components/AmountInput.jsx', import.meta.url), 'utf8');
  assert.match(input, /signed \? \(\s*<input\s+id=\{id\}\s+type="text"/);
  assert.match(input, /\) : \(\s*<input\s+id=\{id\}\s+type="number"\s+inputMode="decimal"\s+min="0"/);
  const entry = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  assert.match(entry, /const live = unsignedAdjustmentProblem\(boxValueOf\(f\), f\.label\);/, 'the error shows while typing, not only on Save');
  // The summary shows totals only: the manual adjustments (and their live error) are in the Excess / Short & Adjustments box alone.
  const summary = entry.slice(entry.indexOf('aria-label="DSR summary"'));
  assert.doesNotMatch(summary, /shownAdjustments|Manual adjustments are recorded separately|>Invalid</);
});

test('Customer Master subtitle describes only the Customer Master', () => {
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  const config = page.slice(page.indexOf("  customers: {"), page.indexOf("  outlets: {"));
  assert.match(config, /subtitle: 'SAP customers \(code and name\)\. Outlets, collection modes and revenue head collection mappings select their customer from this list\.'/);
  assert.doesNotMatch(config, /Excess|Rounding|adjust/i);
});


test('Excess / Short and Rounding Off card keeps an unsaved choice when the same mapping is loaded again', () => {
  // React StrictMode (development) loads the mappings twice on mount; a reload with unchanged data must not reset a choice already made on the card.
  const card = fs.readFileSync(new URL('../components/AdjustmentMappings.jsx', import.meta.url), 'utf8');
  assert.match(card, /setDraft\(adjustmentDraftOf\(mapping\)\);[^\n]*\}, \[mapping\.updatedAt, mapping\.glCode, mapping\.customerCode, mapping\.postToOutletCustomer\]\);/);
  assert.doesNotMatch(card, /\}, \[mapping\]\);/, 'not reset on every new mapping object');
});
