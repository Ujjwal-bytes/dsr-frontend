// Verification Queue: the URL <-> filter mapping, the API parameters and display helpers (pure, unit-tested).
// The URL holds the APPLIED filters, so Back / Forward work and a filtered queue can be shared. A plain /checker/verification (the link
// used by the dashboards, the header bell, the sidebar and the DSR List) opens the default view: SUBMITTED DSRs, oldest business date first.
import { joinMulti } from './multiSelect.js';

// Tabs. The values are the same status sets the queue offered before the redesign; `key` is what the URL carries (absent = review).
export const QUEUE_TABS = [
  { key: 'review', label: 'To review', status: 'SUBMITTED' },
  { key: 'LOCKED', label: 'Locked for SAP', status: 'LOCKED,PARTIALLY_POSTED' }, // SAP on: locked, posting part by part
  { key: 'SENT_BACK', label: 'Sent back', status: 'SENT_BACK' },
  { key: 'POSTED', label: 'Posted', status: 'POSTED' },
  { key: 'all', label: 'All', status: 'SUBMITTED,LOCKED,PARTIALLY_POSTED,SENT_BACK,POSTED' },
];
export const DEFAULT_TAB = 'review';

// Query parameters the queue understands. The date range is the Business Date (GET /dsr default date type).
export const FILTER_KEYS = ['search', 'fromDate', 'toDate', 'businessAreaCode', 'locationCode', 'brandCode'];
export const EMPTY_FILTERS = { tab: DEFAULT_TAB, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])) };
// Behind "More filters". Search and the business-date range are always visible. All three are multi-select (comma-separated codes,
// lib/multiSelect), read by GET /dsr as "any of".
export const SECONDARY_FILTERS = ['businessAreaCode', 'locationCode', 'brandCode'];
export const MULTI_FILTERS = SECONDARY_FILTERS;

export const PAGE_SIZES = [20, 50, 100]; // the server caps a page at 100

// "SUBMITTED" in a link is the default tab too; anything unknown falls back to it.
export const resolveTab = (value) => (QUEUE_TABS.some((t) => t.key === value && t.key !== DEFAULT_TAB) ? value : DEFAULT_TAB);
export const tabOf = (key) => QUEUE_TABS.find((t) => t.key === key) || QUEUE_TABS[0];

// URLSearchParams (or anything with .get) -> filters.
export const parseQueueQuery = (params) => ({
  tab: resolveTab(params.get('status')),
  ...Object.fromEntries(FILTER_KEYS.map((k) => [k, MULTI_FILTERS.includes(k) ? joinMulti(params.get(k) || '') : params.get(k) || ''])),
});

// Filters -> query string. Empty values and the default tab are left out, so the plain queue link stays plain.
export const queueSearch = (filters = {}) => {
  const q = new URLSearchParams();
  const tab = resolveTab(filters.tab);
  if (tab !== DEFAULT_TAB) q.set('status', tab);
  for (const k of FILTER_KEYS) {
    const v = typeof filters[k] === 'string' ? filters[k].trim() : filters[k];
    if (v) q.set(k, v);
  }
  return q.toString();
};

// Filters -> GET /dsr parameters (status is sent separately by usePagedList).
export const queueApiParams = (filters) => {
  const p = {};
  for (const k of FILTER_KEYS) {
    const v = (filters[k] || '').trim();
    if (v) p[k] = v;
  }
  return p;
};

const norm = (f, k) => (k === 'tab' ? resolveTab(f.tab) : (f[k] || '').trim());
export const sameFilters = (a, b) => ['tab', ...FILTER_KEYS].every((k) => norm(a, k) === norm(b, k));

// True when search or a filter narrows the list (the tab alone does not).
export const isFiltered = (filters) => FILTER_KEYS.some((k) => norm(filters, k));
export const secondaryCount = (filters) => SECONDARY_FILTERS.filter((k) => norm(filters, k)).length;

// Where a DSR stands from the Checker's point of view. A SUBMITTED DSR that was verified (POST /verify) but not posted is still the
// Checker's work (Verify & Post finishes it), so it stays in "To review" and is labelled separately.
export const reviewStage = (r = {}) => {
  if (r.status === 'SUBMITTED') return r.verifiedAt ? { key: 'verified', label: 'Verified · not posted' } : { key: 'review', label: 'Awaiting review' };
  if (r.status === 'LOCKED') return { key: 'locked', label: 'Locked · not posted' };
  if (r.status === 'PARTIALLY_POSTED') return { key: 'partiallyPosted', label: 'Partially posted' };
  if (r.status === 'SENT_BACK') return { key: 'sentBack', label: 'Sent back' };
  if (r.status === 'POSTED') return { key: 'posted', label: 'Posted' };
  return { key: 'other', label: r.status || '—' };
};

// How long the DSR has waited in its current stage ("Today", "1 day", "3 days"); the hours go in the tooltip.
export const waitingFor = (workflow) => {
  if (!workflow || workflow.calendarDays === null || workflow.calendarDays === undefined) return null;
  const d = workflow.calendarDays;
  const text = d === 0 ? 'Today' : d === 1 ? '1 day' : `${d} days`;
  const hours = workflow.elapsedHours === null || workflow.elapsedHours === undefined ? '' : `${workflow.elapsedHours} h`;
  return { text, days: d, title: [workflow.label, hours && `${hours} in this stage`].filter(Boolean).join(' · ') };
};

