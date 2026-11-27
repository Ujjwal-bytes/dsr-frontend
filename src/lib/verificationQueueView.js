// Verification Queue: the URL <-> filter mapping, the API parameters and display helpers (pure, unit-tested).
// The URL holds the APPLIED filters, so Back / Forward work and a filtered queue can be shared. A plain /checker/verification (the link
// used by the dashboards, the header bell, the sidebar and the DSR List) opens the default view: SUBMITTED DSRs, oldest business date first.
import { joinMulti } from './multiSelect.js';

// Tabs. The values are the same status sets the queue offered before the redesign; `key` is what the URL carries (absent = review).
export const QUEUE_TABS = [
  { key: 'review', label: 'To review', status: 'SUBMITTED' },
  { key: 'SENT_BACK', label: 'Sent back', status: 'SENT_BACK' },
  { key: 'POSTED', label: 'Posted', status: 'POSTED' },
  { key: 'all', label: 'All', status: 'SUBMITTED,SENT_BACK,POSTED' },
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
