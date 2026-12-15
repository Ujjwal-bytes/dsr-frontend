// SAP Postings screen and the SAP line of the DSR view (pages/admin/SapPostings.jsx, components/DsrView.jsx). Pure functions, unit-tested in
// sapPostingsView.test.js. The server decides everything (backend/src/controllers/sapController.js); this file reads the URL and formats answers.

// NEEDS_CHECK: the document was sent but the outcome is unknown (timeout, SAP error after the POST). SAP has no duplicate check, so nothing is resent
// on its own: an Admin checks SAP for the references, then retries or marks it as sent.
// SENDING: SAP is being called right now (seconds). Left by a stopped server, it becomes NEEDS_CHECK at the worker's next pass.
export const SAP_STATUSES = ['NOT_SENT', 'PENDING', 'SENDING', 'SENT', 'FAILED', 'NEEDS_CHECK'];
// The SAP Postings list also shows NOT_POSTED: a DSR whose post attempts did not post anything (refused by SAP, blocked by our check, SAP not
// reached). It is SUBMITTED or LOCKED, or was sent back since. PARTIALLY_SENT: a DSR posted part by part with one part in SAP and the other not yet.
// A DSR posted part by part (separateParts) is listed by its parts: SENDING, NEEDS_CHECK, FAILED (a part), else SENT (every part), PARTIALLY_SENT, NOT_POSTED.
export const SAP_LIST_STATUSES = [...SAP_STATUSES, 'PARTIALLY_SENT', 'NOT_POSTED'];
export const SAP_STATUS_LABELS = { NOT_SENT: 'Not sent', PENDING: 'Pending', SENDING: 'Sending', SENT: 'Sent', FAILED: 'Failed', NEEDS_CHECK: 'Needs check', PARTIALLY_SENT: 'Partially sent', NOT_POSTED: 'Not posted' };
export const SAP_STATUS_TONES = {
  NOT_POSTED: 'bg-white text-rose-800 ring-1 ring-inset ring-rose-300',
  NOT_SENT: 'bg-slate-100 text-slate-600',
  PENDING: 'bg-amber-50 text-amber-800',
  SENDING: 'bg-sky-50 text-sky-800',
  SENT: 'bg-primary-100 text-primary-800',
  FAILED: 'bg-rose-50 text-rose-700',
  NEEDS_CHECK: 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300',
  PARTIALLY_SENT: 'bg-primary-50 text-primary-800 ring-1 ring-inset ring-primary-300',
};

// ---- Parts (a DSR posted part by part: Revenue = R document, Collection = C document) -----------------------------------------------------------
// The server sends `separateParts` and `parts` ({ R, C }: status, posted, docNumber, fiscalYear, attempts, lastError, hasLines, legacy) on every row.
export const PART_KEYS = ['R', 'C'];
export const PART_NAMES = { R: 'Revenue', C: 'Collection' };
export const PART_STATUSES = ['NOT_SENT', 'SENDING', 'SENT', 'FAILED', 'NEEDS_CHECK'];
export const partName = (part) => PART_NAMES[part] || '';
// The parts of a DSR posted part by part that have lines (a part without lines has nothing to send), else [] (a single-post DSR).
export const partsOf = (record) => (record && record.separateParts && record.parts
  ? PART_KEYS.filter((p) => record.parts[p] && record.parts[p].hasLines).map((p) => ({ part: p, name: PART_NAMES[p], ...record.parts[p], status: record.parts[p].status || 'NOT_SENT' }))
  : []);
export const canRetryPart = (part, hasPermission) => Boolean(part) && ['FAILED', 'NEEDS_CHECK'].includes(part.status) && Boolean(hasPermission && hasPermission('SAP_RETRY'));
export const canMarkPartSent = (part, hasPermission) => Boolean(part) && part.status === 'NEEDS_CHECK' && Boolean(hasPermission && hasPermission('SAP_RETRY'));
export const partNeedsCheckWarning = (record, part) => (part && part.status === 'NEEDS_CHECK'
  ? `Check in SAP for Reference ${(record && record._id) || '(none)'} (${part.name.toLowerCase()} document) before retrying. SAP may already have posted it, and SAP does not refuse duplicates.`
  : '');
