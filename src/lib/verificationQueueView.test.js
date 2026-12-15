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
  assert.deepEqual(QUEUE_TABS.map((t) => t.status), ['SUBMITTED', 'LOCKED,PARTIALLY_POSTED', 'SENT_BACK', 'POSTED', 'SUBMITTED,LOCKED,PARTIALLY_POSTED,SENT_BACK,POSTED']);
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

test('SAP on: Lock, then Post Revenue / Post Collection; Unlock only while nothing is posted; the red box of a part SAP did not take; toasts', async () => {
  const { sapPostingOn, sapPostError, postResultToast, partPostToast, checkerActions, partStatusText, partBlockers } = await import('./verificationQueueView.js');
  assert.equal(sapPostingOn({ sapEnabled: true }), true);
  assert.equal(sapPostingOn({ sapEnabled: false }), false, 'SAP off: Verify & Post as before');
  assert.equal(sapPostingOn(null), false);

  const lines = { R: true, C: true };
  const view = (status, sapParts = null, extra = {}) => ({ record: { status }, sapEnabled: true, sapPartLines: lines, sapPartBlockers: { R: [], C: [] }, sapParts, ...extra });
  const part = (status, posted) => ({ status, posted });
  assert.deepEqual(checkerActions(view('SUBMITTED')), { lock: true, unlock: false, sendBack: true, verifyAndPost: false, parts: [] });
  assert.deepEqual(checkerActions({ ...view('SUBMITTED'), sapEnabled: false }), { lock: false, unlock: false, sendBack: true, verifyAndPost: true, parts: [] }, 'SAP off');
  assert.deepEqual(checkerActions(view('LOCKED', { R: part('NOT_SENT', false), C: part('FAILED', false) })), { lock: false, unlock: true, sendBack: false, verifyAndPost: false, parts: ['R', 'C'] });
  assert.deepEqual(checkerActions(view('PARTIALLY_POSTED', { R: part('SENT', true), C: part('NOT_SENT', false) })), { lock: false, unlock: false, sendBack: false, verifyAndPost: false, parts: ['C'] }, 'a posted part: no button, no Unlock');
  assert.deepEqual(checkerActions(view('LOCKED', { R: part('NEEDS_CHECK', true), C: part('NOT_SENT', false) })).unlock, false, 'NEEDS_CHECK counts as posted');
  assert.deepEqual(checkerActions(view('LOCKED', { R: part('NOT_SENT', false) }, { sapPartLines: { R: true, C: false } })).parts, ['R'], 'a part without lines: no button');
  assert.deepEqual(checkerActions(view('POSTED', { R: part('SENT', true), C: part('SENT', true) })).parts, []);
  assert.deepEqual(partBlockers({ sapPartBlockers: { C: ['GL missing for UPI.'] } }, 'C'), ['GL missing for UPI.']);
  assert.deepEqual(partBlockers(null, 'R'), []);
  assert.equal(partStatusText({ status: 'SENT', docNumber: '0110000048' }), 'Posted · 0110000048');
  assert.equal(partStatusText({ status: 'FAILED' }), 'Not posted (last try failed)');

  const answer = (status, data) => ({ response: { status, data } });
  assert.deepEqual(sapPostError(answer(422, { message: 'SAP refused the revenue part, so it was not posted: WBS element NF/WBS/01 does not exist', sap: { outcome: 'REFUSED', part: 'R', message: 'WBS element NF/WBS/01 does not exist' } })),
    { outcome: 'REFUSED', part: 'R', message: 'WBS element NF/WBS/01 does not exist' }, 'SAP\'s own message, as it came');
  assert.deepEqual(sapPostError(answer(503, { message: 'SAP is not reachable right now. Please try again later.', sap: { outcome: 'UNREACHABLE', part: 'C', message: 'SAP is not reachable right now. Please try again later.' } })),
    { outcome: 'UNREACHABLE', part: 'C', message: 'SAP is not reachable right now. Please try again later.' });
  assert.equal(sapPostError(answer(400, { message: 'Cannot post collection: GL missing', errors: ['GL missing'] })), null, 'the quick check is not a SAP answer');
  assert.equal(sapPostError(answer(409, { message: 'This DSR is being posted to SAP right now.' })), null);
  assert.equal(sapPostError(new Error('Network Error')), null);

  assert.deepEqual(partPostToast({ data: { message: 'Revenue posted to SAP (document 1800000090).', data: { sapRevenueStatus: 'SENT' } } }, 'R'),
    { tone: 'success', message: 'Revenue posted to SAP (document 1800000090).' });
  assert.deepEqual(partPostToast({ data: { message: 'Collection was sent to SAP but no answer was received. Admin will verify in SAP.', data: { sapCollectionStatus: 'NEEDS_CHECK' } } }, 'C'),
    { tone: 'warning', message: 'Collection was sent to SAP but no answer was received. Admin will verify in SAP.' });
  assert.deepEqual(postResultToast({ data: { message: 'DSR posted successfully and locked for modification', data: { sapStatus: 'NOT_SENT' } } }),
    { tone: 'success', message: 'DSR verified and posted.' }, 'SAP off: unchanged');
});
