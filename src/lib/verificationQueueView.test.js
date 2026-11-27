// Verification Queue: URL <-> filters, API parameters and display helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseQueueQuery, queueSearch, queueApiParams, sameFilters, isFiltered, secondaryCount, tabOf, reviewStage, waitingFor, isOwnDsr,
  EMPTY_FILTERS, QUEUE_TABS,
} from './verificationQueueView.js';

const q = (s) => new URLSearchParams(s);

test('the plain queue link (dashboards, header bell, sidebar, DSR List) opens the SUBMITTED view', () => {
  assert.deepEqual(parseQueueQuery(q('')), EMPTY_FILTERS);
  assert.equal(tabOf(parseQueueQuery(q('')).tab).status, 'SUBMITTED');
  assert.equal(queueSearch(EMPTY_FILTERS), '');
});

test('tabs keep the status sets the queue offered before the redesign', () => {
  assert.deepEqual(QUEUE_TABS.map((t) => t.status), ['SUBMITTED', 'SENT_BACK', 'POSTED', 'SUBMITTED,SENT_BACK,POSTED']);
});

test('unknown or SUBMITTED status values fall back to the review tab', () => {
  assert.equal(parseQueueQuery(q('status=SUBMITTED')).tab, 'review');
  assert.equal(parseQueueQuery(q('status=SAVED')).tab, 'review');
  assert.equal(parseQueueQuery(q('status=POSTED')).tab, 'POSTED');
  assert.equal(parseQueueQuery(q('status=all')).tab, 'all');
});

test('the query string drops empty values, trims, and round-trips', () => {
  const f = { ...EMPTY_FILTERS, tab: 'SENT_BACK', search: '  O10FOC ', fromDate: '2026-10-01', businessAreaCode: 'BA1' };
  const s = queueSearch(f);
  assert.equal(s, 'status=SENT_BACK&search=O10FOC&fromDate=2026-10-01&businessAreaCode=BA1');
  assert.deepEqual(parseQueueQuery(q(s)), { ...f, search: 'O10FOC' });
});

test('API parameters carry only the filters that hold a value (status is sent separately)', () => {
  assert.deepEqual(queueApiParams(EMPTY_FILTERS), {});
  assert.deepEqual(queueApiParams({ ...EMPTY_FILTERS, tab: 'POSTED', search: ' NB ', toDate: '2026-10-12', brandCode: 'NF' }), { search: 'NB', toDate: '2026-10-12', brandCode: 'NF' });
});

test('filter state helpers', () => {
  assert.equal(isFiltered(EMPTY_FILTERS), false);
  assert.equal(isFiltered({ ...EMPTY_FILTERS, tab: 'all' }), false);
  assert.equal(isFiltered({ ...EMPTY_FILTERS, search: ' x ' }), true);
  assert.equal(isFiltered({ ...EMPTY_FILTERS, search: '   ' }), false);
  assert.equal(secondaryCount({ ...EMPTY_FILTERS, locationCode: 'L1', brandCode: 'B1', fromDate: '2026-10-01' }), 2);
  assert.equal(sameFilters({ ...EMPTY_FILTERS, search: 'a ' }, { ...EMPTY_FILTERS, search: 'a' }), true);
  assert.equal(sameFilters({ ...EMPTY_FILTERS, tab: 'bogus' }, EMPTY_FILTERS), true);
  assert.equal(sameFilters({ ...EMPTY_FILTERS, tab: 'POSTED' }, EMPTY_FILTERS), false);
});

test('review stage separates awaiting review from verified-but-not-posted', () => {
  assert.equal(reviewStage({ status: 'SUBMITTED' }).key, 'review');
  assert.equal(reviewStage({ status: 'SUBMITTED', verifiedAt: '2026-10-12T10:00:00Z' }).key, 'verified');
  assert.equal(reviewStage({ status: 'SENT_BACK' }).key, 'sentBack');
  assert.equal(reviewStage({ status: 'POSTED', verifiedAt: '2026-10-12T10:00:00Z' }).key, 'posted');
});

test('waiting time reads in days and keeps the hours for the tooltip', () => {
  assert.equal(waitingFor(null), null);
  assert.equal(waitingFor({ label: 'X', calendarDays: null }), null);
  assert.deepEqual(waitingFor({ label: 'Checker Review Pending', calendarDays: 0, elapsedHours: 3.5 }), { text: 'Today', days: 0, title: 'Checker Review Pending · 3.5 h in this stage' });
  assert.equal(waitingFor({ label: 'L', calendarDays: 1 }).text, '1 day');
  assert.equal(waitingFor({ label: 'L', calendarDays: 4, elapsedHours: 90 }).text, '4 days');
});

test('own DSR: creator, last editor or submitter, populated or plain ids', () => {
  assert.equal(isOwnDsr({ createdBy: { _id: 'u1' } }, 'u1'), true);
  assert.equal(isOwnDsr({ createdBy: { _id: 'u2' }, updatedBy: 'u1' }, 'u1'), true);
  assert.equal(isOwnDsr({ createdBy: 'u2', submittedBy: 'u1' }, 'u1'), true);
  assert.equal(isOwnDsr({ createdBy: 'u2', updatedBy: 'u3' }, 'u1'), false);
  assert.equal(isOwnDsr(null, 'u1'), false);
  assert.equal(isOwnDsr({ createdBy: 'u1' }, ''), false);
});
