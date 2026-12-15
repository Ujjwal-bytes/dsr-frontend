// Reports page: report grouping, the URL <-> filter mapping and display helpers (pure, unit-tested).
// The URL is the single source of truth for the selected report and the APPLIED filters, so a link such as
// /reports?tab=missing&fromDate=2026-10-01 opens that report with those filters, and Back / Forward and the sidebar link behave.
// An unknown or missing tab opens the Day-wise register (as before).
import { joinMulti } from './multiSelect.js';
import { hasDateSelection, REPORT_DATE_KEYS } from './dateGate.js';

export const DEFAULT_TAB = 'day';

// Every report the page offers, in tab order. Sales reports first, then the workflow (pending) reports.
// All of them need REPORT_READ (route guard and API); there is no per-report permission.
export const REPORT_GROUPS = [
  { key: 'sales', label: 'Sales', tabs: ['day', 'month', 'outlet', 'revenue-head', 'collection'] },
  { key: 'workflow', label: 'Workflow', tabs: ['missing', 'checker-review', 'maker-correction', 'pending-posting'] },
];

// Filter fields the report API reads (buildContext: outletId, status, businessAreaCode, fromDate / toDate / month / day, revenueCode).
export const FILTER_KEYS = ['fromDate', 'toDate', 'month', 'day', 'outletId', 'businessAreaCode', 'status', 'revenueCode'];
export const EMPTY_FILTERS = Object.fromEntries(FILTER_KEYS.map((k) => [k, '']));
// Behind "More filters". Date range, outlet and (where it applies) status are always visible.
export const SECONDARY_FILTERS = ['businessAreaCode', 'revenueCode'];
// Multi-select filters: a comma-separated list (lib/multiSelect) that the report API reads as "any of". Status stays a single choice (it
// is the Totals basis on the financial reports), as do the dates.
export const MULTI_FILTERS = ['outletId', 'businessAreaCode', 'revenueCode'];
// Month / Day narrow the same business-date range as From / To. They are not form fields (the date range covers them), but a link that
// carries them is still honoured and shown as a removable chip.
export const SHORTCUT_FILTERS = ['month', 'day'];

// "All statuses incl. drafts" (financial tabs only) sends the four statuses explicitly, so the server does not apply its default.
export const ALL_STATUSES = 'SAVED,SUBMITTED,LOCKED,PARTIALLY_POSTED,SENT_BACK,POSTED';

// Reports that list nothing until a business date is chosen (client requirement): the sales reports. Missing DSRs keeps its own default window
// (the last 30 days) and the three workflow reports are live backlogs of pending work, so a date stays optional there.
export const DATE_REQUIRED_TABS = REPORT_GROUPS.find((g) => g.key === 'sales').tabs;
export const needsDate = (tab, filters) => DATE_REQUIRED_TABS.includes(tab) && !hasDateSelection(filters, REPORT_DATE_KEYS);

export const resolveTab = (value, reports) => (value && Object.prototype.hasOwnProperty.call(reports, value) ? value : DEFAULT_TAB);

// URLSearchParams (or anything with .get) -> { tab, filters }.
export const parseReportQuery = (params, reports) => ({
  tab: resolveTab(params.get('tab'), reports),
  filters: Object.fromEntries(FILTER_KEYS.map((k) => [k, MULTI_FILTERS.includes(k) ? joinMulti(params.get(k) || '') : params.get(k) || ''])),
});

// The filters actually sent to the API for a report: non-empty and applicable to that report (`hide` lists the ones it does not use).
export const activeFiltersFor = (filters, hide = []) =>
  Object.fromEntries(FILTER_KEYS.filter((k) => filters[k] && !hide.includes(k)).map((k) => [k, filters[k]]));

// Query string for a report with the given filters. Same rule as before when switching tabs: "All incl. drafts" exists only on the
// financial tabs; elsewhere an empty Status already means every status, so the value is dropped.
export const reportSearch = (tab, filters = {}, { financial = false } = {}) => {
  const q = new URLSearchParams();
  q.set('tab', tab);
  for (const k of FILTER_KEYS) {
    const v = filters[k];
    if (!v) continue;
    if (k === 'status' && v === ALL_STATUSES && !financial) continue;
    q.set(k, v);
  }
  return q.toString();
};

export const sameFilters = (a, b) => FILTER_KEYS.every((k) => (a[k] || '') === (b[k] || ''));

// Number of applicable secondary filters that hold a value (drives the "More filters" count and its initial open state).
export const secondaryCount = (filters, hide = []) => SECONDARY_FILTERS.filter((k) => filters[k] && !hide.includes(k)).length;

export const tabGroup = (tab) => REPORT_GROUPS.find((g) => g.tabs.includes(tab));

// ---- Display ------------------------------------------------------------------------------------------------------------------------
const nameKey = (s) => String(s || '').trim().toLowerCase();

// Outlet names used by more than one outlet in the list (those need the code to be told apart).
export const duplicateNames = (outlets = []) => {
  const seen = new Map();
  for (const o of outlets) { const k = nameKey(o.outletName); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
};

// Outlet as people read it: the name. The code (and WBS, which separates outlets sharing a code) is added only when the name is missing
// or shared by another outlet; it is always available as `code` for a tooltip. Display only: ids, payloads and exports are unchanged.
export const outletDisplay = (o, duplicates = new Set()) => {
  if (!o) return { name: '', code: '' };
  const code = [o.outletCode, o.wbs || o.outletWbs].filter(Boolean).join(' · ');
  if (!nameKey(o.outletName)) return { name: code || '—', code };
  return { name: duplicates.has(nameKey(o.outletName)) && code ? `${o.outletName} (${code})` : o.outletName, code };
};

// Missing DSR Days: "28 no DSR · 1 saved only" from a row's per-date details.
const REASON_ORDER = [['NO_DSR', 'no DSR'], ['SAVED_NOT_SUBMITTED', 'saved only'], ['SENT_BACK', 'sent back']];
export const reasonSummary = (details = []) => REASON_ORDER
  .map(([k, label]) => [details.filter((d) => d.reason === k).length, label])
  .filter(([n]) => n > 0)
  .map(([n, label]) => `${n} ${label}`)
  .join(' · ');
