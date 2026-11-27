import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import {
  collectionCodeProblem, collectionNameProblem, fmtRate, buildLookup, lookupLabel, refOptionText, uniqueByCode, validateFields, emptyKind, dependencyLine, shortList, STATUS_SEGMENTS, statusPermission, itemCodeProblem, itemNameProblem,
} from './masterView.js';

test('a label inside a sentence keeps GL in capitals', async () => {
  const { labelInSentence } = await import('./masterView.js');
  assert.strictEqual(labelInSentence('Item revenue GL'), 'item revenue GL');
  assert.strictEqual(labelInSentence('GL account'), 'GL account');
  assert.strictEqual(labelInSentence('Tax code'), 'tax code');
  assert.strictEqual(labelInSentence('Global'), 'global', 'only the word GL');
  assert.strictEqual(labelInSentence(), '');
});

test('statusPermission: the older masters toggle status with *_DELETE, Item Master with ITEM_MASTER_STATUS_UPDATE', () => {
  assert.equal(statusPermission('revenue-heads', 'REVENUE_HEAD'), 'REVENUE_HEAD_DELETE');
  assert.equal(statusPermission('outlets', 'OUTLET'), 'OUTLET_DELETE');
  assert.equal(statusPermission('item-masters', 'ITEM_MASTER'), 'ITEM_MASTER_STATUS_UPDATE');
});

test('Item Master form checks: required, whitespace-only and length', () => {
  const fields = [
    { name: 'itemCode', label: 'Item code', maxLength: 10, required: true },
    { name: 'itemName', label: 'Item name', maxLength: 50, required: true },
  ];
  assert.deepEqual(validateFields(fields, { itemCode: '', itemName: '   ' }), { itemCode: 'Item code is required.', itemName: 'Item name is required.' });
  assert.deepEqual(validateFields(fields, { itemCode: 'ABCDEFGHIJK', itemName: 'x'.repeat(51) }), {
    itemCode: 'Item code can have at most 10 characters.', itemName: 'Item name can have at most 50 characters.',
  });
  assert.deepEqual(validateFields(fields, { itemCode: 'I1FOOD', itemName: 'FOOD' }), {});
});

test('fmtRate formats without changing the stored value', () => {
  assert.equal(fmtRate(18), '18%');
  assert.equal(fmtRate(0), '0%');
  assert.equal(fmtRate('2.5'), '2.5%');
  assert.equal(fmtRate(12.125), '12.13%');
  assert.equal(fmtRate(null), '—');
  assert.equal(fmtRate('abc'), '—');
});

test('lookup shows a name only when the code is unambiguous', () => {
  const map = buildLookup([
    { code: 'L1', name: 'Terminal 1', status: 'ACTIVE' },
    { code: '6216', name: 'Bikaji', status: 'ACTIVE' },
    { code: '6216', name: 'Falafel', status: 'INACTIVE' },
    { code: 'L2', name: '', status: 'INACTIVE' },
  ], 'code', 'name');
  assert.deepEqual(lookupLabel(map, 'L1'), { code: 'L1', name: 'Terminal 1', others: 0 });
  assert.deepEqual(lookupLabel(map, '6216'), { code: '6216', name: '', others: 2 });
  assert.deepEqual(lookupLabel(map, 'L2'), { code: 'L2', name: '', others: 0 });
  assert.deepEqual(lookupLabel(map, 'NOPE'), { code: 'NOPE', name: '', others: 0 });
  assert.equal(map.get('6216').active, true);
});

test('refOptionText keeps the stored code visible', () => {
  assert.equal(refOptionText({ glCode: '400100', glName: 'Food sales' }, { valueKey: 'glCode', labelKey: 'glName' }), 'Food sales — 400100');
  assert.equal(refOptionText({ glCode: '400100' }, { valueKey: 'glCode', labelKey: 'glName' }), '400100');
  assert.equal(refOptionText({ taxCode: 'G5', taxPercentage: 5 }, { valueKey: 'taxCode', format: (o) => fmtRate(o.taxPercentage) }), '5% — G5');
  assert.equal(refOptionText({ c: '6216', n: 'Bikaji', _sameCode: 2 }, { valueKey: 'c', labelKey: 'n' }), 'Bikaji — 6216 (+2 more names with this code)');
});

test('uniqueByCode keeps the first row of each code and counts the rest', () => {
  const out = uniqueByCode([{ c: 'A', n: 1 }, { c: 'B', n: 2 }, { c: 'A', n: 3 }], 'c');
  assert.deepEqual(out.map((o) => [o.c, o.n, o._sameCode]), [['A', 1, 1], ['B', 2, 0]]);
});

