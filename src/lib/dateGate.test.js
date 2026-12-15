// Date-required lists: the DSR List, the Verification Queue and the sales reports load nothing until a date is chosen, show the date prompt,
// never show rows of a previous date, and keep search / status / paging working alongside the date.
import { viewAllTarget } from './bellNotifications.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hasDateSelection, DATE_REQUIRED_MESSAGE, NO_RECORDS_FOR_DATE, REPORT_DATE_KEYS, quickRanges, fallbackToday, isPendingStatus, guideParams, outsideRange,
} from './dateGate.js';
import { makerTiles } from './roleDashboard.js';
import { statusRows } from './adminDashboard.js';
import { rowsFor, listRequestParams } from './listQuery.js';
import { parseListQuery, apiParams, listSearch, EMPTY_FILTERS } from './dsrListView.js';
import { parseQueueQuery, queueApiParams } from './verificationQueueView.js';
import { needsDate, DATE_REQUIRED_TABS, REPORT_GROUPS } from './reportsView.js';
import { listLinkForDate } from './dsrEntry.js';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const q = (s) => new URLSearchParams(s);

test('the client wording of both messages is exact', () => {
  assert.equal(DATE_REQUIRED_MESSAGE, 'Please select a date to view the data.');
  assert.equal(NO_RECORDS_FOR_DATE, 'No records found for the selected date.');
});

test('a date is selected only when a From or To date holds a value (never defaulted to today)', () => {
  assert.equal(hasDateSelection(EMPTY_FILTERS), false, 'the plain list opens with no date');
  assert.equal(hasDateSelection(parseListQuery(q(''))), false);
  assert.equal(hasDateSelection(parseListQuery(q('status=SENT_BACK'))), false, 'a status-only link still needs a date');
  assert.equal(hasDateSelection(parseListQuery(q('search=O001'))), false, 'a search-only link still needs a date');
  assert.equal(hasDateSelection({ ...EMPTY_FILTERS, dateType: 'submittedDate' }), false, 'the date type alone is not a date');
  assert.equal(hasDateSelection({ fromDate: '   ' }), false);
  assert.equal(hasDateSelection(parseListQuery(q('fromDate=2026-10-01'))), true);
  assert.equal(hasDateSelection(parseListQuery(q('toDate=2026-10-01'))), true);
  assert.equal(hasDateSelection(parseQueueQuery(q('fromDate=2026-10-01&toDate=2026-10-01'))), true);
  assert.equal(hasDateSelection(parseQueueQuery(q(''))), false, 'the queue opens with no date too');
});

test('with a date, search, status, outlet and paging travel together with it', () => {
  const f = parseListQuery(q('search=O001&status=SAVED&fromDate=2026-10-01&toDate=2026-10-01&dateType=submittedDate'));
  const base = apiParams(f, { outletId: 'o1' });
  assert.deepEqual(base, { outletId: 'o1', search: 'O001', status: 'SAVED', fromDate: '2026-10-01', toDate: '2026-10-01', dateType: 'submittedDate' });
  assert.deepEqual(listRequestParams({ baseParams: base, page: 3, limit: 50, sort: '-businessDate' }),
    { ...base, page: 3, limit: 50, sort: '-businessDate' });
  assert.deepEqual(queueApiParams(parseQueueQuery(q('fromDate=2026-10-02&search=NB'))), { search: 'NB', fromDate: '2026-10-02' });
  // Clearing the date drops it from the link, which returns the page to the date prompt.
  assert.equal(hasDateSelection(parseListQuery(q(listSearch({ ...f, fromDate: '', toDate: '' })))), false);
});

