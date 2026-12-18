// GL of Tips and Rounding Off (2026-12-08) and the Template Master "Excess / Short & Adjustments" checkboxes: the mapping screen, the GL shown
// next to Tips / Rounding Off in the views and on the entry form ("GL not set" when there is none), the submit warning, and the 7 template checkboxes, each mapped
// to the template's existing switch or collection mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { accountLabel, recordAccount, mappingAccount, missingAccounts, boxOfRecord, visibleBoxFields, GL_NOT_SET } from './adjustmentBox.js';
import { TEMPLATE_ADJUSTMENT_SWITCHES, ADJUSTMENT_MODE_CODES, isAdjustmentMode, switchOn, switchAvailable, switchPatch, layoutSwitchesOf } from './templateAdjustments.js';
import { adjustmentDraftOf, adjustmentPayload, adjustmentProblems, glOptions } from './customerMaster.js';
import { ADJUSTMENT_BOX } from '../config/adjustmentBox.js';
import { bundle, fwd } from './appRender.testutil.js';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const field = (id) => ADJUSTMENT_BOX.fields.find((f) => f.id === id);

// ---- mapping screen -----------------------------------------------------------------------------------------------------------------------------------------
test('mapping screen: a glOnly mapping (none since 2026-12-18; Tips takes GL or customer like the others) has no link type to choose; only ACTIVE GLs can be newly chosen', () => {
  assert.deepEqual(adjustmentDraftOf({ adjustmentType: 'TIPS', glOnly: true }), { postToOutletCustomer: false, linkType: 'GL', glCode: '', customerCode: '' }, 'not mapped yet: still a GL');
  assert.equal(adjustmentDraftOf({ glOnly: true, linkType: 'GL', glCode: 'G1' }).glCode, 'G1');
  assert.equal(adjustmentDraftOf({ glOnly: false }).linkType, '', 'Excess / Short / Rounding Off: the user chooses GL or customer');
  assert.deepEqual(adjustmentPayload(adjustmentDraftOf({ glOnly: true, glCode: 'G1' })), { postToOutletCustomer: false, glCode: 'G1', customerCode: '' }, 'a Tips save never sends a customer');
  const gls = glOptions([{ glCode: 'G1', glName: 'Tips', status: 'ACTIVE' }, { glCode: 'G9', glName: 'Old', status: 'INACTIVE' }]);
  assert.deepEqual(adjustmentProblems({ linkType: 'GL', glCode: '' }, { glOnly: true }, { gls }).map((p) => p.field), ['glCode']);
  assert.match(adjustmentProblems({ linkType: 'GL', glCode: 'G9' }, { glOnly: true }, { gls })[0].message, /inactive/);
  assert.deepEqual(adjustmentProblems({ linkType: 'GL', glCode: 'G1' }, { glOnly: true }, { gls }), []);

  const card = read('../components/AdjustmentMappings.jsx');
  assert.match(card, /const types = linkTypesOf\(mapping\);/, 'Tips: no Customer choice (linkTypesOf)');
  assert.match(card, /Excess \/ Short, Rounding Off and Tips/);
  assert.match(card, /<CodePicker/, 'the GL is chosen from the GL Master picker (pickerChoices lists ACTIVE GLs only)');
});

