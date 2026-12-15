// ---- Numbers --------------------------------------------------------------------------------------------
// Amounts use the grouping of the reference DSR sheets (1,86,409.00) and no currency symbol: the currency is
// not confirmed (see docs/pending-requirements.md). Always two decimals; empty / invalid values show as 0.00.
const AMOUNT = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v) => {
  const n = Number(v);
  return AMOUNT.format(Number.isFinite(n) ? n : 0);
};

// Short form for charts and KPI hints: 1.2K, 3.4L, 1.1Cr (Indian units)
const COMPACT = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
export const compactNum = (v) => {
  const n = Number(v);
  return COMPACT.format(Number.isFinite(n) ? n : 0);
};

// ---- Dates ----------------------------------------------------------------------------------------------
// One format everywhere: "03 Oct 2026" for dates, "03 Oct 2026, 14:55" for date-times.
// Business dates are stored as UTC midnight, so they are always rendered in UTC; timestamps use the browser's zone.
const validDate = (d) => {
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? null : x;
};

export const fmtDate = (d) => {
  const x = d ? validDate(d) : null;
  return x ? x.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: '2-digit', timeZone: 'UTC' }) : '—';
};

export const fmtDateTime = (d) => {
  const x = d ? validDate(d) : null;
  return x
    ? x.toLocaleString('en-GB', { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    : '—';
};

// The same format always in India time, whatever the browser's zone.
export const fmtDateTimeIndia = (d) => {
  const x = d ? validDate(d) : null;
  return x
    ? x.toLocaleString('en-GB', { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })
    : '—';
};

export const isoDay = (d) => {
  const x = d ? validDate(d) : null;
  return x ? x.toISOString().slice(0, 10) : '';
};

// ---- Errors ---------------------------------------------------------------------------------------------
const camelToWords = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const FIELD_WORDS = { outletId: 'outlet', businessDate: 'business date', userId: 'user ID', email: 'e-mail', itemId: 'item' };
const fieldWords = (list) =>
  list.split(',').map((f) => f.trim()).filter(Boolean).map((f) => FIELD_WORDS[f] || camelToWords(f).toLowerCase()).join(' and ');

// Turns an API / network error into a sentence a user can act on. Raw server vocabulary (ValidationError, CastError,
// MongoServerError, duplicate-key text, permission codes) never reaches the screen.
export const errMsg = (err, fallback = 'Something went wrong. Please try again.') => {
  const res = err?.response;
  const data = res?.data;
  let msg = data?.message || (err?.code === 'ERR_NETWORK' ? 'Network Error' : err?.message) || '';

  if (data?.message === 'Validation Error' && Array.isArray(data.errors) && data.errors.length) {
    return data.errors.join(' · ');
  }
  const dup = /Duplicate field value entered for:\s*(.+)/i.exec(msg);
  if (dup) {
    const fields = dup[1];
    if (/outletId/.test(fields) && /businessDate/.test(fields)) return 'A DSR already exists for this outlet and business date.';
    return `A record with the same ${fieldWords(fields)} already exists.`;
  }
  if (/Invalid identifier supplied/i.test(msg)) return 'That record is no longer valid. Refresh the page and try again.';
  if (/Network Error/i.test(msg)) return 'Cannot reach the server. Check your connection and try again.';
  if (/timeout/i.test(msg)) return 'The server took too long to respond. Please try again.';
  if (/^Access denied/i.test(msg) || res?.status === 403 && /requires/i.test(msg)) return 'You do not have permission to do this.';
  if (/ValidationError|CastError|MongoServerError|MongooseError/i.test(msg)) return fallback;
  if (res?.status >= 500) return 'The server had a problem completing the request. Please try again.';
  return msg || fallback;
};

export const STATUS_LABELS = {
  PENDING: 'Pending', SAVED: 'Saved', SUBMITTED: 'Submitted', LOCKED: 'Locked', PARTIALLY_POSTED: 'Partially posted', SENT_BACK: 'Sent back', POSTED: 'Posted', APPROVED: 'Approved',
};