test('validateFields mirrors required / length / range rules', () => {
  const fields = [
    { name: 'code', label: 'Code', required: true, maxLength: 4 },
    { name: 'rate', label: 'Rate', type: 'number', required: true, min: 0, max: 100 },
    { name: 'note', label: 'Note', maxLength: 3 },
  ];
  assert.deepEqual(validateFields(fields, { code: '  ', rate: '' }), { code: 'Code is required.', rate: 'Rate is required.' });
  assert.deepEqual(validateFields(fields, { code: 'ABCDE', rate: '101', note: 'abcd' }), {
    code: 'Code can have at most 4 characters.', rate: 'Rate cannot be more than 100.', note: 'Note can have at most 3 characters.',
  });
  assert.deepEqual(validateFields(fields, { code: 'AB', rate: '-1' }), { rate: 'Rate cannot be less than 0.' });
  assert.deepEqual(validateFields(fields, { code: 'AB', rate: 'x' }), { rate: 'Rate must be a number.' });
  assert.deepEqual(validateFields(fields, { code: 'AB', rate: 0 }), {});
});

test('emptyKind distinguishes "nothing yet" from "nothing matches"', () => {
  assert.equal(emptyKind({}), 'none');
  assert.equal(emptyKind({ search: '  ' }), 'none');
  assert.equal(emptyKind({ search: 'x' }), 'filtered');
  assert.equal(emptyKind({ status: 'INACTIVE' }), 'filtered');
});

test('dependencyLine and shortList', () => {
  assert.equal(dependencyLine({ label: 'Active outlets', count: 3, sample: ['A', 'B'], effect: 'Change them first' }), 'Active outlets: 3 (A, B, …) — Change them first.');
  assert.equal(dependencyLine({ label: 'DSRs', count: 2, sample: [], effect: 'Kept' }), 'DSRs: 2 — Kept.');
  assert.equal(shortList(['A', 'B']), 'A, B');
  assert.equal(shortList(['A', 'B', 'C', 'D']), 'A, B +2 more');
  assert.equal(STATUS_SEGMENTS[0].value, '');
});