// ---- GL in the views ----------------------------------------------------------------------------------------------------------------------------------------
test('accounts: the DSR\'s own copy in views, the current mapping on the entry form; "GL not set" when missing', () => {
  assert.deepEqual(accountLabel({ glCode: 'G1' }), { text: 'G1', missing: false });
  assert.deepEqual(accountLabel({ customerCode: 'C1' }), { text: 'Customer C1', missing: false }, 'Rounding Off may be linked to a customer');
  assert.deepEqual(accountLabel({}), { text: GL_NOT_SET, missing: true });
  assert.deepEqual(accountLabel({ postToOutletCustomer: true }), { text: 'Outlet customer', missing: false }, 'Post to outlet customer: no GL needed');
  assert.equal(recordAccount({ roundingOffToOutletCustomer: true }, field('roundingOffPlusAmount')).text, 'Outlet customer');
  assert.equal(mappingAccount({ roundingOff: { glCode: '', customerCode: '', postToOutletCustomer: true } }, field('roundingOffPlusAmount')).missing, false);
  assert.equal(recordAccount({ tipsGlCode: 'G1' }, field('tips')).text, 'G1');
  assert.equal(recordAccount({ roundingOffCustomerCode: 'C1' }, field('roundingOffPlusAmount')).text, 'Customer C1');
  assert.equal(recordAccount({}, field('roundingOffPlusAmount')).text, 'GL not set');
  for (const id of ['manualExcessAmount', 'manualShortAmount', 'discountsComplimentary', 'advance', 'advanceAdjust', 'creditSale']) assert.equal(recordAccount({ tipsGlCode: 'G1' }, field(id)), undefined, id);

  const accounts = { tips: { glCode: '' }, roundingOff: { glCode: 'G2', customerCode: '' } };
  assert.equal(mappingAccount(accounts, field('tips')).missing, true);
  assert.equal(mappingAccount(accounts, field('roundingOffPlusAmount')).text, 'G2');
  assert.equal(mappingAccount(null, field('tips')), undefined, 'unknown mapping: nothing shown');
  const visible = visibleBoxFields({ layout: { showTips: true, showRoundingOff: true, showDiscounts: true } });
  assert.deepEqual(missingAccounts(visible, accounts), ['Tips'], 'submit warning names only the visible fields without a GL');
  assert.deepEqual(missingAccounts(visibleBoxFields({ layout: { showDiscounts: true } }), accounts), [], 'no Tips / Rounding Off shown: no warning');

  const box = boxOfRecord({ templateSnapshot: { layout: { showTips: true, showRoundingOff: true } }, tips: 10, roundingOffAmount: 0.5, tipsGlCode: 'G1' });
  // an old layout's Rounding Off switch shows both fields; each carries the Rounding Off account
  assert.deepEqual(box.map((f) => [f.id, f.value, f.accountInfo?.text]), [['roundingOffPlusAmount', 0.5, 'GL not set'], ['roundingOffMinusAmount', 0, 'GL not set'], ['tips', 10, 'G1']]);
  assert.equal(recordAccount({ tipsCustomerCode: 'C7' }, field('tips')).text, 'Customer C7', 'Tips may be linked to a customer (2026-12-18)');
  assert.equal(recordAccount({ roundingOffGlCode: 'G3' }, field('roundingOffMinusAmount')).text, 'G3');
});

