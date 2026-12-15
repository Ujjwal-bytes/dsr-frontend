// Revenue Head form <-> Item Master: what the item picker offers (search, inactive / already-linked items refused, the current item kept),
// what it renders, and how the Revenue Head screen uses it. The server enforces the same rules (backend revenueHeadItemLink.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { itemChoices, itemLabel, itemSelectionNote } from './itemPicker.js';
import { errMsg } from './format.js';
import { bundle, fwd } from './appRender.testutil.js';

const ITEMS = [
  { _id: 'i1', itemCode: 'I1FOOD', itemName: 'FOOD', status: 'ACTIVE', linkedTo: null },
  { _id: 'i2', itemCode: 'I2BEVE', itemName: 'BEVERAGES', status: 'ACTIVE', linkedTo: { _id: 'h2', revenueCode: 'BEVE' } },
  { _id: 'i3', itemCode: 'I3LIQR', itemName: 'LIQUOR', status: 'INACTIVE', linkedTo: { _id: 'h3', revenueCode: 'LIQUR' } },
  { _id: 'i9', itemCode: 'I9OLD', itemName: 'Retired', status: 'INACTIVE', linkedTo: null },
];
const pick = (list) => list.map((c) => [c.itemCode, c.disabled, c.reason]);

test('a new head can choose only ACTIVE items that no other head uses', () => {
  assert.deepEqual(pick(itemChoices(ITEMS)), [
    ['I1FOOD', false, null], ['I2BEVE', true, 'Linked to BEVE'], ['I3LIQR', true, 'Inactive'], ['I9OLD', true, 'Inactive'],
  ]);
});

test('search matches item code or item name, case-insensitive; blank search lists everything', () => {
  assert.deepEqual(itemChoices(ITEMS, { query: 'i1f' }).map((c) => c.itemCode), ['I1FOOD']);
  assert.deepEqual(itemChoices(ITEMS, { query: 'bever' }).map((c) => c.itemCode), ['I2BEVE']);
  assert.deepEqual(itemChoices(ITEMS, { query: '  ' }).length, 4);
  assert.deepEqual(itemChoices(ITEMS, { query: 'zzz' }), []);
});

test('editing a head: its own item stays choosable, even if inactive now; other heads\' items stay refused', () => {
  // head h2 (BEVE) owns I2BEVE
  assert.deepEqual(pick(itemChoices(ITEMS, { currentId: 'i2', selfId: 'h2' })).slice(0, 2), [['I1FOOD', false, null], ['I2BEVE', false, null]]);
  // head h3 owns I3LIQR, which was deactivated later: the link is kept and shown as current
  const forH3 = itemChoices(ITEMS, { currentId: 'i3', selfId: 'h3' });
  assert.deepEqual(pick(forH3), [['I1FOOD', false, null], ['I2BEVE', true, 'Linked to BEVE'], ['I3LIQR', false, null], ['I9OLD', true, 'Inactive']]);
  assert.equal(forH3.find((c) => c.itemCode === 'I3LIQR').current, true);
  // an unlinked (pre-integration) head: nothing is current
  assert.ok(itemChoices(ITEMS, { currentId: null, selfId: 'h9' }).every((c) => !c.current));
});

test('selection note: the chosen item and the display name it gives; an inactive current item is kept with a warning', () => {
  assert.equal(itemLabel(ITEMS[0]), 'I1FOOD · FOOD');
  assert.equal(itemSelectionNote(null), null);
  assert.deepEqual(itemSelectionNote(ITEMS[0]), { tone: 'info', text: 'Selected: I1FOOD · FOOD. The revenue head\'s display name is "FOOD".' });
  assert.equal(itemSelectionNote(ITEMS[2], { isCurrent: true }).tone, 'warning');
  assert.match(itemSelectionNote(ITEMS[2], { isCurrent: true }).text, /link is kept/);
  assert.equal(itemSelectionNote(ITEMS[3]).tone, 'error');
});

test('a duplicate link that loses the race reads as a sentence about the item', () => {
  const api = (message) => ({ response: { status: 400, data: { success: false, message, errors: [] } } });
  assert.equal(errMsg(api('Duplicate field value entered for: itemId')), 'A record with the same item already exists.');
  assert.equal(errMsg(api('Item [I1FOOD] is already linked to Revenue Head [FOOD]')), 'Item [I1FOOD] is already linked to Revenue Head [FOOD]');
});

test('the picker renders as an accessible combobox showing the chosen item, with loading and error states', async () => {
  const mod = await bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport ItemPicker from ${fwd('components/ItemPicker.jsx')};\nexport const html = (props) => renderToStaticMarkup(<ItemPicker onChange={() => {}} {...props} />);\n`);
  const chosen = mod.html({ fieldProps: { id: 'mf-itemId', 'aria-describedby': 'mf-itemId-hint' }, items: ITEMS, value: 'i1' });
  assert.match(chosen, /role="combobox"/);
  assert.match(chosen, /id="mf-itemId"/);
  assert.match(chosen, /aria-describedby="mf-itemId-hint"/);
  assert.match(chosen, /aria-expanded="false"/);
  assert.match(chosen, /value="I1FOOD · FOOD"/, 'the chosen item is shown with code and name');
  assert.doesNotMatch(chosen, /disabled=""/);
  const loading = mod.html({ items: null, loading: true });
  assert.match(loading, /placeholder="Loading items…"/);
  assert.match(loading, /disabled=""/, 'nothing can be chosen while loading');
  assert.match(mod.html({ items: null, error: 'x' }), /Items could not be loaded/);
  assert.match(mod.html({ items: ITEMS, value: '' }), /value=""/, 'nothing chosen yet');
});

test('the Revenue Head screen selects an item, shows it in the list, and keeps Revenue Code, GL Code, Tax Code and status', () => {
  const page = fs.readFileSync(new URL('../pages/admin/MasterPage.jsx', import.meta.url), 'utf8');
  const config = page.slice(page.indexOf("'revenue-heads': {"), page.indexOf("'item-masters': {"));
  const names = [...config.matchAll(/\{ name: '([a-zA-Z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(names, ['itemId', 'revenueCode', 'revenueHead', 'customerCode', 'glCode', 'taxCode', 'collectionGlMappings', 'collectionCustomerMappings'], 'item first; the existing fields are all kept');
  assert.match(config, /name: 'itemId', label: 'Item', type: 'item', required: true/);
  assert.match(config, /name: 'revenueHead'[^\n]*followsItem: true/);
  assert.match(page, /API\.get\('\/revenue-heads\/item-options'\)/, 'the choices come from the Revenue Head permission-guarded endpoint');
  assert.match(page, /header: 'Item'[^\n]*\n[^\n]*r\.item\.itemName[^\n]*r\.item\.itemCode/, 'list column shows item name and code');
  assert.match(page, /Not linked/);
  // the form rule: every head needs an item (new, linked and pre-integration heads alike; the server refuses any save without one), and the
  // display name is never typed: it is the chosen item's name
  assert.match(page, /const formFields = fields\.map\(\(f\) => \(f\.followsItem \? \{ \.\.\.f, required: false \} : f\)\);/);
  assert.doesNotMatch(page, /f\.type === 'item'\) return \{ \.\.\.f, required:/, 'the item field keeps required: true for every record');
  assert.match(page, /\|\| Boolean\(field\.followsItem\);/, 'the display name input is always read-only');
  assert.match(page, /Choose its item to save changes/, 'a pre-integration head says why');
  assert.match(page, /const errors = validateFields\(formFields\.filter\(\(f\) => !f\.hiddenWhen\?\.\(formData\)\), formData\);/);
});
