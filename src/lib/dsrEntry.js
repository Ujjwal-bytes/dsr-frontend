// DSR entry form: the client-side checks (pure, unit-tested). They are the SAME rules and messages the form always applied, in the same
// order; the only change is that every problem is returned (so the form can list them all and mark each field) instead of only the
// first. The server validates again on save and submit and stays authoritative.

import { DOCUMENT_CATEGORIES } from './attachments.js';

// The business day today, as YYYY-MM-DD, in India time (Asia/Kolkata, UTC+05:30, no daylight saving): the same business time zone the
// server uses (backend config/businessCalendar). Never the browser's time zone and never UTC, so at 00:30 IST the new day is already today.
export const BUSINESS_TZ_OFFSET_MINUTES = 330;
export const businessTodayKey = (now = new Date()) => new Date(now.getTime() + BUSINESS_TZ_OFFSET_MINUTES * 60 * 1000).toISOString().slice(0, 10);
// A DSR's business date may be today or earlier. Same message as the server, which refuses a future date on create, update and submit.
export const FUTURE_DATE_MESSAGE = 'Business date cannot be in the future.';
export const isFutureDateKey = (key, today) => /^\d{4}-\d{2}-\d{2}$/.test(key || '') && /^\d{4}-\d{2}-\d{2}$/.test(today || '') && key > today;

// One outlet + one business date = one DSR. The form edits a DSR only while it is SAVED or SENT_BACK; in any other status (SUBMITTED, POSTED)
// it shows the saved DSR in display mode (read-only, no Save / Submit).
export const EDITABLE_STATUSES = ['SAVED', 'SENT_BACK'];
export const isEditableStatus = (status) => EDITABLE_STATUSES.includes(status);
export const existingDsrMessage = (status) => `A DSR for this outlet and date already exists (status: ${status}).`;
export const SUBMITTED_MESSAGE = 'DSR submitted for checker review';
export const RESUBMITTED_MESSAGE = 'DSR resubmitted for checker review';
// The business date a new form starts on: ?date=YYYY-MM-DD when it is a real date that is not in the future, otherwise today (IST).
export const initialBusinessDate = (search, today) => {
  const d = new URLSearchParams(search || '').get('date') || '';
  return isDateKey(d) && !isFutureDateKey(d, today) ? d : today;
};
// On an opened DSR the date field navigates; it never changes that DSR's own date. Picking another real, non-future date goes to the new form
// for that date, whose lookup then opens the outlet's DSR for it (editable or display mode by status) or stays an empty form. null = stay.
export const DATE_PICK_HINT = "Pick a date to open that day's DSR.";
export const dateNavigationTarget = (picked, current, today) => (
  isDateKey(picked) && picked !== current && !isFutureDateKey(picked, today) && /^\d{4}-\d{2}-\d{2}$/.test(today || '')
    ? `/outlet/dsr/new?date=${picked}` : null);
export const isDateKey =(key) => /^\d{4}-\d{2}-\d{2}$/.test(key || '') && !Number.isNaN(Date.parse(`${key}T00:00:00.000Z`)) && new Date(`${key}T00:00:00.000Z`).toISOString().slice(0, 10) === key;

// Input element ids, so a listed problem can move focus to its field.
export const FIELD_IDS = {
  businessDate: 'bd', variationRemarks: 'vr', revenueDocument: 'doc-revenue', collectionNumber: 'cn', revenueDocumentRef: 'rd', finalRemarks: 'fr',
  excessShortAmount: 'esa', roundingOffAmount: 'roa',
};

// The two manually entered adjustments, each shown only when the DSR's template turns it on (layout.showExcessShort / showRoundingOff). They are recorded on
// the DSR and are NOT part of any total; the calculated Excess / Short is unchanged. Rule 2026-12-15: the user types only the AMOUNT (0 or positive, up to 2
// decimals, no minus sign). Rule 2026-12-16: ALL the adjustments must explain the Short / Excess (Credit Sale -, Credit Sale Adjustment +, Advance +, Advance
// Adjust -, Other Adjustment as entered, then Manual + Rounding Off with the sign of the part still unexplained); the server refuses the save / submit
// otherwise. Tips is not part of it. splitCheck / savedAsText below show the same rule live on the form.
export const ADJUSTMENT_FIELDS = [
  { key: 'excessShortAmount', flag: 'showExcessShort', label: 'Manual Excess / Short' },
  { key: 'roundingOffAmount', flag: 'showRoundingOff', label: 'Rounding Off' },
];