// Mark a part as sent: its document number (1 to 10 digits, leading zeros kept) and optionally the fiscal year. Returns an error message or ''.
export const markPartSentError = ({ docNumber = '', fiscalYear = '' } = {}, part = 'R') => {
  const n = docNumber.trim(); const y = fiscalYear.trim();
  const what = `${partName(part).toLowerCase()} document number`;
  if (!n) return `Enter the ${what}.`;
  if (!/^\d{1,10}$/.test(n)) return `The ${what} must be 1 to 10 digits.`;
  if (y && !/^\d{4}$/.test(y)) return 'The fiscal year must be 4 digits.';
  return '';
};
// The toast after an Admin retry of a part (sent at once): { tone, message }.
export const partRetryToast = (body = {}, part = 'R') => {
  const result = body.data && body.data.result;
  if (result === 'SENT') return { tone: 'success', message: body.message || `${partName(part)} posted to SAP.` };
  if (result === 'NEEDS_CHECK') return { tone: 'warning', message: body.message || `${partName(part)} was sent to SAP but no answer was received.` };
  return { tone: 'error', message: (body.sap && body.sap.message) || body.message || `${partName(part)} was not posted.` };
};

// A DSR without sapStatus (posted before the integration, or while it was off) is "Not sent".
export const sapStatusOf = (record) => (record && SAP_LIST_STATUSES.includes(record.sapStatus) ? record.sapStatus : 'NOT_SENT');
export const sapStatusLabel = (status) => SAP_STATUS_LABELS[status] || SAP_STATUS_LABELS.NOT_SENT;

// The SAP line of the DSR view: shown for POSTED DSRs only.
export const dsrSapSummary = (record) => {
  if (!record || record.status !== 'POSTED') return null;
  const status = sapStatusOf(record);
  return {
    status, label: sapStatusLabel(status),
    revenueDocNumber: record.sapRevenueDocNumber || '', collectionDocNumber: record.sapCollectionDocNumber || '',
    // The Reference in SAP (UUID of both documents) is the DSR _id; shown once the DSR has gone to SAP's queue.
    reference: status === 'NOT_SENT' ? '' : String(record._id || ''),
  };
};

// Shown while sending is paused after SAP answered 401 (login failed); an Admin Resume (or Retry) lifts it.
export const SAP_PAUSED_BANNER = 'SAP login failed - check SAP_USERNAME/SAP_PASSWORD. Sending is paused.';

const canAct = (hasPermission) => Boolean(hasPermission && hasPermission('SAP_RETRY'));
// Resume sending: only while paused and SAP is on.
export const canResumeSap = (settings, hasPermission) => Boolean(settings && settings.enabled && settings.paused) && canAct(hasPermission);
export const canRetrySap = (record, hasPermission) => ['FAILED', 'NEEDS_CHECK'].includes(sapStatusOf(record)) && canAct(hasPermission);
export const canMarkSapSent = (record, hasPermission) => sapStatusOf(record) === 'NEEDS_CHECK' && canAct(hasPermission);

// The warning of a NEEDS_CHECK posting: the Reference (the DSR _id, on both documents) to look for in SAP before doing anything.
export const needsCheckWarning = (record) => {
  if (sapStatusOf(record) !== 'NEEDS_CHECK') return '';
  return `Check in SAP for Reference ${record._id || '(none)'} before retrying. SAP may already have posted it, and SAP does not refuse duplicates.`;
};

// Mark as sent: SAP document numbers are 1 to 10 digits (leading zeros kept), the fiscal year 4 digits (optional). `types` = the document types the
// last attempt sent ('R', 'C'); each needs its number. Returns an error message or ''.
export const markSentError = ({ revenueDocNumber = '', collectionDocNumber = '', fiscalYear = '' } = {}, types = ['R', 'C']) => {
  const r = revenueDocNumber.trim(); const c = collectionDocNumber.trim(); const y = fiscalYear.trim();
  if (types.includes('R') && !r) return 'Enter the revenue document number.';
  if (types.includes('C') && !c) return 'Enter the collection document number.';
  if (!r && !c) return 'Enter at least one SAP document number.';
  if (r && !/^\d{1,10}$/.test(r)) return 'The revenue document number must be 1 to 10 digits.';
  if (c && !/^\d{1,10}$/.test(c)) return 'The collection document number must be 1 to 10 digits.';
  if (y && !/^\d{4}$/.test(y)) return 'The fiscal year must be 4 digits.';
  return '';
};
// The document types (R / C) of the newest attempt that has a payload.
export const sentTypes = (attempts = []) => {
  const a = attempts.find((x) => x && x.requestPayload && Array.isArray(x.requestPayload.DocInputSet));
  return a ? [...new Set(a.requestPayload.DocInputSet.map((l) => l.RecordType))].filter((t) => t === 'R' || t === 'C') : [];
};