test('DSR views (DSR List "View", checker review) show the GL next to Tips and Rounding Off; totals unchanged', async () => {
  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DsrView from ${fwd('components/DsrView.jsx')};
export const view = (record) => renderToStaticMarkup(<DsrView data={{ record, details: [], attachments: [], taxColumns: [] }} onDownload={() => {}} />);
`);
  const record = {
    _id: 'r1', status: 'POSTED', outletCode: 'O001', businessDate: '2025-03-01T00:00:00.000Z', collections: [{ modeKey: 'CASH', modeLabel: 'Cash', amount: 100 }],
    templateSnapshot: { layout: { showTips: true, showRoundingOff: true, collectionModes: [{ key: 'CASH', label: 'Cash' }] } },
    tips: 75, roundingOffAmount: 0.25, tipsGlCode: 'GLTIPS1', totalCollection: 100, grossRevenue: 100, netRevenue: 100, totalTax: 0, excessShort: 0,
  };
  const html = mod.view(record);
  const row = (id) => html.slice(html.indexOf(`data-field="${id}"`)).split('</div>')[0];
  assert.match(row('tips'), /Posts to: GLTIPS1/);
  assert.match(row('roundingOffPlusAmount'), /Posts to: GL not set/);
  assert.match(row('roundingOffPlusAmount'), /text-amber-700/, '"GL not set" stands out');
  assert.match(html, /data-testid="adjustment-box-total"[\s\S]*?75\.25/, 'the box Total is unchanged');
  assert.doesNotMatch(mod.view({ ...record, templateSnapshot: { layout: {} }, tips: 0, roundingOffAmount: 0 }), /Posts to:/, 'no Tips / Rounding Off: no GL line');
});

test('entry form: the GL the save will copy is shown under Tips / Rounding Off, and a missing GL is a submit warning, not a block', async () => {
  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.match(entry, /accountOf=\{\(f\) => \(readOnly \? recordAccount\(existing\?\.record, f\) : mappingAccount\(adjustmentAccounts, f\)\)\}/);
  assert.match(entry, /setAdjustmentAccounts\(layoutData\.adjustmentAccounts \|\| null\)/, 'new DSR: from the layout endpoint');
  assert.match(entry, /setAdjustmentAccounts\(res\.data\.data\.adjustmentAccounts \|\| null\)/, 'saved draft: from GET /dsr/:id');
  const submit = entry.slice(entry.indexOf('const handleSave'), entry.indexOf('busyRef.current = true'));
  assert.match(submit, /missingAccounts\(boxFields, adjustmentAccounts\)/);
  assert.match(submit, /You can still submit/);
  assert.doesNotMatch(submit, /noAccount[^;]*return/, 'a missing GL never stops the submit');

  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdjustmentBoxFields } from ${fwd('components/AdjustmentBox.jsx')};
import { visibleBoxFields, mappingAccount } from ${fwd('lib/adjustmentBox.js')};
export const view = (accounts) => renderToStaticMarkup(<AdjustmentBoxFields fields={visibleBoxFields({ layout: { showTips: true, showRoundingOff: true } })} valueOf={() => ''} onChange={() => {}} accountOf={(f) => mappingAccount(accounts, f)} />);
`);
  const html = mod.view({ tips: { glCode: 'G1' }, roundingOff: { glCode: '', customerCode: '' } });
  assert.match(html.slice(html.indexOf('data-field="tips"')), /^[\s\S]*?Posts to: G1</);
  assert.match(html.slice(html.indexOf('data-field="roundingOffPlusAmount"')), /^[\s\S]*?Posts to: GL not set/);
  assert.match(html.slice(html.indexOf('data-field="roundingOffMinusAmount"')), /^[\s\S]*?Posts to: GL not set/);
});

