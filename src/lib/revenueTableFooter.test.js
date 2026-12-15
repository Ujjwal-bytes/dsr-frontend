// DSR view Revenue table (shared by DSR List "View", checker review and the verifier): "Net amount" column, a "Total" row with a caption under each
// number (Net revenue / Total tax) and a "Gross revenue (net + tax)" row equal to the Gross revenue card. Display only: the saved figures are shown as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle, fwd } from './appRender.testutil.js';

const record = { _id: 'r1', status: 'SUBMITTED', businessDate: '2025-10-01', netRevenue: 1000, totalTax: 180, grossRevenue: 1180, totalCollection: 1180, excessShort: 0, collections: [] };
const details = [{ _id: 'd1', revenueCode: 'R1', revenueHead: 'Food', glCode: '400100', taxCode: 'G18', taxPercentage: 18, amount: 1000, calculatedTax: 180 }];

const load = () => bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DsrView from ${fwd('components/DsrView.jsx')};
export const view = (record, details) => renderToStaticMarkup(<DsrView data={{ record, details, attachments: [], taxColumns: [] }} onDownload={() => {}} />);
`);

test('Revenue table: Net amount header, Total row with captions, Gross revenue row matching the card', async () => {
  const mod = await load();
  const html = mod.view(record, details);
  const table = html.slice(html.indexOf('>Revenue</h4>'), html.indexOf('>Taxes</h4>'));
  assert.match(table, /<th[^>]*>Net amount<\/th>/);
  assert.doesNotMatch(table, /<th[^>]*>Amount<\/th>/);
  assert.doesNotMatch(html, /Net revenue · tax/);

  const foot = table.slice(table.indexOf('<tfoot'), table.indexOf('</tfoot>'));
  assert.match(foot, />Total<\/td>/);
  assert.match(foot, />1,000\.00<\/span><span[^>]*>Net revenue<\/span>/);
  assert.match(foot, />180\.00<\/span><span[^>]*>Total tax<\/span>/);
  assert.match(foot, /<td[^>]*colSpan="4"[^>]*>Gross revenue \(net \+ tax\)<\/td><td[^>]*data-testid="revenue-gross-total"[^>]*>1,180\.00<\/td>/i);

  // Same number as the Gross revenue card at the top.
  const card = html.match(/>Gross revenue<\/dt><dd[^>]*>([^<]*)<\/dd>/);
  assert.equal(card[1], '1,180.00');
});

test('Revenue table: with an Item column the gross row still ends in the last column; no footer without lines', async () => {
  const mod = await load();
  const html = mod.view(record, [{ ...details[0], itemCode: 'I1', itemName: 'Thali' }]);
  assert.match(html, /<td[^>]*colSpan="5"[^>]*>Gross revenue \(net \+ tax\)<\/td><td[^>]*data-testid="revenue-gross-total"/i);
  assert.doesNotMatch(mod.view(record, []), /<tfoot/);
});