// Maker-checker: whoever created, last edited or submitted the DSR cannot send it back, verify or post it. The server is authoritative
// (it also checks the audit history); this only lets the queue say so up front.
const idOf = (v) => String(v?._id || v || '');
export const isOwnDsr = (r, userId) => Boolean(r && userId && [r.createdBy, r.updatedBy, r.submittedBy].some((v) => idOf(v) === String(userId)));

// ---- Posting to SAP part by part (SAP on; backend services/sap/sapPostPart.js) ---------------------------------------------------------------------
// SAP on: the checker Locks a SUBMITTED DSR, then posts Revenue and Collection separately ("Post Revenue", "Post Collection"; no "post both").
// The DSR view carries `sapEnabled`, and for a SUBMITTED / LOCKED / PARTIALLY_POSTED DSR `sapPartLines` ({ R, C }: the part has something to send),
// `sapPartBlockers` ({ R, C }: what stops that part, [] when nothing) and `sapParts` (per part: status, posted, docNumber, ...; null before the Lock).
// SAP off: none of this; Verify & Post works as before.
export const PART_KEYS = ['R', 'C'];
export const PART_NAMES = { R: 'Revenue', C: 'Collection' };
export const PART_PATHS = { R: 'revenue', C: 'collection' };
export const LOCKED_STATUSES = ['LOCKED', 'PARTIALLY_POSTED'];

export const sapPostingOn = (detail) => Boolean(detail && detail.sapEnabled);
export const isLockedForPosting = (record) => LOCKED_STATUSES.includes(record && record.status);
const partOf = (detail, p) => (detail && detail.sapParts && detail.sapParts[p]) || null;
export const isPartPosted = (detail, p) => Boolean(partOf(detail, p) && partOf(detail, p).posted);
export const anyPartPosted = (detail) => PART_KEYS.some((p) => isPartPosted(detail, p));
export const partHasLines = (detail, p) => Boolean(detail && detail.sapPartLines && detail.sapPartLines[p]);
export const partBlockers = (detail, p) => (detail && detail.sapPartBlockers && detail.sapPartBlockers[p]) || [];

// What the checker can do with the DSR shown: { lock, unlock, sendBack, verifyAndPost, parts: [R/C that can be posted now] }.
// Lock: SUBMITTED with SAP on. Unlock: LOCKED with no part posted (a NEEDS_CHECK part counts as posted). Send back: only when not locked.
// A part can be posted while the DSR is LOCKED / PARTIALLY_POSTED, when it has lines and was not posted (NOT_SENT, or FAILED: SAP refused it or was not reached).
export const checkerActions = (detail) => {
  const record = (detail && detail.record) || {};
  const sap = sapPostingOn(detail);
  const locked = isLockedForPosting(record);
  const submitted = record.status === 'SUBMITTED';
  return {
    lock: sap && submitted,
    unlock: sap && record.status === 'LOCKED' && !anyPartPosted(detail),
    sendBack: submitted,
    verifyAndPost: !sap && submitted,
    parts: sap && locked ? PART_KEYS.filter((p) => partHasLines(detail, p) && !isPartPosted(detail, p)) : [],
  };
};

// The status text of a part for the checker: "Posted · 1800000090", "Refused by SAP / not reached (try again)", "Not posted", ...
export const PART_STATUS_TEXT = { NOT_SENT: 'Not posted', SENDING: 'Being sent', SENT: 'Posted', FAILED: 'Not posted (last try failed)', NEEDS_CHECK: 'Sent, no answer: Admin checks SAP' };
export const partStatusText = (part) => {
  if (!part) return '';
  const text = PART_STATUS_TEXT[part.status] || part.status || '';
  return part.status === 'SENT' && part.docNumber ? `${text} · ${part.docNumber}` : text;
};

// A part post SAP did not take: { outcome: 'REFUSED' | 'UNREACHABLE', part, message } from the error answer, else null.
// REFUSED carries SAP's own message; UNREACHABLE the server's "SAP is not reachable right now. Please try again later."
export const sapPostError = (err) => {
  const sap = err && err.response && err.response.data && err.response.data.sap;
  if (!sap || !['REFUSED', 'UNREACHABLE'].includes(sap.outcome)) return null;
  return { outcome: sap.outcome, part: sap.part || '', message: String(sap.message || err.response.data.message || '') };
};

// The toast after a successful part post: { tone, message }. A part sent without an answer (NEEDS_CHECK) is a warning: an Admin verifies in SAP.
export const partPostToast = (response, part) => {
  const data = (response && response.data) || {};
  const status = data.data && data.data[`sap${PART_NAMES[part]}Status`];
  if (status === 'NEEDS_CHECK') return { tone: 'warning', message: data.message || `${PART_NAMES[part]} was sent to SAP but no answer was received. Admin will verify in SAP.` };
  return { tone: 'success', message: data.message || `${PART_NAMES[part]} posted to SAP.` };
};

// SAP off: the toast after Verify & Post (the DSR is POSTED, nothing sent to SAP).
export const postResultToast = () => ({ tone: 'success', message: 'DSR verified and posted.' });