test('rows of a previous date are never shown for a new date, and a disabled list shows none', () => {
  const keyOf = (from) => JSON.stringify(apiParams({ ...EMPTY_FILTERS, fromDate: from, toDate: from }));
  const loaded = { key: keyOf('2026-10-01'), records: [{ _id: 'a' }] };
  assert.deepEqual(rowsFor(loaded, keyOf('2026-10-01')), [{ _id: 'a' }]);
  assert.deepEqual(rowsFor(loaded, keyOf('2026-10-02')), [], 'the date changed: the old rows go at once, before the new ones arrive');
  assert.deepEqual(rowsFor(loaded, keyOf('2026-10-01'), false), [], 'the date was cleared: nothing is shown');
  assert.deepEqual(rowsFor({ key: null, records: [] }, keyOf('2026-10-01')), []);
});

test('sales reports need a business date; Missing DSRs and the workflow backlogs keep their own windows', () => {
  assert.deepEqual(DATE_REQUIRED_TABS, REPORT_GROUPS.find((g) => g.key === 'sales').tabs);
  for (const tab of ['day', 'month', 'outlet', 'revenue-head', 'collection']) {
    assert.equal(needsDate(tab, {}), true, tab);
    for (const k of REPORT_DATE_KEYS) assert.equal(needsDate(tab, { [k]: k === 'month' ? '2026-10' : '2026-10-01' }), false, `${tab} + ${k}`);
  }
  for (const tab of ['missing', 'checker-review', 'maker-correction', 'pending-posting']) assert.equal(needsDate(tab, {}), false, tab);
});

test('after save / submit the entry form opens the list on the DSR\'s own business date, so the saved DSR is visible', () => {
  assert.equal(listLinkForDate('2026-10-05'), '/outlet/dsr?fromDate=2026-10-05&toDate=2026-10-05');
  assert.equal(listLinkForDate(''), '/outlet/dsr');
  assert.equal(listLinkForDate('05/10/2026'), '/outlet/dsr');
});

