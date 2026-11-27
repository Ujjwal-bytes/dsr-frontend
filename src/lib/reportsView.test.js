import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  REPORT_GROUPS, DEFAULT_TAB, EMPTY_FILTERS, ALL_STATUSES, FILTER_KEYS,
  resolveTab, parseReportQuery, activeFiltersFor, reportSearch, sameFilters, secondaryCount, tabGroup,
  duplicateNames, outletDisplay, reasonSummary,
} from './reportsView.js';

// The nine report tabs the page offers (ReportsPage REPORTS keys) — every one must be grouped exactly once.
const TABS = ['day', 'month', 'outlet', 'revenue-head', 'collection', 'missing', 'checker-review', 'maker-correction', 'pending-posting'];
const REPORTS = Object.fromEntries(TABS.map((k) => [k, { financial: ['month', 'outlet', 'revenue-head', 'collection'].includes(k) }]));
const q = (s) => new URLSearchParams(s);

test('every report appears in exactly one navigation group, and every grouped tab exists on the report API', () => {
  const grouped = REPORT_GROUPS.flatMap((g) => g.tabs);
  assert.deepStrictEqual([...grouped].sort(), [...TABS].sort());
  assert.strictEqual(new Set(grouped).size, grouped.length);
  const controller = readFileSync(new URL('../../../backend/src/controllers/reportController.js', import.meta.url), 'utf8');
  for (const t of TABS) assert.match(controller, new RegExp(`\\n  '?${t}'?: `), `the API has no "${t}" report`);
  assert.strictEqual(tabGroup('missing').label, 'Workflow');
  assert.strictEqual(tabGroup('collection').label, 'Sales');
});

test('dashboard deep links select their report; an unknown or missing tab falls back to the Day-wise register (previous behaviour)', () => {
  for (const t of TABS) assert.strictEqual(parseReportQuery(q(`tab=${t}`), REPORTS).tab, t);
  assert.strictEqual(parseReportQuery(q(''), REPORTS).tab, DEFAULT_TAB);
  assert.strictEqual(parseReportQuery(q('tab=nope'), REPORTS).tab, DEFAULT_TAB);
  assert.strictEqual(resolveTab('constructor', REPORTS), DEFAULT_TAB, 'prototype keys are not reports');
});

test('filters in the URL are restored; unknown parameters are ignored', () => {
  const { filters } = parseReportQuery(q('tab=missing&fromDate=2026-10-01&toDate=2026-10-10&outletId=abc&evil=1'), REPORTS);
  assert.deepStrictEqual(filters, { ...EMPTY_FILTERS, fromDate: '2026-10-01', toDate: '2026-10-10', outletId: 'abc' });
  assert.deepStrictEqual(Object.keys(filters), FILTER_KEYS);
});

test('only applicable, non-empty filters are sent to the API (same rule as before)', () => {
  const f = { ...EMPTY_FILTERS, status: 'POSTED', revenueCode: 'FOOD', fromDate: '2026-10-01' };
  assert.deepStrictEqual(activeFiltersFor(f, []), { fromDate: '2026-10-01', status: 'POSTED', revenueCode: 'FOOD' });
  assert.deepStrictEqual(activeFiltersFor(f, ['status', 'revenueCode']), { fromDate: '2026-10-01' }, 'workflow reports hide status and revenue head');
  assert.deepStrictEqual(activeFiltersFor(f, ['revenueCode']), { fromDate: '2026-10-01', status: 'POSTED' }, 'collection mode hides revenue head');
});

test('switching reports keeps the applied filters but drops "All incl. drafts" outside the financial tabs', () => {
  const f = { ...EMPTY_FILTERS, status: ALL_STATUSES, outletId: 'o1' };
  assert.strictEqual(reportSearch('outlet', f, { financial: true }), `tab=outlet&outletId=o1&status=${encodeURIComponent(ALL_STATUSES)}`);
  assert.strictEqual(reportSearch('day', f, { financial: false }), 'tab=day&outletId=o1');
  assert.strictEqual(reportSearch('day', { ...EMPTY_FILTERS, status: 'POSTED' }), 'tab=day&status=POSTED', 'a single status is kept everywhere');
  assert.strictEqual(reportSearch('missing', EMPTY_FILTERS), 'tab=missing', 'reset leaves only the report');
});

test('a URL produced by reportSearch round-trips to the same report and filters', () => {
  const f = { ...EMPTY_FILTERS, month: '2026-09', businessAreaCode: 'NORTH', revenueCode: 'BEV' };
  const back = parseReportQuery(q(reportSearch('revenue-head', f, { financial: true })), REPORTS);
  assert.strictEqual(back.tab, 'revenue-head');
  assert.ok(sameFilters(back.filters, f));
});

test('Apply is needed only when the draft differs; More filters counts applicable secondary filters', () => {
  assert.ok(sameFilters(EMPTY_FILTERS, { ...EMPTY_FILTERS }));
  assert.ok(!sameFilters(EMPTY_FILTERS, { ...EMPTY_FILTERS, day: '2026-10-02' }));
  const f = { ...EMPTY_FILTERS, month: '2026-09', businessAreaCode: '6901', revenueCode: 'BEV', fromDate: '2026-09-01' };
  assert.strictEqual(secondaryCount(f), 2, 'business area and revenue head sit behind More filters; month is a URL shortcut, not a field');
  assert.strictEqual(secondaryCount(f, ['revenueCode']), 1);
});

test('outlets are shown by name; the code is added only when the name is missing or shared', () => {
  const list = [
    { outletCode: 'O10FOC', outletName: 'Nesco Food Court' },
    { outletCode: 'O27BFI', wbs: 'W1', outletName: 'Bar One' },
    { outletCode: 'O27BFI', wbs: 'W2', outletName: 'bar one ' },
  ];
  const dupes = duplicateNames(list);
  assert.deepStrictEqual(outletDisplay(list[0], dupes), { name: 'Nesco Food Court', code: 'O10FOC' });
  assert.strictEqual(outletDisplay(list[1], dupes).name, 'Bar One (O27BFI · W1)', 'a shared name keeps code and WBS');
  assert.strictEqual(outletDisplay({ outletCode: 'X9', outletName: '' }).name, 'X9', 'no name: the code is all there is');
  assert.strictEqual(outletDisplay({ outletCode: 'R1', outletWbs: 'W', outletName: 'Old' }).code, 'R1 · W', 'DSR rows carry the WBS as outletWbs');
  assert.deepStrictEqual(outletDisplay(null), { name: '', code: '' });
});

test('missing-day reasons are summarised in a fixed order, zero counts left out', () => {
  const d = [{ reason: 'NO_DSR' }, { reason: 'SENT_BACK' }, { reason: 'NO_DSR' }];
  assert.strictEqual(reasonSummary(d), '2 no DSR · 1 sent back');
  assert.strictEqual(reasonSummary([]), '');
});