// ---- Template Master checkboxes -----------------------------------------------------------------------------------------------------------------------------
test('template: the 11 checkboxes, in the box order, each mapped to a layout switch or collection mode; an old template\'s switch turns on both fields of its pair', () => {
  assert.deepEqual(TEMPLATE_ADJUSTMENT_SWITCHES.map((s) => [s.label, s.flag || s.code]), [
    ['Manual Excess', 'showManualExcess'], ['Manual Short', 'showManualShort'], ['Rounding Off (+)', 'showRoundingOffPlus'], ['Rounding Off (−)', 'showRoundingOffMinus'], ['Tips', 'showTips'], ['Discounts / Complimentary', 'showDiscounts'],
    ['Advance', 'ADVANCE'], ['Advance Adjust', 'ADVANCE_ADJUST'], ['Credit Sale', 'CREDIT_SALE'], ['Credit Sale Adjustment', 'CREDIT_SALE_ADJUST'], ['Other Adjustment', 'OTHER_ADJUSTMENT'],
  ]);
  assert.deepEqual(ADJUSTMENT_MODE_CODES, ['ADVANCE', 'ADVANCE_ADJUST', 'CREDIT_SALE', 'CREDIT_SALE_ADJUST', 'OTHER_ADJUSTMENT']);
  assert.ok(isAdjustmentMode('advance') && !isAdjustmentMode('CASH'));
  const sw = (label) => TEMPLATE_ADJUSTMENT_SWITCHES.find((s) => s.label === label);
  const master = [
    { collectionCode: 'CASH', collectionName: 'Cash', status: 'ACTIVE' }, { collectionCode: 'ADVANCE', collectionName: 'Advance (master)', status: 'ACTIVE' },
    { collectionCode: 'CREDIT_SALE', collectionName: 'Credit Sale', status: 'INACTIVE' }, { collectionCode: 'ADVANCE_ADJUST', collectionName: 'Advance Adjust', status: 'ACTIVE' },
  ];
  const layout = { showTips: true, collectionModes: [{ key: 'CASH', label: 'Cash' }, { key: 'CREDIT_SALE', label: 'Credit Sale' }] };

  // layout switches
  assert.equal(switchOn(layout, sw('Tips')), true);
  assert.equal(switchOn(layout, sw('Rounding Off (+)')), false);
  assert.equal(switchOn({ showExcessShort: true }, sw('Manual Excess')) && switchOn({ showExcessShort: true }, sw('Manual Short')), true, 'old template: both fields of the pair');
  assert.equal(switchOn({ showRoundingOff: true, showRoundingOffMinus: false }, sw('Rounding Off (−)')), false, 'a new switch wins');
  assert.deepEqual(layoutSwitchesOf({ showRoundingOff: true, showTips: true }), {
    showManualExcess: false, showManualShort: false, showRoundingOffPlus: true, showRoundingOffMinus: true, showTips: true, showDiscounts: false,
  });
  assert.deepEqual(switchPatch(layout, sw('Tips'), false), { showTips: false });
  assert.deepEqual(switchPatch(layout, sw('Manual Excess'), true), { showManualExcess: true });
  assert.deepEqual(switchPatch(layout, sw('Discounts / Complimentary'), true), { showDiscounts: true });

  // collection modes: ticking adds the mode (under its Collection Master name), unticking removes it, the other modes are untouched
  assert.equal(switchOn(layout, sw('Credit Sale')), true);
  assert.equal(switchOn(layout, sw('Advance')), false);
  assert.deepEqual(switchPatch(layout, sw('Advance'), true, master).collectionModes, [...layout.collectionModes, { key: 'ADVANCE', label: 'Advance (master)' }]);
  assert.deepEqual(switchPatch(layout, sw('Credit Sale'), false, master).collectionModes, [{ key: 'CASH', label: 'Cash' }]);
  assert.deepEqual(switchPatch(layout, sw('Credit Sale'), true, master).collectionModes, layout.collectionModes, 'already on: no duplicate');
  assert.deepEqual(switchPatch({}, sw('Advance Adjust'), true, []).collectionModes, [{ key: 'ADVANCE_ADJUST', label: 'Advance Adjust' }], 'no master loaded yet');

  // availability: an inactive or unknown mode cannot be newly ticked, but one already on can always be turned off
  assert.equal(switchAvailable(layout, sw('Advance'), master).available, true);
  assert.equal(switchAvailable({}, sw('Credit Sale'), master).available, false);
  assert.match(switchAvailable({}, sw('Credit Sale'), master).reason, /inactive/);
  assert.equal(switchAvailable(layout, sw('Credit Sale'), master).available, true, 'on: can be turned off');
  assert.equal(switchAvailable({}, sw('Tips'), master).available, true);
});

test('Template Master: one "Excess / Short & Adjustments" section; the three modes are not offered twice; versioning text kept', () => {
  const tm = read('../pages/admin/TemplateManager.jsx');
  assert.match(tm, /title="Excess \/ Short & Adjustments"/);
  assert.doesNotMatch(tm, /Optional sections|> Show Tips</, 'the old loose checkboxes are replaced, not duplicated');
  assert.match(tm, /TEMPLATE_ADJUSTMENT_SWITCHES\.map/);
  assert.match(tm, /onChange=\{\(e\) => setLayout\(switchPatch\(form\.layout, sw, e\.target\.checked, modeOptions\)\)\}/);
  assert.match(tm, /o\.status === 'ACTIVE' && !isAdjustmentMode\(o\.collectionCode\)/, 'the Add collection mode list leaves them out');
  assert.match(tm, /form\.layout\.collectionModes\.filter\(\(m\) => !isAdjustmentMode\(m\.key\)\)\.map/, 'the collection mode list leaves them out');
  assert.match(tm, /saves this as <strong>version \{editing\.version \+ 1\}<\/strong>/);
});