test('the date-required screens are wired to the gate: no request without a date, the prompt instead of the table', () => {
  const hook = read('lib/usePagedList.js');
  assert.match(hook, /enabled = true/);
  assert.match(hook, /if \(!enabled\) \{[\s\S]*?return undefined;/, 'a disabled list returns before any request is made');
  assert.match(hook, /rowsFor\(loaded, baseKey, enabled\)/);
  for (const page of ['pages/outlet/DSRList.jsx', 'pages/checker/VerificationQueue.jsx']) {
    const s = read(page);
    assert.match(s, /const dateChosen = hasDateSelection\(applied\);/, page);
    assert.match(s, /enabled: dateChosen/, page);
    assert.match(s, /\{!dateChosen \? datePrompt : \(/, page);
    assert.match(s, /NO_RECORDS_FOR_DATE/, page);
    assert.doesNotMatch(s, /isoDay\(new Date\(\)\)|new Date\(\)\.toISOString/, `${page} never defaults the date to today`);
  }
  const reports = read('pages/reports/ReportsPage.jsx');
  assert.match(reports, /if \(dateMissing\) \{ setResult\(\{ tab, rows: \[\] \}\);[^\n]*return; \}/, 'a sales report sends no request without a date');
  assert.match(reports, /\{dateMissing \? \(/);
  // Edit stays limited to SAVED / SENT_BACK on the list and in the entry form.
  assert.match(read('pages/outlet/DSRList.jsx'), /const canEdit = \(r\) => hasPermission\('DSR_UPDATE'\) && \['SAVED', 'SENT_BACK'\]\.includes\(r\.status\);/);
  // The entry form edits only SAVED / SENT_BACK; any other status opens in display mode (read-only, no Save / Submit).
  assert.match(read('lib/dsrEntry.js'), /export const EDITABLE_STATUSES = \['SAVED', 'SENT_BACK'\];/);
  assert.match(read('pages/outlet/DSREntry.jsx'), /const readOnly = Boolean\(editing && existing && !isEditableStatus\(existing\.record\.status\)\);/);
});

test('quick ranges are business-date ranges built from the business day today (never applied without a click)', () => {
  assert.deepEqual(quickRanges('2026-10-03').map((r) => [r.key, r.fromDate, r.toDate]), [
    ['today', '2026-10-03', '2026-10-03'], ['yesterday', '2026-10-02', '2026-10-02'], ['last7', '2026-09-27', '2026-10-03'], ['month', '2026-10-01', '2026-10-03'],
  ]);
  assert.deepEqual(quickRanges('2026-03-01')[1], { key: 'yesterday', label: 'Yesterday', fromDate: '2026-02-28', toDate: '2026-02-28' });
  assert.deepEqual(quickRanges(''), []);
  // IST: 18:29 UTC is still the same business day, 18:30 UTC is the next one.
  assert.equal(fallbackToday(new Date('2026-10-03T18:29:59Z')), '2026-10-03');
  assert.equal(fallbackToday(new Date('2026-10-03T18:30:00Z')), '2026-10-04');
});

test('only pending work gets the backlog span; the guide reads the list filters without their dates', () => {
  for (const s of ['SAVED', 'SENT_BACK', 'SUBMITTED', 'SAVED,SENT_BACK']) assert.equal(isPendingStatus(s), true, s);
  for (const s of ['', 'POSTED', 'SUBMITTED,SENT_BACK,POSTED']) assert.equal(isPendingStatus(s), false, s);
  assert.deepEqual(
    guideParams({ outletId: 'o1', status: 'SENT_BACK', search: 'x', brandCode: 'B', fromDate: '2026-10-01', toDate: '2026-10-02', dateType: 'createdDate', page: 2, limit: 20, sort: 's' }),
    { outletId: 'o1', status: 'SENT_BACK', search: 'x', brandCode: 'B' },
  );
  assert.equal(outsideRange({ count: 7 }, 5), 2, 'two pending DSRs are outside the chosen dates');
  assert.equal(outsideRange({ count: 5 }, 5), 0);
  assert.equal(outsideRange(null, 5), 0);
  assert.equal(outsideRange({ count: 5 }, undefined), 0);
});

test('every dashboard card and the bell open a list that keeps their status and offers a guided date choice', () => {
  const can = () => true;
  const links = [
    ...makerTiles({}, can).map((t) => t.to),
    ...statusRows({}, can).map((t) => t.to),
    '/outlet/dsr?status=SENT_BACK', '/outlet/dsr?status=SAVED', // Maker dashboard "View all" of each work group
  ];
  for (const to of links.filter(Boolean)) {
    const [path, query = ''] = to.split('?');
    assert.equal(path, '/outlet/dsr', to);
    const f = parseListQuery(q(query));
    assert.ok(f.status, `${to} keeps a status`);
    assert.equal(hasDateSelection(f), false, `${to} opens the date prompt, not an all-dates list`);
  }
  // The header bell's "View all" keeps the status AND names the dates that hold every pending DSR of the group (the server sends that span),
  // so the list opens on rows instead of the prompt.
  for (const key of ['sentBack', 'saved']) {
    const f = parseListQuery(q(viewAllTarget({ key, range: { from: '2026-10-01', to: '2026-12-08' } }, can).split('?')[1]));
    assert.ok(f.status && hasDateSelection(f), `bell ${key}: status + date range`);
  }
  for (const page of ['pages/outlet/DSRList.jsx', 'pages/checker/VerificationQueue.jsx']) {
    const s = read(page);
    assert.match(s, /<DatePrompt guide=\{guide\} status=\{[^}]+\} statusLabel=\{statusLabel\}/, `${page}: the prompt names the requested status`);
    assert.match(s, /<OutsideRangeNotice /, `${page}: pending DSRs outside the chosen dates are announced`);
  }
  // The queue's "N DSRs to review" is the whole backlog, not just the chosen dates.
  assert.match(read('pages/checker/VerificationQueue.jsx'), /const backlog = onReviewTab && !narrowed && typeof guide\?\.pending\?\.count === 'number'/);
});
