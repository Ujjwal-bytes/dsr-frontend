// Audit Log screen helpers (pages/admin/AuditLog.jsx). Pure functions, unit-tested in auditLogView.test.js.
// The server does the filtering, paging and masking (backend/src/services/auditView.js); this file only reads the URL and formats what comes back.
import { businessTodayKey } from './dsrEntry.js';
import { dsrRecordLink } from './adminDashboard.js';

// ---- Filters in the URL -----------------------------------------------------------------------------------------------------------------------
// Dates are India-time days. When the URL has no date at all the list opens on the last 7 days (today included); a date cleared on purpose is kept
// in the URL as an empty value, so a refresh does not bring the default back.
export const AUDIT_FILTER_KEYS = ['fromDate', 'toDate', 'userId', 'action', 'outletCode', 'search'];
export const DEFAULT_DAYS = 7;

const addDays = (key, n) => new Date(new Date(`${key}T00:00:00.000Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

export const defaultRange = (now = new Date()) => {
  const today = businessTodayKey(now);
  return { fromDate: addDays(today, -(DEFAULT_DAYS - 1)), toDate: today };
};

export const defaultAuditFilters = (now = new Date()) => ({ ...defaultRange(now), userId: '', action: '', outletCode: '', search: '' });

export const parseAuditQuery = (params, now = new Date()) => {
  const f = Object.fromEntries(AUDIT_FILTER_KEYS.map((k) => [k, (params.get(k) || '').trim()]));
  if (!params.has('fromDate') && !params.has('toDate')) Object.assign(f, defaultRange(now));
  return f;
};

// Filters -> query string. The two dates are always written (even empty); other empty filters are left out.
export const auditSearch = (filters = {}) => {
  const q = new URLSearchParams();
  for (const k of AUDIT_FILTER_KEYS) {
    const v = typeof filters[k] === 'string' ? filters[k].trim() : '';
    if (v || k === 'fromDate' || k === 'toDate') q.set(k, v);
  }
  return q.toString();
};

// Filters -> GET /audit-logs (and /audit-logs/export) parameters: only the filters that are set. Search travels separately (the paged list sends it).
export const auditApiParams = (filters = {}) => Object.fromEntries(
  AUDIT_FILTER_KEYS.filter((k) => k !== 'search').map((k) => [k, (filters[k] || '').trim()]).filter(([, v]) => v),
);

export const rangeError = (fromDate, toDate) => (fromDate && toDate && fromDate > toDate ? 'From date must be on or before To date.' : '');

// Filters that differ from "everything" (the date range counts once): shown on the phone's Filters button.
export const activeFilterCount = (f = {}) => (f.fromDate || f.toDate ? 1 : 0) + ['userId', 'action', 'outletCode', 'search'].filter((k) => f[k]).length;

// ---- Date / time ------------------------------------------------------------------------------------------------------------------------------
const IST = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
});
// "04 Dec 2026, 2:30 PM" in India time, whatever the browser's zone.
export const fmtAuditTime = (d) => {
  const x = d ? new Date(d) : null;
  if (!x || Number.isNaN(x.getTime())) return '—';
  const p = Object.fromEntries(IST.formatToParts(x).map((part) => [part.type, part.value]));
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod || '').toUpperCase()}`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (iso) => {
  const x = new Date(iso);
  return `${String(x.getUTCDate()).padStart(2, '0')} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
};

// ---- Before / after ---------------------------------------------------------------------------------------------------------------------------
const UPPER = /\b(dsr|gl|id|wbs|upi|sap)\b/g;
// "grossRevenue" -> "Gross revenue", "outletSnapshot.outletName" -> "Outlet snapshot › Outlet name"
export const fieldLabel = (field) => String(field || '').split('.').map((part) => part
  .replace(/[_-]+/g, ' ')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .trim()
  .toLowerCase()
  .replace(UPPER, (w) => w.toUpperCase())
  .replace(/^./, (c) => c.toUpperCase())).join(' › ');

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const NUMBER = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

// One recorded value as text: dates read as dates, Yes / No, lists joined, nothing as "—". Masked values arrive as "[hidden]" and stay so.
export const formatValue = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return NUMBER.format(v);
  if (typeof v === 'string' && ISO_DAY.test(v)) return fmtDay(v);
  if (typeof v === 'string' && ISO_TIME.test(v)) return fmtAuditTime(v);
  if (Array.isArray(v)) {
    if (!v.length) return '(none)';
    if (v.every((x) => !isObject(x) && !Array.isArray(x))) return v.map(formatValue).join(', ');
    return `${v.length} ${v.length === 1 ? 'entry' : 'entries'}`;
  }
  if (isObject(v)) return Object.entries(v).map(([k, x]) => `${fieldLabel(k)}: ${formatValue(x)}`).join('; ');
  return String(v);
};

// The rows of the details panel. kind: 'change' (field: old -> new), 'list' (items added / removed) or 'fact' (field: value).
export const changeRows = (record = {}) => [
  ...(record.changes || []).map((c) => (c.added || c.removed
    ? { kind: 'list', field: c.field, label: fieldLabel(c.field), added: (c.added || []).map(formatValue), removed: (c.removed || []).map(formatValue) }
    : { kind: 'change', field: c.field, label: fieldLabel(c.field), before: formatValue(c.before), after: formatValue(c.after) })),
  ...(record.facts || []).map((f) => ({ kind: 'fact', field: f.field, label: fieldLabel(f.field), value: formatValue(f.value) })),
];

// The same rows as single lines ("Gross revenue: 100 → 150").
export const changeLine = (row) => {
  if (row.kind === 'change') return `${row.label}: ${row.before} → ${row.after}`;
  if (row.kind === 'list') return `${row.label}: added ${row.added.join(', ') || '(none)'}; removed ${row.removed.join(', ') || '(none)'}`;
  return `${row.label}: ${row.value}`;
};

// The DSR an entry is about, in the DSR List (outlet code + its business date). null when the entry is not about a DSR that still exists.
export const auditDsrLink = (record) => (record?.subject?.dsr ? dsrRecordLink(record.subject.dsr) : null);
