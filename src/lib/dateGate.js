// Date-required lists (pure, unit-tested). The DSR List, the Verification Queue and the sales reports load nothing until a date is chosen
// (client requirement): no request is sent, and the page asks for a date instead of showing every record.
export const DATE_REQUIRED_MESSAGE = 'Please select a date to view the data.';
export const NO_RECORDS_FOR_DATE = 'No records found for the selected date.';

// A date is selected when any of the given date inputs holds a value. A single From or To date keeps its existing meaning (an open-ended
// business-date range), so links such as ?fromDate=…&toDate=… from the dashboards and reports behave as before.
export const DATE_KEYS = ['fromDate', 'toDate'];
export const hasDateSelection = (filters, keys = DATE_KEYS) =>
  keys.some((k) => typeof filters?.[k] === 'string' && filters[k].trim() !== '');

// The date inputs a report reads: From / To plus the Month and Day shortcuts a link may carry.
export const REPORT_DATE_KEYS = ['fromDate', 'toDate', 'month', 'day'];

// ---- Date prompt: quick ranges and the pending-work span ---------------------------------------------------------------------------------
const DAY_MS = 24 * 60 * 60 * 1000;
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (key, n) => keyOf(Date.parse(`${key}T00:00:00.000Z`) + n * DAY_MS);
// The server's business day (GET /dsr/date-guide `today`) is authoritative; until it arrives (or if it cannot be read) the business time
// zone default, India Standard Time (+05:30, the server default), stands in. Never a silent default: a range is applied only on a click.
export const BUSINESS_TZ_OFFSET_MINUTES = 330;
export const fallbackToday = (now = new Date()) => keyOf(now.getTime() + BUSINESS_TZ_OFFSET_MINUTES * 60 * 1000);

// Shortcuts offered on the date prompt (business-date keys, inclusive).
export const quickRanges = (today) => (/^\d{4}-\d{2}-\d{2}$/.test(today || '') ? [
  { key: 'today', label: 'Today', fromDate: today, toDate: today },
  { key: 'yesterday', label: 'Yesterday', fromDate: addDays(today, -1), toDate: addDays(today, -1) },
  { key: 'last7', label: 'Last 7 days', fromDate: addDays(today, -6), toDate: today },
  { key: 'month', label: 'This month', fromDate: `${today.slice(0, 7)}-01`, toDate: today },
] : []);

// The statuses whose backlog the server spans (GET /dsr/date-guide). Anything else (Posted, All) is chosen by date only.
export const PENDING_STATUSES = ['SAVED', 'SENT_BACK', 'SUBMITTED', 'LOCKED', 'PARTIALLY_POSTED'];
export const isPendingStatus = (status) => {
  const list = String(status || '').split(',').filter(Boolean);
  return list.length > 0 && list.every((s) => PENDING_STATUSES.includes(s));
};

// GET /dsr/date-guide parameters: the list's own parameters without its dates (the guide answers "which dates hold these DSRs").
export const guideParams = (listParams = {}) => {
  const { fromDate: _f, toDate: _t, dateType: _d, page: _p, limit: _l, sort: _s, ...rest } = listParams;
  return rest;
};

// Pending DSRs of this status that the chosen dates leave out (0 when the dates cover them all or the status is not pending work).
export const outsideRange = (pending, listedTotal) =>
  (pending && typeof pending.count === 'number' && typeof listedTotal === 'number' ? Math.max(0, pending.count - listedTotal) : 0);
