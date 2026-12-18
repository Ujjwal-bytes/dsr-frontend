// DSR print: the Print button on the DSR view (maker's list and checker's review share DsrView) for Outlet Maker, Corporate Checker and Admin once
// the DSR is submitted; never a draft, a No DSR declaration or a Viewer. The printed sheet's content and footer rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canPrintDsr, PRINTABLE_STATUSES, signedText, sapDocNumbers, cssString, printPageCss } from './dsrPrint.js';
import { bundle, fwd } from './appRender.testutil.js';

const users = {
  OUTLET_MAKER: { _id: 'm', name: 'Maker One', roleCode: 'OUTLET_MAKER', permissions: ['DSR_READ', 'DSR_CREATE', 'DSR_UPDATE'] },
  CORPORATE_CHECKER: { _id: 'c', name: 'Checker One', roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST'] },
  ADMIN: { _id: 'a', name: 'Admin', roleCode: 'ADMIN', permissions: [] },
  VIEWER: { _id: 'v', name: 'Viewer', roleCode: 'VIEWER', permissions: ['DSR_READ'] },
};
const ALL_STATUSES = ['SAVED', ...PRINTABLE_STATUSES];

test('Print: maker, checker and admin, from SUBMITTED on; never a draft, the viewer or a No DSR declaration', () => {
  assert.deepEqual(PRINTABLE_STATUSES, ['SUBMITTED', 'SENT_BACK', 'LOCKED', 'PARTIALLY_POSTED', 'POSTED']);
  for (const role of ['OUTLET_MAKER', 'CORPORATE_CHECKER', 'ADMIN']) {
    for (const status of ALL_STATUSES) assert.equal(canPrintDsr(users[role], { status }), status !== 'SAVED', `${role} ${status}`);
    assert.equal(canPrintDsr(users[role], { status: 'SUBMITTED', recordType: 'NO_DSR' }), false);
  }
  for (const status of ALL_STATUSES) assert.equal(canPrintDsr(users.VIEWER, { status }), false);
  assert.equal(canPrintDsr(null, { status: 'POSTED' }), false);
  assert.equal(canPrintDsr(users.ADMIN, null), false);
  assert.equal(canPrintDsr({ roleCode: 'CUSTOM_X' }, { status: 'POSTED' }), false);
});

test('adjustments are printed with their sign; SAP numbers or "Not posted"; the footer string cannot break the CSS', () => {
  const fmt = (n) => n.toFixed(2);
  assert.equal(signedText(1200, fmt), '+1200.00');
  assert.equal(signedText(-50, fmt), '−50.00');
  assert.equal(signedText(0, fmt), '0.00');
  assert.deepEqual(sapDocNumbers({ sapRevenueDocNumber: '0110000048' }), { revenue: '0110000048', collection: 'Not posted' });
  assert.deepEqual(sapDocNumbers({}), { revenue: 'Not posted', collection: 'Not posted' });
  assert.equal(cssString('A "q" \\ b\nc'), '"A \\"q\\" \\\\ b c"');
  const css = printPageCss('Maker One', '17 Dec 2026, 10:05');
  assert.match(css, /size: A4 portrait/);
  assert.match(css, /@bottom-left \{ content: "Printed by Maker One on 17 Dec 2026, 10:05"/);
  assert.match(css, /@bottom-right \{ content: "Page " counter\(page\) " of " counter\(pages\)/);
});

const record = {
  _id: 'r1', status: 'SUBMITTED', businessDate: '2026-12-01T00:00:00.000Z', netRevenue: 1000, totalTax: 180, grossRevenue: 1180, totalCollection: 1100, excessShort: -80,
  outletId: { _id: 'o1', outletName: 'Mall Cafe', outletCode: 'OUT1' }, templateSnapshot: { templateName: 'Standard Cafe', layout: {} },
  collections: [{ modeKey: 'CASH', modeLabel: 'Cash', amount: 1100 }, { modeKey: 'OTHER_ADJUSTMENT', modeLabel: 'Other Adjustment', amount: -50, remark: 'Breakage' }],
  hasVariation: true, variationRemarks: 'Power cut', finalRemarks: 'All good', sapRevenueDocNumber: '0110000048',
  createdAt: '2026-12-01T09:00:00Z', createdBy: { _id: 'm', name: 'Maker One' },
  workflowHistory: [{ event: 'SUBMITTED', at: '2026-12-01T10:00:00Z', by: 'm' }],
};
const data = {
  record,
  details: [{ _id: 'd1', revenueCode: 'R1', revenueHead: 'Food', taxCode: 'G18', taxPercentage: 18, amount: 1000, calculatedTax: 180 }],
  attachments: [{ _id: 'f1', originalName: 'z-report.pdf', documentType: 'REVENUE_DOCUMENT' }],
  taxColumns: [{ key: 'G18', label: 'GST 18%', amount: 180 }],
};

const load = () => bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DsrView from ${fwd('components/DsrView.jsx')};
import { DsrPrintSheet } from ${fwd('components/DsrPrint.jsx')};
export const view = (user, data) => { globalThis.__user = user; return renderToStaticMarkup(<DsrView data={data} onDownload={() => {}} />); };
export const sheet = (data) => renderToStaticMarkup(<DsrPrintSheet data={data} printedBy="Maker One" printedAt="17 Dec 2026, 10:05" />);
`);

test('DSR view shows the Print button by role and status', async () => {
  const mod = await load();
  for (const [role, user] of Object.entries(users)) {
    for (const status of ALL_STATUSES) {
      const html = mod.view(user, { ...data, record: { ...record, status } });
      const expected = role !== 'VIEWER' && status !== 'SAVED';
      assert.equal(/data-testid="dsr-print-button"/.test(html), expected, `${role} ${status}`);
    }
  }
  // No print sheet on the page until Print is pressed.
  assert.doesNotMatch(mod.view(users.ADMIN, data), /data-testid="dsr-print"/);
});

test('print sheet: header, revenue with tax by code and gross, collections with Excess/Short word, signed adjustments, SAP, documents, history', async () => {
  const html = (await load()).sheet(data);
  for (const text of ['Daily Sales Report', 'Mall Cafe (OUT1)', '01 Dec 2026', '>SUBMITTED<', 'Standard Cafe', 'Food (R1)', 'G18 · 18%', 'GST 18%', '1,180.00',
    'Total collection', 'Power cut', 'All good', 'z-report.pdf', 'Created', 'Submitted', 'Maker One']) assert.ok(html.includes(text), text);
  assert.match(html, /data-testid="print-excess-short"[^>]*>-80\.00 \(Short\)/);
  assert.match(html, /Other Adjustment<span[^>]*>Remark: Breakage<\/span><\/td><td class="num">−50\.00/);
  assert.match(html, /data-testid="print-sap-revenue">0110000048</);
  assert.match(html, /data-testid="print-sap-collection">Not posted</);
  assert.match(html, /Printed by Maker One on 17 Dec 2026, 10:05/);
  assert.doesNotMatch(html, /<tfoot/, 'totals are body rows: a tfoot would repeat on every page');
});