// ---- Filters in the URL -------------------------------------------------------------------------------------------------------------------------
// result: the DSRs with at least one attempt of that result (ATTEMPT_RESULTS).
// revenueStatus / collectionStatus: a part's status (a single-post DSR: its SAP status for both parts).
export const SAP_FILTER_KEYS = ['status', 'result', 'revenueStatus', 'collectionStatus', 'outletCode', 'fromDate', 'toDate', 'search'];

export const parseSapQuery = (params) => {
  const f = Object.fromEntries(SAP_FILTER_KEYS.map((k) => [k, (params.get(k) || '').trim()]));
  if (f.status && !SAP_LIST_STATUSES.includes(f.status)) f.status = '';
  if (f.result && !ATTEMPT_RESULTS.includes(f.result)) f.result = '';
  for (const k of ['revenueStatus', 'collectionStatus']) if (f[k] && !PART_STATUSES.includes(f[k])) f[k] = '';
  return f;
};
export const sapSearch = (filters = {}) => {
  const q = new URLSearchParams();
  for (const k of SAP_FILTER_KEYS) if (filters[k]) q.set(k, filters[k]);
  return q;
};
// What the list request sends (search goes through the paged list's own debounced search).
export const sapApiParams = (filters = {}) => Object.fromEntries(['status', 'result', 'revenueStatus', 'collectionStatus', 'outletCode', 'fromDate', 'toDate'].filter((k) => filters[k]).map((k) => [k, filters[k]]));
export const sapRangeError = (fromDate, toDate) => (fromDate && toDate && fromDate > toDate ? 'From date cannot be later than To date.' : '');

// ---- Details ------------------------------------------------------------------------------------------------------------------------------------
// SAP's answer as received: pretty-printed when it is JSON, otherwise as it is.
export const prettyBody = (body) => {
  if (body === undefined || body === null || body === '') return '';
  if (typeof body !== 'string') return JSON.stringify(body, null, 2);
  try { return JSON.stringify(JSON.parse(body), null, 2); } catch { return body; }
};

// ---- Attempts -----------------------------------------------------------------------------------------------------------------------------------
// The result of one attempt (backend services/sap/attemptResult.js). The server sends `result`; attempts saved before it existed get it from their
// other fields, the same way. IN_PROGRESS: SAP is being called right now.
export const ATTEMPT_RESULTS = ['SENT', 'REFUSED', 'BLOCKED', 'NEEDS_CHECK', 'UNREACHABLE'];
export const ATTEMPT_RESULT_LABELS = { SENT: 'Sent', REFUSED: 'Refused by SAP', BLOCKED: 'Blocked', NEEDS_CHECK: 'Needs check', UNREACHABLE: 'Not reachable', IN_PROGRESS: 'In progress' };
export const ATTEMPT_RESULT_TONES = {
  SENT: SAP_STATUS_TONES.SENT,
  REFUSED: SAP_STATUS_TONES.FAILED,
  BLOCKED: 'bg-orange-50 text-orange-800 ring-1 ring-inset ring-orange-200',
  NEEDS_CHECK: SAP_STATUS_TONES.NEEDS_CHECK,
  UNREACHABLE: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-300',
  IN_PROGRESS: SAP_STATUS_TONES.SENDING,
};
export const attemptResultOf = (a) => {
  if (!a) return '';
  if (a.inProgress) return 'IN_PROGRESS';
  if (ATTEMPT_RESULTS.includes(a.result)) return a.result;
  if (a.success) return 'SENT';
  if (a.delivery === 'UNKNOWN') return 'NEEDS_CHECK';
  if (a.errorKind === 'VALIDATION') return 'BLOCKED';
  if (a.delivery === 'ANSWERED' && a.errorKind !== 'AUTH') return 'REFUSED';
  return 'UNREACHABLE';
};
export const attemptResultLabel = (result) => ATTEMPT_RESULT_LABELS[result] || '';

