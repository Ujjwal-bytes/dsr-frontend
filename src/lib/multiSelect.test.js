import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseMulti, joinMulti, toggleValue, filterOptions, selectShown, clearShown, multiSummary, hasSelection,
} from './multiSelect.js';
import * as dsrList from './dsrListView.js';
import * as queue from './verificationQueueView.js';
import * as reports from './reportsView.js';

const OPTS = [{ value: 'BLR', label: 'Bengaluru' }, { value: 'DEL', label: 'Delhi' }, { value: 'MUM', label: 'Mumbai' }];
const params = (q) => new URLSearchParams(q);

test('values travel as one comma-separated string: parsed distinct, joined sorted (same selection = same URL)', () => {
  assert.deepEqual(parseMulti(' DEL, BLR,,DEL '), ['DEL', 'BLR']);
  assert.deepEqual(parseMulti(''), []);
  assert.deepEqual(parseMulti(undefined), []);
  assert.equal(joinMulti(['DEL', 'BLR']), 'BLR,DEL');
  assert.equal(joinMulti('BLR'), 'BLR', 'a single value is unchanged (old links keep working)');
  assert.equal(joinMulti([]), '', 'nothing selected = no filter');
});

test('ticking toggles one value and keeps the others', () => {
  assert.deepEqual(toggleValue(['BLR'], 'DEL'), ['BLR', 'DEL']);
  assert.deepEqual(toggleValue(['BLR', 'DEL'], 'BLR'), ['DEL']);
});

test('search matches label or code; Select all / Clear act on the shown options and keep hidden selections', () => {
  assert.deepEqual(filterOptions(OPTS, 'mum').map((o) => o.value), ['MUM']);
  assert.deepEqual(filterOptions(OPTS, 'del').map((o) => o.value), ['DEL']);
  assert.equal(filterOptions(OPTS, '  ').length, 3);
  const shown = filterOptions(OPTS, 'b'); // Bengaluru, Mumbai
  assert.deepEqual(selectShown(['DEL'], shown).sort(), ['BLR', 'DEL', 'MUM']);
  assert.deepEqual(clearShown(['BLR', 'DEL', 'MUM'], shown, 'b'), ['DEL'], 'the hidden selection survives');
  assert.deepEqual(clearShown(['BLR', 'DEL'], OPTS, ''), [], 'Clear without a search clears everything');
});

test('the closed control summarises the selection', () => {
  assert.equal(multiSummary('', OPTS, { allLabel: 'All locations' }), 'All locations');
  assert.equal(multiSummary('DEL', OPTS), 'Delhi');
  assert.equal(multiSummary('BLR,DEL', OPTS), 'Bengaluru, Delhi');
  assert.equal(multiSummary('BLR,DEL,MUM', OPTS), '3 selected');
  assert.equal(multiSummary('XYZ', OPTS), 'XYZ', 'an unknown value from an old link is shown, not dropped');
  assert.equal(hasSelection(' , '), false);
});

test('DSR List: location, brand and business area are multi-select in the URL and the API request; everything else is unchanged', () => {
  assert.deepEqual(dsrList.MULTI_FILTERS, ['locationCode', 'brandCode', 'businessAreaCode']);
  const f = dsrList.parseListQuery(params('locationCode=DEL,BLR&brandCode=B1&status=SUBMITTED&search=abc'));
  assert.equal(f.locationCode, 'BLR,DEL', 'normalised, so the draft and the applied filters compare equal');
  assert.equal(f.brandCode, 'B1');
  assert.equal(f.status, 'SUBMITTED', 'status stays single (tabs)');
  assert.equal(dsrList.listSearch(f), 'search=abc&status=SUBMITTED&locationCode=BLR%2CDEL&brandCode=B1');
  assert.deepEqual(dsrList.apiParams(f), { search: 'abc', status: 'SUBMITTED', locationCode: 'BLR,DEL', brandCode: 'B1' });
  assert.equal(dsrList.secondaryCount(f), 2, 'a filter counts once however many values it holds');
  assert.ok(dsrList.sameFilters(f, dsrList.parseListQuery(params('locationCode=BLR,DEL&brandCode=B1&status=SUBMITTED&search=abc'))));
  assert.ok(!dsrList.isFiltered(dsrList.parseListQuery(params('locationCode=,'))), 'an empty list is no filter');
});

test('Verification Queue: business area, location and brand are multi-select; the tab stays single', () => {
  const f = queue.parseQueueQuery(params('status=POSTED&businessAreaCode=6902,6901&brandCode=B2'));
  assert.equal(f.tab, 'POSTED');
  assert.equal(f.businessAreaCode, '6901,6902');
  assert.deepEqual(queue.queueApiParams(f), { businessAreaCode: '6901,6902', brandCode: 'B2' });
  assert.equal(queue.queueSearch(f), 'status=POSTED&businessAreaCode=6901%2C6902&brandCode=B2');
  assert.equal(queue.secondaryCount(f), 2);
});

test('Reports: outlet, business area and revenue head are multi-select; status (Totals basis) and dates stay single', () => {
  assert.deepEqual(reports.MULTI_FILTERS, ['outletId', 'businessAreaCode', 'revenueCode']);
  const REPORTS = { day: {}, 'revenue-head': {} };
  const { tab, filters } = reports.parseReportQuery(params('tab=day&outletId=b2,a1&revenueCode=FOOD,BEV&status=SUBMITTED,POSTED&fromDate=2026-10-01'), REPORTS);
  assert.equal(tab, 'day');
  assert.equal(filters.outletId, 'a1,b2');
  assert.equal(filters.revenueCode, 'BEV,FOOD');
  assert.equal(filters.status, 'SUBMITTED,POSTED', 'the status value is passed through untouched');
  assert.deepEqual(reports.activeFiltersFor(filters, ['revenueCode']), { fromDate: '2026-10-01', outletId: 'a1,b2', status: 'SUBMITTED,POSTED' }, 'a report that hides a filter does not send it');
  assert.equal(reports.reportSearch('day', filters), 'tab=day&fromDate=2026-10-01&outletId=a1%2Cb2&status=SUBMITTED%2CPOSTED&revenueCode=BEV%2CFOOD');
});

test('the pages use the shared MultiSelect for exactly these filters, and single-value form fields stay <select>', () => {
  const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const list = src('../pages/outlet/DSRList.jsx');
  const vq = src('../pages/checker/VerificationQueue.jsx');
  const rep = src('../pages/reports/ReportsPage.jsx');
  for (const page of [list, vq]) assert.match(page, /<MultiSelect/);
  assert.match(list, /aria-label="Date type"[^>]*value=\{draft\.dateType\}/, 'the DSR List date type stays a single select');
  for (const id of ['f-outlet', 'f-area', 'f-rev']) assert.match(rep, new RegExp(`<MultiSelect\\s+id="${id}"`));
  assert.match(rep, /<select id="f-status"/, 'the report status / Totals basis stays single');
  assert.doesNotMatch(src('../pages/outlet/DSREntry.jsx'), /MultiSelect/, 'the DSR entry form is untouched');
});
