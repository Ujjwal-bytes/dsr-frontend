// SAP Postings screen: Admin only (SAP_READ), the sidebar link and route follow it, status labels and filters, the SAP line of the DSR view.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle, fwd } from './appRender.testutil.js';
import { actionLabel, actionTone } from './labels.js';
import {
  sapStatusOf, sapStatusLabel, dsrSapSummary, canRetrySap, canMarkSapSent, needsCheckWarning, markSentError, sentTypes, attemptTone, SAP_STATUS_TONES, SAP_PAUSED_BANNER,
  parseSapQuery, sapSearch, sapApiParams, sapRangeError, prettyBody, attemptOutcome, retryHint, attemptTrigger, canResumeSap,
  attemptResultOf, attemptResultLabel, attemptBy, noResponseText, rowProblem, ATTEMPT_RESULTS, ATTEMPT_RESULT_TONES, SAP_LIST_STATUSES,
} from './sapPostingsView.js';

let sidebar; let app; let view;
test.before(async () => {
  [sidebar, app, view] = await Promise.all([
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { MemoryRouter } from 'react-router-dom';\nimport Sidebar from ${fwd('components/Sidebar.jsx')};\nexport const html = () => renderToStaticMarkup(<MemoryRouter initialEntries={['/dashboard']}><Sidebar /></MemoryRouter>);\n`),
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport App from ${fwd('App.jsx')};\nexport const html = () => renderToStaticMarkup(<App />);\n`),
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { MemoryRouter } from 'react-router-dom';\nimport DsrView from ${fwd('components/DsrView.jsx')};\nexport const html = (record) => renderToStaticMarkup(<MemoryRouter><DsrView data={{ record, details: [], attachments: [] }} /></MemoryRouter>);\n`),
  ]);
});

const LOOKUPS = ['OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'];
const USERS = {
  admin: { name: 'Admin', roleCode: 'ADMIN', permissions: [] },
  maker: { name: 'Maker', roleCode: 'OUTLET_MAKER', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ', ...LOOKUPS], outletAccess: [] },
  checker: { name: 'Checker', roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ', ...LOOKUPS] },
  viewer: { name: 'Viewer', roleCode: 'VIEWER', permissions: ['REPORT_READ', 'DSR_READ', ...LOOKUPS] },
  auditor: { name: 'Auditor', roleCode: 'AUDITOR', permissions: ['AUDIT_READ', 'USER_READ'] },
};
const as = (key, fn) => { globalThis.__user = USERS[key]; return fn(); };
const sapLink = (html) => /href="\/admin\/sap-postings"/.test(html);
const DENIED = /You do not have access to this page/;

test('sidebar: the SAP Postings link is shown to the Admin only', () => {
  assert.equal(sapLink(as('admin', () => sidebar.html())), true);
  for (const key of ['maker', 'checker', 'viewer', 'auditor']) assert.equal(sapLink(as(key, () => sidebar.html())), false, key);
});

test('page: /admin/sap-postings opens for the Admin and is refused to everyone else', () => {
  globalThis.__path = '/admin/sap-postings';
  const admin = as('admin', () => app.html());
  assert.doesNotMatch(admin, DENIED);
  assert.match(admin, /<h1[^>]*>SAP Postings<\/h1>/);
  for (const label of ['Status', 'Outlet', 'From \\(business date\\)', 'To \\(business date\\)']) assert.match(admin, new RegExp(`<span class="section-title">${label}</span>`), label);
  for (const key of ['maker', 'checker', 'viewer', 'auditor']) assert.match(as(key, () => app.html()), DENIED, key);
});

test('status: a DSR without sapStatus is Not sent; labels and retry rule', () => {
  assert.equal(sapStatusOf({}), 'NOT_SENT');
  assert.equal(sapStatusOf({ sapStatus: 'SENT' }), 'SENT');
  assert.equal(sapStatusOf({ sapStatus: 'WHATEVER' }), 'NOT_SENT');
  assert.deepEqual(['NOT_SENT', 'PENDING', 'SENT', 'FAILED', 'NEEDS_CHECK'].map(sapStatusLabel), ['Not sent', 'Pending', 'Sent', 'Failed', 'Needs check']);
  const admin = () => true;
  const noRetry = (p) => p !== 'SAP_RETRY';
  assert.equal(canRetrySap({ sapStatus: 'FAILED' }, admin), true);
  assert.equal(canRetrySap({ sapStatus: 'NEEDS_CHECK' }, admin), true);
  assert.equal(canRetrySap({ sapStatus: 'FAILED' }, noRetry), false);
  assert.equal(canRetrySap({ sapStatus: 'SENT' }, admin), false);
  assert.equal(canMarkSapSent({ sapStatus: 'NEEDS_CHECK' }, admin), true);
  assert.equal(canMarkSapSent({ sapStatus: 'FAILED' }, admin), false, 'a refused posting was not posted');
  assert.equal(canMarkSapSent({ sapStatus: 'NEEDS_CHECK' }, noRetry), false);
  assert.match(retryHint({ sapStatus: 'NEEDS_CHECK' }), /No automatic retry: the outcome is unknown/);
  // Nothing is retried on its own any more, even a FAILED leftover that still carries an old retry time.
  assert.equal(retryHint({ sapStatus: 'FAILED', sapNextAttemptAt: '2026-12-09T10:00:00Z' }), 'No automatic retry: fix the cause, then use Retry.');
  assert.match(retryHint({ sapStatus: 'FAILED' }), /No automatic retry/);
  assert.equal(retryHint({ sapStatus: 'SENT' }), '');
});

test('NEEDS_CHECK: the warning names the references; Mark as sent checks the numbers', () => {
  const rec = { _id: '6b0fa8d1c569ef62b1508d39', sapStatus: 'NEEDS_CHECK' };
  assert.equal(needsCheckWarning(rec), 'Check in SAP for Reference 6b0fa8d1c569ef62b1508d39 before retrying. SAP may already have posted it, and SAP does not refuse duplicates.');
  assert.equal(needsCheckWarning({ sapStatus: 'FAILED' }), '');
  assert.equal(markSentError({ revenueDocNumber: '1800000043', collectionDocNumber: '0240000038', fiscalYear: '2026' }), '');
  assert.match(markSentError({ revenueDocNumber: '1800000043' }), /collection document number/);
  assert.equal(markSentError({ revenueDocNumber: '1800000043' }, ['R']), '', 'only the types the attempt sent are required');
  assert.match(markSentError({}, []), /at least one/);
  assert.match(markSentError({ revenueDocNumber: '18000000431', collectionDocNumber: '1' }), /1 to 10 digits/);
  assert.match(markSentError({ revenueDocNumber: '1', collectionDocNumber: '2', fiscalYear: '26' }), /4 digits/);
  assert.deepEqual(sentTypes([{ requestPayload: null }, { requestPayload: { DocInputSet: [{ RecordType: 'R' }, { RecordType: 'R' }, { RecordType: 'C' }] } }]), ['R', 'C']);
  assert.deepEqual(sentTypes([]), []);
});

test('filters live in the URL; an unknown status is ignored; the range is checked', () => {
  const f = parseSapQuery(new URLSearchParams('status=FAILED&outletCode=O001&fromDate=2026-10-01&toDate=2026-10-31&search=nesco'));
  assert.deepEqual(f, { status: 'FAILED', result: '', revenueStatus: '', collectionStatus: '', outletCode: 'O001', fromDate: '2026-10-01', toDate: '2026-10-31', search: 'nesco' });
  assert.equal(parseSapQuery(new URLSearchParams('status=BOGUS')).status, '');
  assert.equal(sapSearch({ status: 'SENT', outletCode: '' }).toString(), 'status=SENT');
  assert.deepEqual(sapApiParams(f), { status: 'FAILED', outletCode: 'O001', fromDate: '2026-10-01', toDate: '2026-10-31' });
  assert.match(sapRangeError('2026-10-31', '2026-10-01'), /cannot be later/);
  assert.equal(sapRangeError('2026-10-01', '2026-10-31'), '');
});

test('details: JSON bodies are pretty-printed, other bodies shown as received; attempt outcome text', () => {
  assert.equal(prettyBody('{"d":{"DocNumber":"1"}}'), '{\n  "d": {\n    "DocNumber": "1"\n  }\n}');
  assert.equal(prettyBody('<html>Logon failed</html>'), '<html>Logon failed</html>');
  assert.equal(prettyBody(''), '');
  assert.equal(attemptOutcome({ success: true, revenueDocNumber: '1800000043', collectionDocNumber: '0240000038' }), 'Sent: revenue 1800000043, collection 0240000038');
  assert.equal(attemptOutcome({ success: false, errorKind: 'TIMEOUT', delivery: 'UNKNOWN' }), 'Needs check (no answer in time)');
  assert.equal(attemptTone({ success: false, delivery: 'UNKNOWN' }), SAP_STATUS_TONES.NEEDS_CHECK);
  assert.equal(attemptTone({ success: false, delivery: 'ANSWERED' }), SAP_STATUS_TONES.FAILED);
  assert.equal(attemptOutcome({ success: false, errorKind: 'VALIDATION' }), 'Blocked: nothing sent to SAP');
  assert.equal(attemptOutcome({ success: false, errorKind: 'TIMEOUT' }), 'Not reachable (no answer in time)');
  assert.equal(attemptOutcome({ success: false, delivery: 'ANSWERED', errorKind: 'BUSINESS' }), 'Refused by SAP');
});

test('audit actions read as words; sent is green, failed is red', () => {
  assert.equal(actionLabel('SAP_SENT'), 'Sent to SAP');
  assert.equal(actionLabel('SAP_FAILED'), 'SAP Posting Failed');
  assert.equal(actionLabel('SAP_RETRIED'), 'SAP Posting Retried');
  assert.equal(actionTone('SAP_SENT'), 'success');
  assert.equal(actionTone('SAP_FAILED'), 'danger');
  assert.equal(actionLabel('SAP_NEEDS_CHECK'), 'SAP Posting Needs Check');
  assert.equal(actionLabel('SAP_MARKED_SENT'), 'SAP Posting Marked as Sent');
  assert.equal(actionTone('SAP_NEEDS_CHECK'), 'warning');
  assert.equal(actionLabel('SAP_PAUSED'), 'SAP Sending Paused');
  assert.equal(actionTone('SAP_PAUSED'), 'danger');
  assert.equal(SAP_PAUSED_BANNER, 'SAP login failed - check SAP_USERNAME/SAP_PASSWORD. Sending is paused.');
  assert.equal(actionLabel('SAP_RESUMED'), 'SAP Sending Resumed');
});

test('attempts name what started them (the checker\'s Verify & Post, an Admin retry); Resume sending only while paused, for SAP_RETRY', () => {
  assert.equal(attemptTrigger({ trigger: 'POST', triggeredByName: 'Finance Checker' }), ' · Verify & Post by Finance Checker');
  assert.equal(attemptTrigger({ trigger: 'POST' }), ' · Verify & Post');
  assert.equal(attemptTrigger({ trigger: 'MANUAL_RETRY' }), ' · after Admin retry');
  assert.equal(attemptTrigger({ trigger: 'AUTO' }), '');
  assert.equal(attemptOutcome({ errorKind: 'PAUSED', delivery: 'NOT_SENT' }), 'Not reachable (sending paused)');
  const admin = (p) => p === 'SAP_RETRY';
  assert.equal(canResumeSap({ enabled: true, paused: true }, admin), true);
  assert.equal(canResumeSap({ enabled: true, paused: false }, admin), false);
  assert.equal(canResumeSap({ enabled: false, paused: true }, admin), false);
  assert.equal(canResumeSap({ enabled: true, paused: true }, () => false), false);
});

test('DSR view: no SAP field and no Template field; a Fiscal year field instead (SAP\'s when sent, else April-March from the business date)', () => {
  assert.equal(dsrSapSummary({ status: 'SUBMITTED', sapStatus: 'PENDING' }), null);
  assert.deepEqual(dsrSapSummary({ status: 'POSTED' }), { status: 'NOT_SENT', label: 'Not sent', revenueDocNumber: '', collectionDocNumber: '', reference: '' });
  globalThis.__user = USERS.checker;
  const base = { _id: 'x', status: 'POSTED', businessDate: '2027-02-15T00:00:00.000Z', outletCode: 'O001', collections: [], taxes: [], templateSnapshot: { templateName: 'Layout B', version: 3 } };
  for (const sapStatus of ['SENT', 'NOT_SENT', 'NEEDS_CHECK', 'FAILED', 'PENDING']) {
    const html = view.html({ ...base, sapStatus, sapFiscalYear: sapStatus === 'SENT' ? '2026' : undefined, sapRevenueDocNumber: sapStatus === 'SENT' ? '1800000043' : undefined });
    assert.doesNotMatch(html, /dsr-sap-status|dsr-sap-reference|>SAP</, sapStatus);
    assert.doesNotMatch(html, />Template<|Layout B|Legacy template/, sapStatus);
    assert.match(html, />Fiscal year</);
    assert.match(html, /data-testid="dsr-fiscal-year"[^>]*>2026</);
  }
  assert.match(view.html({ ...base, status: 'SUBMITTED', businessDate: '2026-12-01T00:00:00.000Z' }), /data-testid="dsr-fiscal-year"[^>]*>2026</);
  assert.match(view.html({ ...base, status: 'SUBMITTED', businessDate: '2027-04-01T00:00:00.000Z' }), /data-testid="dsr-fiscal-year"[^>]*>2027</);
});

test('SENDING (SAP being called) and attempts in progress or interrupted by a stopped server', () => {
  assert.equal(sapStatusOf({ sapStatus: 'SENDING' }), 'SENDING');
  assert.equal(sapStatusLabel('SENDING'), 'Sending');
  assert.equal(retryHint({ sapStatus: 'SENDING' }), 'Being sent to SAP right now.');
  assert.equal(canRetrySap({ sapStatus: 'SENDING' }, (p) => p === 'SAP_RETRY'), false);
  assert.equal(canMarkSapSent({ sapStatus: 'SENDING' }, (p) => p === 'SAP_RETRY'), false);
  assert.equal(attemptOutcome({ inProgress: true, delivery: undefined }), 'In progress');
  assert.equal(attemptTone({ inProgress: true }), SAP_STATUS_TONES.SENDING);
  assert.equal(attemptOutcome({ success: false, errorKind: 'INTERRUPTED', delivery: 'UNKNOWN' }), 'Needs check (the server stopped mid-way)');
  assert.equal(attemptTone({ success: false, errorKind: 'INTERRUPTED', delivery: 'UNKNOWN' }), SAP_STATUS_TONES.NEEDS_CHECK);
});

test('every attempt has a result (Sent, Refused, Blocked, Needs check, Not reachable): the server\'s, or for older attempts the same rule', () => {
  assert.deepEqual(ATTEMPT_RESULTS, ['SENT', 'REFUSED', 'BLOCKED', 'NEEDS_CHECK', 'UNREACHABLE']);
  assert.deepEqual(ATTEMPT_RESULTS.map(attemptResultLabel), ['Sent', 'Refused by SAP', 'Blocked', 'Needs check', 'Not reachable']);
  assert.equal(attemptResultOf({ result: 'REFUSED', success: false, delivery: 'ANSWERED' }), 'REFUSED');
  assert.equal(attemptResultOf({ result: 'BLOCKED' }), 'BLOCKED', 'the server\'s result wins');
  assert.equal(attemptResultOf({ inProgress: true, result: 'SENT' }), 'IN_PROGRESS');
  // older attempts (no result stored)
  assert.equal(attemptResultOf({ success: true }), 'SENT');
  assert.equal(attemptResultOf({ delivery: 'UNKNOWN', errorKind: 'TIMEOUT' }), 'NEEDS_CHECK');
  assert.equal(attemptResultOf({ delivery: 'NOT_SENT', errorKind: 'VALIDATION' }), 'BLOCKED');
  assert.equal(attemptResultOf({ delivery: 'ANSWERED', errorKind: 'BUSINESS' }), 'REFUSED');
  assert.equal(attemptResultOf({ delivery: 'ANSWERED', errorKind: 'AUTH' }), 'UNREACHABLE', 'a 401 on the POST: login refused, SAP did not process it');
  assert.equal(attemptResultOf({ delivery: 'NOT_SENT', errorKind: 'CSRF' }), 'UNREACHABLE');
  for (const r of ATTEMPT_RESULTS) assert.ok(ATTEMPT_RESULT_TONES[r], r);
  assert.equal(attemptTone({ result: 'BLOCKED' }), ATTEMPT_RESULT_TONES.BLOCKED);
  assert.equal(attemptTone({ result: 'UNREACHABLE' }), ATTEMPT_RESULT_TONES.UNREACHABLE);
  // who clicked, and what the response box says without an answer
  assert.equal(attemptBy({ trigger: 'POST', triggeredByName: 'Corporate Checker' }), 'Corporate Checker');
  assert.equal(attemptBy({ trigger: 'MANUAL_RETRY' }), 'SAP worker, after an Admin retry');
  assert.equal(attemptBy({ trigger: 'AUTO' }), 'SAP worker');
  assert.equal(noResponseText({ result: 'BLOCKED' }), 'Nothing was sent to SAP: our check blocked it.');
  assert.equal(noResponseText({ result: 'UNREACHABLE' }), 'No answer received from SAP.');
});

test('list: Not posted DSRs (only refused / blocked / not reached attempts) and the attempt-result filter in the URL', () => {
  assert.deepEqual(SAP_LIST_STATUSES, ['NOT_SENT', 'PENDING', 'SENDING', 'SENT', 'FAILED', 'NEEDS_CHECK', 'PARTIALLY_SENT', 'NOT_POSTED']);
  assert.equal(sapStatusOf({ sapStatus: 'NOT_POSTED' }), 'NOT_POSTED');
  assert.equal(sapStatusLabel('NOT_POSTED'), 'Not posted');
  assert.equal(canRetrySap({ sapStatus: 'NOT_POSTED' }, () => true), false, 'not posted: the checker posts it again, no Admin retry');
  assert.equal(dsrSapSummary({ status: 'SUBMITTED', sapStatus: 'NOT_POSTED' }), null);
  const f = parseSapQuery(new URLSearchParams('status=NOT_POSTED&result=REFUSED'));
  assert.deepEqual([f.status, f.result], ['NOT_POSTED', 'REFUSED']);
  assert.equal(parseSapQuery(new URLSearchParams('result=BOGUS')).result, '');
  assert.deepEqual(sapApiParams({ result: 'BLOCKED', status: '' }), { result: 'BLOCKED' });
  assert.equal(sapSearch({ result: 'UNREACHABLE' }).toString(), 'result=UNREACHABLE');
  assert.equal(rowProblem({ sapStatus: 'NOT_POSTED', lastAttempt: { result: 'REFUSED', message: 'Posting period 007 2026 is not open' } }), 'Posting period 007 2026 is not open');
  assert.equal(rowProblem({ sapStatus: 'FAILED', sapLastError: 'x' }), 'x');
  assert.match(rowProblem({ _id: 'abc', sapStatus: 'NEEDS_CHECK' }), /Check in SAP for Reference abc/);
  assert.equal(rowProblem({ sapStatus: 'SENT' }), '');
});

test('parts: a DSR posted part by part shows Revenue and Collection, each retried / marked as sent on its own; part filters in the URL', async () => {
  const v = await import('./sapPostingsView.js');
  const row = {
    _id: 'abc', sapStatus: 'FAILED', separateParts: true,
    parts: { R: { status: 'FAILED', lastError: 'Period not open', hasLines: true, attempts: 1 }, C: { status: 'SENT', docNumber: '0110000048', hasLines: true } },
  };
  const parts = v.partsOf(row);
  assert.deepEqual(parts.map((p) => [p.part, p.name, p.status]), [['R', 'Revenue', 'FAILED'], ['C', 'Collection', 'SENT']]);
  assert.deepEqual(v.partsOf({ ...row, parts: { ...row.parts, C: { status: '', hasLines: false } } }).map((p) => p.part), ['R'], 'a part without lines is not shown');
  assert.deepEqual(v.partsOf({ sapStatus: 'SENT', parts: { R: { status: 'SENT', hasLines: true, legacy: true } } }), [], 'posted before Lock: shown as one posting');
  const can = () => true;
  assert.deepEqual([v.canRetryPart(parts[0], can), v.canRetryPart(parts[1], can), v.canRetryPart(parts[0], () => false)], [true, false, false]);
  assert.equal(v.canMarkPartSent({ status: 'NEEDS_CHECK' }, can), true);
  assert.equal(v.canMarkPartSent(parts[0], can), false);
  assert.equal(v.rowProblem(row), 'Revenue: Period not open');
  assert.equal(v.rowProblem({ ...row, parts: { ...row.parts, R: { status: 'NEEDS_CHECK', hasLines: true } } }), 'Revenue: needs a check in SAP');
  assert.match(v.partNeedsCheckWarning(row, { name: 'Collection', status: 'NEEDS_CHECK' }), /Reference abc \(collection document\)/);
  assert.equal(v.markPartSentError({ docNumber: '' }, 'C'), 'Enter the collection document number.');
  assert.equal(v.markPartSentError({ docNumber: '01-1' }, 'R'), 'The revenue document number must be 1 to 10 digits.');
  assert.equal(v.markPartSentError({ docNumber: '0110000048', fiscalYear: '26' }, 'C'), 'The fiscal year must be 4 digits.');
  assert.equal(v.markPartSentError({ docNumber: '0110000048', fiscalYear: '2026' }, 'C'), '');
  assert.deepEqual(v.partRetryToast({ message: 'Revenue posted to SAP (document 1800000090).', data: { result: 'SENT' } }, 'R'), { tone: 'success', message: 'Revenue posted to SAP (document 1800000090).' });
  assert.deepEqual(v.partRetryToast({ message: 'x', sap: { message: 'Period not open' }, data: { result: 'REFUSED' } }, 'R'), { tone: 'error', message: 'Period not open' });
  assert.equal(v.sapStatusLabel('PARTIALLY_SENT'), 'Partially sent');
  const f = v.parseSapQuery(new URLSearchParams('revenueStatus=FAILED&collectionStatus=BOGUS'));
  assert.deepEqual([f.revenueStatus, f.collectionStatus], ['FAILED', '']);
  assert.deepEqual(v.sapApiParams({ revenueStatus: 'NEEDS_CHECK' }), { revenueStatus: 'NEEDS_CHECK' });
  assert.equal(v.attemptTrigger({ trigger: 'POST', part: 'C', triggeredByName: 'Corporate Checker' }), ' · Post Collection by Corporate Checker');
  assert.equal(v.attemptTrigger({ trigger: 'MANUAL_RETRY', part: 'R', triggeredByName: 'Admin' }), ' · Revenue, Admin retry by Admin');
  assert.equal(v.attemptBy({ trigger: 'MANUAL_RETRY', part: 'R', triggeredByName: 'Admin' }), 'Admin');
});