// Why an attempt did not reach SAP, or why its outcome is unknown (short, after the result).
export const ERROR_KIND_REASONS = {
  NETWORK: 'connection failed', TIMEOUT: 'no answer in time', TLS: 'certificate problem', AUTH: 'login refused', CSRF: 'CSRF token refused',
  SERVER: 'SAP server error', UNKNOWN: 'unexpected answer', CONFIG: 'SAP settings incomplete', PAUSED: 'sending paused', INTERRUPTED: 'the server stopped mid-way',
};
// What started an attempt: the checker's Verify & Post (named), an Admin retry, or the SAP worker (nothing shown).
// A part's attempt (a.part R / C) names the part: "Post Revenue by ...", "Revenue, Admin retry by ...".
export const attemptTrigger = (a) => {
  const part = a && a.part ? partName(a.part) : '';
  if (a && a.trigger === 'POST') return ` · ${part ? `Post ${part}` : 'Verify & Post'}${a.triggeredByName ? ` by ${a.triggeredByName}` : ''}`;
  if (a && a.trigger === 'MANUAL_RETRY') return part ? ` · ${part}, Admin retry${a.triggeredByName ? ` by ${a.triggeredByName}` : ''}` : ' · after Admin retry';
  return '';
};
// Who clicked: the checker for Verify & Post; Admin retries and leftovers were sent by the SAP worker.
export const attemptBy = (a) => {
  if (a && a.trigger === 'POST') return a.triggeredByName || 'A checker';
  if (a && a.trigger === 'MANUAL_RETRY' && a.part) return a.triggeredByName || 'An Admin';
  if (a && a.trigger === 'MANUAL_RETRY') return 'SAP worker, after an Admin retry';
  return 'SAP worker';
};
// The badge text of one attempt.
export const attemptOutcome = (a) => {
  const result = attemptResultOf(a);
  if (result === 'SENT') {
    const docs = [a.revenueDocNumber && `revenue ${a.revenueDocNumber}`, a.collectionDocNumber && `collection ${a.collectionDocNumber}`].filter(Boolean);
    return `Sent${docs.length ? `: ${docs.join(', ')}` : ''}`;
  }
  if (result === 'BLOCKED') return 'Blocked: nothing sent to SAP';
  const reason = ['NEEDS_CHECK', 'UNREACHABLE'].includes(result) ? ERROR_KIND_REASONS[a.errorKind] : '';
  return `${attemptResultLabel(result) || 'Failed'}${reason ? ` (${reason})` : ''}`;
};
export const attemptTone = (a) => ATTEMPT_RESULT_TONES[attemptResultOf(a)] || SAP_STATUS_TONES.FAILED;
// What the response box says when there is no answer to show.
export const noResponseText = (a) => {
  const result = attemptResultOf(a);
  if (result === 'BLOCKED') return 'Nothing was sent to SAP: our check blocked it.';
  if (result === 'IN_PROGRESS') return 'Waiting for SAP\'s answer.';
  return 'No answer received from SAP.';
};

// The problem shown in a list row: SAP's refusal, the blocked reasons or the failure of the newest attempt; the warning of a NEEDS_CHECK posting.
export const rowProblem = (r) => {
  const parts = partsOf(r);
  if (parts.length) {
    return parts.map((p) => (p.status === 'NEEDS_CHECK' ? `${p.name}: needs a check in SAP` : p.status === 'FAILED' && p.lastError ? `${p.name}: ${p.lastError}` : ''))
      .filter(Boolean).join(' · ') || (sapStatusOf(r) === 'NOT_POSTED' ? (r.lastAttempt && r.lastAttempt.message) || '' : '');
  }
  const status = sapStatusOf(r);
  if (status === 'NEEDS_CHECK') return needsCheckWarning(r);
  if (status === 'FAILED') return r.sapLastError || '';
  if (status === 'NOT_POSTED') return (r.lastAttempt && r.lastAttempt.message) || '';
  return '';
};

// What happens next to a posting. Nothing is retried automatically: an Admin retries.
export const retryHint = (record) => {
  if (partsOf(record).length) {
    return 'Posted part by part: nothing is retried automatically. Retry sends a FAILED or NEEDS_CHECK part again at once; check SAP first for a NEEDS_CHECK part.';
  }
  const status = sapStatusOf(record);
  if (status === 'PENDING') return 'Waiting for the next run of the SAP worker (every minute).';
  if (status === 'SENDING') return 'Being sent to SAP right now.';
  if (status === 'NEEDS_CHECK') return 'No automatic retry: the outcome is unknown. Check SAP, then use Retry (not posted) or Mark as sent (posted).';
  if (status !== 'FAILED') return '';
  return 'No automatic retry: fix the cause, then use Retry.';
};