// The document fields of the entry form, one per existing attachment type (no schema change). The Revenue Document is required for submission and
// is a single file (replaced, not added to); the server enforces both. The others are optional and hold any number of files.
export const DOCUMENT_SLOTS = DOCUMENT_CATEGORIES.map((c) => ({
  ...c,
  required: c.type === 'REVENUE_DOCUMENT',
  multiple: c.type !== 'REVENUE_DOCUMENT',
  inputId: { REVENUE_DOCUMENT: 'doc-revenue', COLLECTION_SLIP: 'doc-collection', CREDIT_CARD_SLIP: 'doc-card', OTHER: 'doc-supporting' }[c.type],
}));
export const REVENUE_DOCUMENT_MISSING = 'Revenue Document is required. Attach it before submitting.';

// Revenue Document Reference(s) and Collection Number (shown in this order) are system-generated (SAP fills them when the DSR is sent: the revenue and collection document numbers) and read-only from
// the start, also while blank: the form never sends them and the server ignores any value sent. Never "required" for the Outlet Maker.
export const SYSTEM_GENERATED_KEYS = ['revenueDocumentRef', 'collectionNumber'];
// A DSR can have several Revenue Document References: the list field plus the legacy single field of older records, trimmed, blanks and
// repeats dropped, legacy first.
export const revenueDocumentReferences = (record) => {
  const all = [record?.revenueDocumentRef, ...(Array.isArray(record?.revenueDocumentRefs) ? record.revenueDocumentRefs : [])];
  return [...new Set(all.filter((v) => typeof v === 'string').map((v) => v.trim()).filter(Boolean))];
};
// Exactly one Collection Number per DSR.
export const collectionNumberOf = (record) => (typeof record?.collectionNumber === 'string' ? record.collectionNumber.trim() : '');
export const READ_ONLY_INPUT = 'cursor-default bg-slate-100 text-slate-600 focus:bg-slate-100';
export const SYSTEM_GENERATED_HINT = 'Filled automatically from SAP';
export const NOT_GENERATED = 'Not generated yet';


export const revenueDocumentCount =(documents = []) => documents.filter((d) => d.documentType === 'REVENUE_DOCUMENT').length;
export const documentsOfSlot = (documents = [], type) => documents.filter((d) => d.documentType === type);

// The collection lines on the form: every mode the server offers for this DSR's template, in the template's order, then any mode the DSR has already saved that can no
// longer be newly selected, under its saved name: [{ key, label, selectable }]. A line with a blank amount is simply not sent, so a list of every mode sends what
// adding only the used ones would. A mode that is neither offered nor saved (a different outlet's mode) is never listed, so it cannot be sent or totalled.
export const collectionRows = (options = [], saved = []) => [
  ...options.map((o) => ({ key: o.key, label: o.label, selectable: true })),
  ...saved.filter((s) => !options.some((o) => o.key === s.modeKey)).map((s) => ({ key: s.modeKey, label: s.modeLabel, selectable: false })),
];

export const isEntered = (value) => value !== undefined && value !== null && value !== '';
export const enteredKeys = (rows = [], collections = {}) => rows.filter((r) => isEntered(collections[r.key])).map((r) => r.key);

// Up to this many modes read best as one short list; above it the list uses two columns and can be narrowed to what was entered.
export const SHORT_LIST_MAX = 8;

// `onlyKeys` is a fixed list taken when the view is narrowed (not recalculated as amounts change), so a row never disappears while its amount is being retyped.
export const visibleCollectionRows = (rows = [], onlyKeys = null) => (onlyKeys ? rows.filter((r) => onlyKeys.includes(r.key)) : rows);

