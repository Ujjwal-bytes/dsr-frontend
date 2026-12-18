// DSR detail view helpers (pure, unit-tested): the workflow history as readable events, and excess / short as words, so the
// difference never relies on colour alone. Display only: nothing here changes a stored value.
import { ADJUSTMENT_BOX } from '../config/adjustmentBox.js';
import { layoutShows, manualAmountOf } from './adjustmentBox.js';

export const EVENT_LABELS = {
  CREATED: 'Created',
  SUBMITTED: 'Submitted',
  RESUBMITTED: 'Resubmitted',
  SENT_BACK: 'Sent back',
  VERIFIED: 'Verified',
  LOCKED: 'Locked for posting',
  UNLOCKED: 'Unlocked',
  REVENUE_POSTED: 'Revenue posted to SAP',
  COLLECTION_POSTED: 'Collection posted to SAP',
  POSTED: 'Posted',
  APPROVED: 'Approved', // a No DSR declaration
};

const idOf = (v) => String(v?._id || v || '');
const validAt = (d) => (d && !Number.isNaN(new Date(d).getTime()) ? d : null);

// Events in time order. Uses the append-only workflowHistory when the record has it (its `by` is an id, resolved against the people
// populated on the record); older records without it fall back to the latest timestamp of each step.
export const dsrTimeline = (record) => {
  if (!record) return [];
  const people = new Map();
  for (const k of ['createdBy', 'updatedBy', 'submittedBy', 'sentBackBy', 'verifiedBy', 'postedBy', 'approvedBy']) {
    const p = record[k];
    if (p && typeof p === 'object' && p.name) people.set(idOf(p), p.name);
  }
  const nameOf = (v) => (v && typeof v === 'object' && v.name ? v.name : people.get(idOf(v)) || '');

  const events = [];
  if (validAt(record.createdAt)) events.push({ event: 'CREATED', at: record.createdAt, by: nameOf(record.createdBy) });
  const history = Array.isArray(record.workflowHistory) ? record.workflowHistory.filter((h) => EVENT_LABELS[h?.event] && validAt(h.at)) : [];
  if (history.length) {
    for (const h of history) events.push({ event: h.event, at: h.at, by: nameOf(h.by) });
  } else {
    const steps = [
      ['SUBMITTED', record.firstSubmittedAt || record.submittedAt, record.submittedBy],
      ['SENT_BACK', record.sentBackAt, record.sentBackBy],
      ['RESUBMITTED', record.resubmitCount > 0 && record.firstSubmittedAt && record.submittedAt !== record.firstSubmittedAt ? record.submittedAt : null, record.submittedBy],
      ['VERIFIED', record.verifiedAt, record.verifiedBy],
      ['POSTED', record.postedAt, record.postedBy],
    ];
    for (const [event, at, by] of steps) if (validAt(at)) events.push({ event, at, by: nameOf(by) });
  }
  return events
    .map((e, i) => ({ ...e, i, label: EVENT_LABELS[e.event] }))
    .sort((a, b) => (new Date(a.at) - new Date(b.at)) || (a.i - b.i))
    .map(({ i, ...e }) => e);
};

// Collection minus gross revenue: { word, signed } — "Excess" (+), "Short" (−) or "Balanced".
export const excessShort = (value) => {
  const v = Number(value) || 0;
  if (v > 0) return { v, word: 'Excess', tone: 'excess' };
  if (v < 0) return { v, word: 'Short', tone: 'short' };
  return { v: 0, word: 'Balanced', tone: 'balanced' };
};

// The manual adjustments a DSR view shows, by name (rule 2026-12-18: Manual Excess, Manual Short, Rounding Off (+), Rounding Off (−)): those its frozen
// template turns on, and any with a saved non-zero amount (so nothing recorded is ever hidden). A DSR saved before the four fields is read from its signed
// values (lib/adjustmentBox manualAmountOf; its old switch shows both fields of the pair). An old DSR (no flags, no amounts) shows none.
// [{ key, label, value }]: value is the amount (0 or positive); the label carries the sign.
export const dsrAdjustments = (record = {}) => {
  const layout = record?.templateSnapshot?.layout || {};
  return ADJUSTMENT_BOX.fields.filter((f) => f.kind === 'manual')
    .map((f) => ({ f, value: manualAmountOf(record, f) }))
    .filter(({ f, value }) => layoutShows(layout, f) || value !== 0)
    .map(({ f, value }) => ({ key: f.id, label: f.label, value }));
};

// Fiscal year of a DSR, April-March, named by its start year (as SAP returns it: 01 Dec 2026 -> 2026, 15 Feb 2027 -> 2026). SAP's own value once the DSR
// was sent (sapFiscalYear); otherwise derived from the business date (stored as UTC midnight of the business day, so its UTC parts are the day's). '' when
// there is no valid date.
export const fiscalYearOf = (record = {}) => {
  const sap = String(record?.sapFiscalYear || '').trim();
  if (sap) return sap;
  const d = new Date(record?.businessDate);
  if (!record?.businessDate || Number.isNaN(d.getTime())) return '';
  return String(d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);
};
