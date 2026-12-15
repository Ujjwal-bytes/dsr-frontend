// DSR List: URL <-> filters, API parameters and display helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseListQuery, listSearch, apiParams, sameFilters, isFiltered, secondaryCount, waitingText, rangeText, optionLabel,
  EMPTY_FILTERS, STATUS_TABS, PAGE_SIZES,
} from './dsrListView.js';

const q = (s) => new URLSearchParams(s);

test('dashboard and report deep links are read as filters', () => {
  assert.deepEqual(parseListQuery(q('status=SENT_BACK')), { ...EMPTY_FILTERS, status: 'SENT_BACK' });
  const f = parseListQuery(q('search=NB%2001&fromDate=2026-10-12&toDate=2026-10-12'));
  assert.equal(f.search, 'NB 01');
  assert.equal(f.fromDate, '2026-10-12');
  assert.equal(f.toDate, '2026-10-12');
  assert.equal(f.dateType, 'businessDate');
});

test('an unknown date type falls back to Business Date', () => {
  assert.equal(parseListQuery(q('dateType=nonsense')).dateType, 'businessDate');
  assert.equal(parseListQuery(q('dateType=submittedDate')).dateType, 'submittedDate');
});

test('the query string drops empty values and the default date type, and round-trips', () => {
  assert.equal(listSearch(EMPTY_FILTERS), '');
  assert.equal(listSearch({ ...EMPTY_FILTERS, search: '  O10FOC ', status: 'POSTED' }), 'search=O10FOC&status=POSTED');
  const f = { ...EMPTY_FILTERS, dateType: 'createdDate', fromDate: '2026-10-01', brandCode: 'NF' };
  assert.deepEqual(parseListQuery(q(listSearch(f))), f);
});

test('API parameters keep the existing semantics', () => {
  assert.deepEqual(apiParams(EMPTY_FILTERS), {});
  assert.deepEqual(apiParams(EMPTY_FILTERS, { outletId: 'abc' }), { outletId: 'abc' });
  // the date type only travels with a date, and never when it is the default
  assert.deepEqual(apiParams({ ...EMPTY_FILTERS, dateType: 'submittedDate' }), {});
  assert.deepEqual(apiParams({ ...EMPTY_FILTERS, dateType: 'businessDate', fromDate: '2026-10-01' }), { fromDate: '2026-10-01' });
  assert.deepEqual(apiParams({ ...EMPTY_FILTERS, dateType: 'submittedDate', toDate: '2026-10-05' }), { toDate: '2026-10-05', dateType: 'submittedDate' });
  // an inverted range is still sent: the server refuses it with a clear message instead of the list silently ignoring the dates
  assert.deepEqual(apiParams({ ...EMPTY_FILTERS, fromDate: '2026-10-05', toDate: '2026-10-01' }), { fromDate: '2026-10-05', toDate: '2026-10-01' });
  assert.deepEqual(
    apiParams({ ...EMPTY_FILTERS, search: ' x ', status: 'SAVED', locationCode: 'L1', brandCode: 'B1', businessAreaCode: 'A1' }),
    { search: 'x', status: 'SAVED', locationCode: 'L1', brandCode: 'B1', businessAreaCode: 'A1' },
  );
});

test('dirty / filtered / secondary checks', () => {
  assert.equal(sameFilters(EMPTY_FILTERS, { ...EMPTY_FILTERS, search: '  ' }), true);
  assert.equal(sameFilters(EMPTY_FILTERS, { ...EMPTY_FILTERS, dateType: '' }), true);
  assert.equal(sameFilters(EMPTY_FILTERS, { ...EMPTY_FILTERS, toDate: '2026-10-01' }), false);
  assert.equal(isFiltered(EMPTY_FILTERS), false);
  assert.equal(isFiltered({ ...EMPTY_FILTERS, dateType: 'createdDate' }), false, 'the date type alone does not narrow the list');
  assert.equal(isFiltered({ ...EMPTY_FILTERS, status: 'POSTED' }), true);
  assert.equal(secondaryCount({ ...EMPTY_FILTERS, brandCode: 'B', businessAreaCode: 'A', search: 's' }), 2);
});

test('waiting text is short, with the exact hours in the tooltip', () => {
  assert.equal(waitingText(null), null);
  assert.deepEqual(waitingText({ label: 'Checker Review Pending', calendarDays: 0, elapsedHours: 3.5 }), { text: 'Checker Review Pending · today', title: 'Checker Review Pending · 3.5 h in this stage' });
  assert.equal(waitingText({ label: 'Pending Posting', calendarDays: 1, elapsedHours: 30 }).text, 'Pending Posting · 1 day');
  assert.equal(waitingText({ label: 'Maker Correction Pending', calendarDays: 4, elapsedHours: 99 }).text, 'Maker Correction Pending · 4 days');
  assert.deepEqual(waitingText({ label: 'Pending Posting', calendarDays: null, elapsedHours: null }), { text: 'Pending Posting', title: 'Pending Posting' });
});

test('result range', () => {
  assert.equal(rangeText({ page: 1, limit: 20, total: 0 }), '0 of 0');
  assert.equal(rangeText({ page: 1, limit: 20, total: 7 }), '1–7 of 7');
  assert.equal(rangeText({ page: 2, limit: 20, total: 45 }), '21–40 of 45');
  assert.equal(rangeText({ page: 3, limit: 20, total: 45 }), '41–45 of 45');
  assert.equal(rangeText({ page: 1, limit: 100, total: 1500 }), '1–100 of 1,500');
});

test('status tabs are the real workflow statuses; page sizes stay within the server cap', () => {
  assert.deepEqual(STATUS_TABS.map((t) => t.value), ['', 'SAVED', 'SUBMITTED', 'LOCKED', 'PARTIALLY_POSTED', 'SENT_BACK', 'POSTED']);
  assert.ok(PAGE_SIZES.every((n) => n <= 100));
});

test('option labels prefer the name', () => {
  assert.equal(optionLabel({ code: 'MUM', name: 'Mumbai' }), 'Mumbai');
  assert.equal(optionLabel({ code: 'MUM', name: 'MUM' }), 'MUM');
  assert.equal(optionLabel({ code: 'A1' }), 'A1');
});