// Reopening a saved DSR with a long list starts on what it holds, because a correction is usually to those amounts. A new DSR always starts on every mode.
export const initialCollectionView = (rows = [], collections = {}) => {
  const entered = enteredKeys(rows, collections);
  return rows.length > SHORT_LIST_MAX && entered.length ? entered : null;
};

// `required`: the template's visible + required text fields, as [{ key, label, value }].
// `adjustments`: the shown manual adjustment fields, as [{ key, label, value }] (value = the typed text).
// `today`: the business day today (businessTodayKey()); when given, a later business date is a problem.
// `existing`: a DSR that already exists for this outlet + date ({ status }) while a NEW one is being entered: a second one cannot be saved.
// Credit Sale, Credit Sale Adjustment, Advance and Advance Adjust (collection modes; Other Adjustment is signed instead: lib/adjustmentBox signedCollectionProblem) of the adjustment box) take only zero or a positive amount: SAP gets the sign from the type
// (backend config/sapAdjustmentLines.js). The server refuses a negative one too. '' when the value is fine.
export const nonNegativeProblem = (value, label) => (String(value ?? '').trim() !== '' && Number(value) < 0 ? `${label} cannot be negative: enter 0 or a positive amount` : '');

export const entryIssues = ({
  forSubmit = false, businessDate, outletId, taxProblems = [], hasVariation = false, variationRemarks = '', revenueDocuments = 0, required = [], adjustments = [], today, existing,
  nonNegative = [], boxIssues = [], split,
}) => {
  const out = [];
  if (!businessDate) out.push({ key: 'businessDate', message: 'Business Date is required.' });
  else if (isFutureDateKey(businessDate, today)) out.push({ key: 'businessDate', message: FUTURE_DATE_MESSAGE });
  else if (existing) out.push({ key: 'businessDate', message: `${existingDsrMessage(existing.status)} Open it instead of entering a second one.` });
  for (const a of adjustments) {
    const problem = unsignedAdjustmentProblem(a.value, a.label);
    if (problem) out.push({ key: a.key, message: `${problem}.` });
  }
  // Manual Excess / Short + Rounding Off must equal the Short / Excess (blocks Save and Submit, as on the server).
  if (split && !split.ok) out.push({ key: SPLIT_KEY, message: split.message });
  for (const a of nonNegative) {
    const problem = nonNegativeProblem(a.value, a.label);
    if (problem) out.push({ key: a.key, message: `${problem}.` });
  }
  // Other Adjustment: its signed amount (never 0) and its required remark (lib/adjustmentBox boxFieldIssues); blocks Save and Submit alike.
  out.push(...boxIssues);
  if (!outletId) out.push({ key: 'outlet', message: 'Select an outlet in the header first.' });
  if (taxProblems.length) {
    out.push({ key: 'tax', message: `Tax configuration is invalid: ${taxProblems.map((p) => p.message).join(' ')} Ask an administrator to fix the Revenue Head or Tax Code master.` });
  }
  if (hasVariation && !variationRemarks.trim()) {
    out.push({ key: 'variationRemarks', message: 'Variation Remarks are required when Variation is Yes.' });
  }
  if (forSubmit && revenueDocuments < 1) out.push({ key: 'revenueDocument', message: REVENUE_DOCUMENT_MISSING });
  if (forSubmit) {
    for (const f of required) if (!String(f.value || '').trim()) out.push({ key: f.key, message: `${f.label} is required by this outlet's template.` });
  }
  return out;
};

// What submission needs, as a checklist (same rules as entryIssues with forSubmit). Items that do not apply are left out.
export const submitChecklist = ({ taxProblems = [], hasVariation = false, variationRemarks = '', revenueDocuments = 0, required = [] }) => [
  { key: 'revenueDocument', label: 'Revenue Document attached', done: revenueDocuments > 0 },
  ...required.map((f) => ({ key: f.key, label: `${f.label} filled in`, done: Boolean(String(f.value || '').trim()) })),
  ...(hasVariation ? [{ key: 'variationRemarks', label: 'Variation remarks filled in', done: Boolean(variationRemarks.trim()) }] : []),
  ...(taxProblems.length ? [{ key: 'tax', label: 'Tax configuration valid', done: false }] : []),
];