test('matchServerError routes a server message to its field', async () => {
  const { matchServerError } = await import('./masterView.js');
  const fields = [
    { name: 'outletCode', serverMatch: /^Outlet Code \[|same outlet code/i },
    { name: 'wbs', serverMatch: /\bWBS\b/ },
    { name: 'locationCode', serverMatch: /^Location Code \[/ },
  ];
  assert.equal(matchServerError('Location Code [X1] does not exist or is inactive', fields), 'locationCode');
  assert.equal(matchServerError('WBS cannot be changed once DSRs exist for this outlet', fields), 'wbs');
  assert.equal(matchServerError('Outlet Code [A] with WBS [B] already exists (Cafe)', fields), 'outletCode');
  assert.equal(matchServerError('The server had a problem', fields), null);
});

// The backend rules themselves (no database: the schema is only loaded, and validateSync never connects).
const backend = createRequire(import.meta.url);
const ItemMaster = backend('../../../backend/src/models/ItemMaster.js');
const { masterStatusPermission } = backend('../../../backend/src/config/permissions.js');
const serverErrors = (doc) => {
  const err = new ItemMaster(doc).validateSync();
  return err ? Object.keys(err.errors) : [];
};
const ch = (cp) => String.fromCodePoint(cp);

test('statusPermission matches the backend mapping for every master (the 7 older masters keep *_DELETE)', () => {
  const masters = [['locations', 'LOCATION'], ['brands', 'BRAND'], ['business-areas', 'BUSINESS_AREA'], ['gl-masters', 'GL'], ['tax-codes', 'TAX_CODE'],
    ['revenue-heads', 'REVENUE_HEAD'], ['outlets', 'OUTLET'], ['item-masters', 'ITEM_MASTER']];
  for (const [type, prefix] of masters) assert.equal(statusPermission(type, prefix), masterStatusPermission(type, prefix), type);
});

test('Item Code: the form accepts and refuses exactly what the server accepts and refuses', () => {
  const samples = ['I1FOOD', 'i1food', '  I10DSR ', 'A-B_C', '0123456789', '0123456789A', 'I 2', 'I2$', 'I2.5', 'Café', 'ß', 'ßßßßßß',
    'ı1', 'X/Y', 'X' + ch(0x09) + 'Y', 'ÄB', '1234567890' + ch(0x20)];
  for (const code of samples) {
    const client = itemCodeProblem(code) === null;
    const server = !serverErrors({ itemCode: code, itemName: 'Valid' }).includes('itemCode');
    assert.equal(client, server, `${JSON.stringify(code)}: client ${client ? 'accepts' : 'refuses'}, server ${server ? 'accepts' : 'refuses'}`);
  }
  // the bug: before the fix the form sent codes the server always refuses
  for (const code of ['I 2', 'I2$', 'X/Y']) assert.equal(itemCodeProblem(code), 'Item code may contain only letters, digits, hyphens and underscores.');
  assert.equal(itemCodeProblem('ßßßßßß'), 'Item code can have at most 10 characters.', 'length counts the upper-cased code, as on the server');
});

test('Item Name: control characters are refused, legitimate business names are kept, on both sides alike', () => {
  const refused = [ch(0x0A), ch(0x09), ch(0x0D), ch(0x00), ch(0x07), ch(0x7F), ch(0x85), ch(0x9F), ch(0x2028), ch(0x2029), ch(0x202E), ch(0x2066), ch(0x2069)]
    .map((c) => `Food${c}Items`);
  const kept = ['OUTDOOR/DELIVERY-SWIGGY RJ', 'PACKING/CONTAINER CHARGES', 'WATER BOX ( MWB )', 'NF/OTH INCOME/REC SE', 'Food & Beverages',
    "Chef's Special – Café", 'Item, No. 5 (50%) + GST', 'खाना पैक', `क्${ch(0x200D)}ष Special`, `நன்றி${ch(0x200C)} test`, `Name${ch(0x200F)} RTL mark`,
    `${ch(0x0A)}${ch(0x09)}Snacks${ch(0x09)}${ch(0x0A)}`];
  for (const name of refused) {
    assert.equal(itemNameProblem(name), 'Item name cannot contain line breaks, tabs or other invisible control characters.', JSON.stringify(name));
    assert.ok(serverErrors({ itemCode: 'I1', itemName: name }).includes('itemName'), `server refuses ${JSON.stringify(name)}`);
  }
  for (const name of kept) {
    assert.equal(itemNameProblem(name), null, JSON.stringify(name));
    assert.deepEqual(serverErrors({ itemCode: 'I1', itemName: name }), [], `server keeps ${JSON.stringify(name)}`);
  }
});

test('validateFields runs a field check after required / length, and the Item Master form uses the Item checks', () => {
  const fields = [
    { name: 'itemCode', label: 'Item code', maxLength: 10, required: true, check: itemCodeProblem },
    { name: 'itemName', label: 'Item name', maxLength: 50, required: true, check: itemNameProblem },
  ];
  assert.deepEqual(validateFields(fields, { itemCode: 'I 2', itemName: `A${ch(0x0A)}B` }), {
    itemCode: 'Item code may contain only letters, digits, hyphens and underscores.',
    itemName: 'Item name cannot contain line breaks, tabs or other invisible control characters.',
  });
  assert.deepEqual(validateFields(fields, { itemCode: '', itemName: '' }), { itemCode: 'Item code is required.', itemName: 'Item name is required.' }, 'required wins');
  assert.deepEqual(validateFields(fields, { itemCode: 'i1food', itemName: 'Food' }), {});
  // fields without a check behave exactly as before
  assert.deepEqual(validateFields([{ name: 'brandCode', label: 'Brand code', maxLength: 10, required: true }], { brandCode: 'B 1$' }), {});
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /name: 'itemCode'[^\n]*check: itemCodeProblem/);
  assert.match(page, /name: 'itemName'[^\n]*check: itemNameProblem/);
});

test('every master on the Master page has list columns and a permission prefix (a master without them shows a table with no code or name)', () => {
  const source = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  const configured = [...source.slice(source.indexOf('const masterConfigs'), source.indexOf('PERMISSION_PREFIX')).matchAll(/^ {2}'?([a-z-]+)'?: \{$/gm)].map((m) => m[1]);
  assert.ok(configured.includes('collection-modes') && configured.includes('item-masters') && configured.length >= 8, configured.join());
  const prefixes = source.slice(source.indexOf('const PERMISSION_PREFIX'), source.indexOf('};', source.indexOf('const PERMISSION_PREFIX')));
  for (const type of configured) {
    assert.ok(source.includes(`case '${type}':`), `${type}: no columns`);
    assert.ok(new RegExp(`'?${type}'?:`).test(prefixes), `${type}: no permission prefix`);
  }
});

test('Collection Master fields: the same rules as the server', () => {
  for (const ok of ['CASH', 'cash', 'NEFT_RTGS', 'OTHER_SETTLEMENT_1', 'AB', 'A'.repeat(30)]) assert.strictEqual(collectionCodeProblem(ok), null, ok);
  for (const bad of ['A', 'A'.repeat(31), 'HAS SPACE', 'DASH-ED', 'NEFT/RTGS']) assert.ok(collectionCodeProblem(bad), bad);
  assert.strictEqual(statusPermission('collection-modes', 'COLLECTION_MODE'), 'COLLECTION_MODE_STATUS_UPDATE');
  assert.strictEqual(collectionNameProblem('NEFT / RTGS'), null);
  assert.match(collectionNameProblem('Two\nlines'), /control characters/);
});

test('Business Area code is unique: compared trimmed and upper-cased, any status, exact code only', async () => {
  const { businessAreaCodeTaken, businessAreaCodeTakenMessage, normaliseBusinessAreaCode } = await import('./masterView.js');
  const rows = [{ businessAreaCode: '6216', status: 'ACTIVE' }, { businessAreaCode: 'AB12', status: 'INACTIVE' }];
  assert.equal(businessAreaCodeTaken('6216', rows), true);
  assert.equal(businessAreaCodeTaken('  ab12 ', rows), true, 'case and spaces do not make a new code; inactive still counts');
  assert.equal(businessAreaCodeTaken('621', rows), false, 'a search hit that only contains the code is not a duplicate');
  assert.equal(businessAreaCodeTaken('6299', rows), false);
  assert.equal(businessAreaCodeTaken('', rows), false);
  assert.equal(normaliseBusinessAreaCode(' ab12 '), 'AB12');
  assert.equal(businessAreaCodeTakenMessage(' ab12'), 'Business Area code [AB12] already exists. Each Business Area code can be used only once.');
});
