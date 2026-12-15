// DSR List: the URL <-> filter mapping, the API parameters and display helpers (pure, unit-tested).
// The URL is the single source of truth for the APPLIED filters, so links from the dashboards and the Reports page
// (/outlet/dsr?status=SENT_BACK, ?search=<outlet code>&fromDate=…&toDate=…) open the list already filtered, and Back / Forward work.
import { DATE_TYPE_LABELS } from './dsrFilters.js';
import { joinMulti } from './multiSelect.js';

// Query parameters the list understands (GET /dsr reads the same names).
export const FILTER_KEYS = ['search', 'status', 'dateType', 'fromDate', 'toDate', 'locationCode', 'brandCode', 'businessAreaCode'];
export const DEFAULT_DATE_TYPE = 'businessDate';
export const EMPTY_FILTERS = { ...Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])), dateType: DEFAULT_DATE_TYPE };
// Behind "More filters". Search, status and the date range are always visible. All three are multi-select: a comma-separated list of
// codes (lib/multiSelect), which GET /dsr reads as "any of".
export const SECONDARY_FILTERS = ['locationCode', 'brandCode', 'businessAreaCode'];
export const MULTI_FILTERS = SECONDARY_FILTERS;

// The statuses a DSR moves through (PENDING exists in the model but is never assigned, so it is not offered).
export const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'SAVED', label: 'Saved' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'LOCKED', label: 'Locked' },
  { value: 'PARTIALLY_POSTED', label: 'Partially posted' },
  { value: 'SENT_BACK', label: 'Sent back' },
  { value: 'POSTED', label: 'Posted' },
];

export const PAGE_SIZES = [20, 50, 100]; // the server caps a page at 100

// URLSearchParams (or anything with .get) -> filters. An unknown date type falls back to Business Date (as before).
export const parseListQuery = (params) => {
  const f = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']));
  if (!DATE_TYPE_LABELS[f.dateType]) f.dateType = DEFAULT_DATE_TYPE;
  for (const k of MULTI_FILTERS) f[k] = joinMulti(f[k]); // "DEL, BLR" in a link reads as the same selection as "BLR,DEL"
  return f;
};

// Filters -> query string. Empty values and the default date type are left out, so links stay short and stable.
export const listSearch = (filters = {}) => {
  const q = new URLSearchParams();
  for (const k of FILTER_KEYS) {
    const v = typeof filters[k] === 'string' ? filters[k].trim() : filters[k];
    if (!v || (k === 'dateType' && v === DEFAULT_DATE_TYPE)) continue;
    q.set(k, v);
  }
  return q.toString();
};

// Filters -> GET /dsr parameters. Same semantics as before the redesign: dates are sent as chosen (an inverted range is refused by the
// server with a clear message), the date type only travels with a date, and Outlet Makers are limited to the outlet chosen in the header.
export const apiParams = (filters, { outletId } = {}) => {
  const p = {};
  if (outletId) p.outletId = outletId;
  const search = (filters.search || '').trim();
  if (search) p.search = search;
  if (filters.status) p.status = filters.status;
  if (filters.fromDate) p.fromDate = filters.fromDate;
  if (filters.toDate) p.toDate = filters.toDate;
  if ((filters.fromDate || filters.toDate) && filters.dateType && filters.dateType !== DEFAULT_DATE_TYPE) p.dateType = filters.dateType;
  for (const k of SECONDARY_FILTERS) if (filters[k]) p[k] = filters[k];
  return p;
};

const norm = (f, k) => (k === 'dateType' ? f[k] || DEFAULT_DATE_TYPE : (f[k] || '').trim());
export const sameFilters = (a, b) => FILTER_KEYS.every((k) => norm(a, k) === norm(b, k));

// True when anything narrows the list (the date type alone does not).
export const isFiltered = (filters) => FILTER_KEYS.some((k) => k !== 'dateType' && norm(filters, k));

export const secondaryCount = (filters) => SECONDARY_FILTERS.filter((k) => filters[k]).length;

// "Checker Review Pending · 2 days" for a DSR that is waiting on someone; the exact hours go in the tooltip.
export const waitingText = (workflow) => {
  if (!workflow || !workflow.label) return null;
  const d = workflow.calendarDays;
  const days = d === null || d === undefined ? '' : d === 0 ? 'today' : d === 1 ? '1 day' : `${d} days`;
  const hours = workflow.elapsedHours === null || workflow.elapsedHours === undefined ? '' : `${workflow.elapsedHours} h in this stage`;
  return { text: days ? `${workflow.label} · ${days}` : workflow.label, title: [workflow.label, hours].filter(Boolean).join(' · ') };
};

// "21–40 of 87"
export const rangeText = ({ page = 1, limit = 20, total = 0 } = {}) => {
  if (!total) return '0 of 0';
  const from = (page - 1) * limit + 1;
  return `${Math.min(from, total).toLocaleString('en-IN')}–${Math.min(page * limit, total).toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`;
};

// Master option as people read it: the name, with the code only when there is no separate name.
export const optionLabel = (o) => (o.name && o.name !== o.code ? o.name : o.code);