// Where the form returns after a save or submit: the DSR List on the DSR's own business date (the list loads nothing without a date).
export const listLinkForDate = (businessDate) => (/^\d{4}-\d{2}-\d{2}$/.test(businessDate || '') ? `/outlet/dsr?fromDate=${businessDate}&toDate=${businessDate}` : '/outlet/dsr');

// Where the form goes when it is done (saved, submitted, cancelled or failed to load): the DSR List needs DSR_READ, so a role that can
// enter DSRs but not list them returns to the dashboard instead of an access-denied page.
export const exitLink = (canList, businessDate) => (canList ? listLinkForDate(businessDate) : '/dashboard');
export const exitLabel = (canList) => (canList ? 'DSR List' : 'Dashboard');

// ---- Manual Excess / Short and Rounding Off: amount only, the sign comes from the Short / Excess (rule 2026-12-15) ----------------------------------------
const MINUS_MESSAGE = 'enter the amount without a minus sign. The sign is set from the Short / Excess';
// The typed text: blank, 0 or a positive amount with up to 2 decimals. Returns a message (no final full stop) or ''.
export const unsignedAdjustmentProblem = (value, label) => {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (s.startsWith('-')) return `${label}: ${MINUS_MESSAGE}`;
  if (!/^\+?(\d+(\.\d*)?|\.\d+)$/.test(s)) return `${label}: enter a number, for example 12.50`;
  if (/\.\d{3,}$/.test(s)) return `${label}: use at most 2 decimal places`;
  return '';
};
export const SPLIT_KEY = 'adjustmentSplit';
const paise = (v) => {
  const n = Number(String(v ?? '').trim() || 0);
  return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : 0;
};
const money = (p) => (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const centsOf = (v) => { const n = Number(String(v ?? '').trim() || 0); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
// `diff` = Total Collection - Gross Revenue (the calculated Excess / Short). `parts` = the other adjustments the template shows, already signed:
// [{ label, value }] (lib/adjustmentBox explainPartsOf). `shown` = which of Manual / Rounding Off the template shows.
// { ok, kind, message (the server's when it fails), lines [{ label, cents }], total, unexplained, rest, sign }: `rest` (cents) is what the parts leave, and
// `sign` the sign Manual / Rounding Off get from it.
export const splitCheck = (diff, manual, rounding, parts = [], shown = { manual: true, rounding: true }) => {
  const d = centsOf(diff);
  const kind = d < 0 ? 'Short' : d > 0 ? 'Excess' : '';
  const others = parts.map((p) => ({ label: p.label, cents: centsOf(p.value) })).filter((p) => p.cents !== 0);
  const rest = d - others.reduce((s, p) => s + p.cents, 0);
  const sign = rest < 0 ? -1 : 1;
  const m = sign * paise(manual) || 0;
  const r = sign * paise(rounding) || 0;
  const lines = [...others, ...(shown.manual || m ? [{ label: 'Manual Excess / Short', cents: m }] : []), ...(shown.rounding || r ? [{ label: 'Rounding Off', cents: r }] : [])];
  const total = lines.reduce((s, l) => s + l.cents, 0);
  const unexplained = d - total;
  const message = unexplained === 0
    ? (d || total ? `Adjustments ${money(total)} explain the Excess/Short of ${money(d)}.` : 'No Excess / Short: no adjustment needed.')
    : `Adjustments must explain the Excess/Short of ${money(d)}. Still unexplained: ${money(unexplained)}.`;
  return { ok: unexplained === 0, kind, message, lines, total, unexplained, rest, sign };
};
// What the server will store for a typed amount: "Saved as −1,000.00 (Short)", "Saved as 200.40 (Excess)", "Saved as 0.00". '' for an invalid text.
// `diff`: the part still unexplained by the other adjustments (splitCheck rest / 100), whose sign Manual / Rounding Off take.
export const savedAsText = (value, diff) => {
  if (unsignedAdjustmentProblem(value, 'x')) return '';
  const p = paise(value);
  const d = Math.round((Number(diff) || 0) * 100);
  if (!p) return 'Saved as 0.00';
  return d < 0 ? `Saved as −${money(p)} (Short)` : `Saved as ${money(p)} (Excess)`;
};
