// The "Excess / Short & Adjustments" box (pure, unit-tested): which of its fields a DSR shows and with which value. Which fields and codes exist comes from
// config/adjustmentBox.js. The entry form still keeps the three collection modes in `collections`, but none of the box is in Total Collection.
import { ADJUSTMENT_BOX } from '../config/adjustmentBox.js';
import { signedAmountProblem } from './customerMaster.js';

const nonZero = (v) => {
  const n = Number(v);
  return v !== '' && v !== undefined && v !== null && Number.isFinite(n) && n !== 0;
};
const amount = (v) => {
  const n = v === '' || v === undefined || v === null ? 0 : Number(v);
  return Number.isFinite(n) ? n : 0;
};

// The collection codes that belong in the box (and so never in the Collection grid).
export const boxCollectionCodes = (config = ADJUSTMENT_BOX) => config.fields.filter((f) => f.kind === 'collection').map((f) => f.code);
const inBox = (key, config) => boxCollectionCodes(config).includes(String(key).toUpperCase());
// Total Collection (entry form preview; the server computes the same): the sum of the collection modes OUTSIDE the box. `keys` are the DSR's collection
// codes, `valueOf(key)` the amount (a number). No box field is ever added.
export const countedCollectionTotal = (keys = [], valueOf = () => 0, config = ADJUSTMENT_BOX) =>
  keys.filter((k) => !inBox(k, config)).reduce((s, k) => s + valueOf(k), 0);

// Collection rows of the grid: every row except the box's codes (matched by code, never by label).
export const gridCollectionRows = (rows = [], config = ADJUSTMENT_BOX) => rows.filter((r) => !inBox(r.key, config));

// Is a box field's switch on in this layout? A manual field (rule 2026-12-18) reads its own switch; a layout saved before the four fields has only the
// pair's old switch (showExcessShort / showRoundingOff), which shows both fields of the pair.
export const layoutShows = (layout, f) => {
  if (!layout || !f) return false;
  if (f.legacyFlag && typeof layout[f.flag] !== 'boolean') return layout[f.legacyFlag] === true;
  return layout[f.flag] === true;
};
// The saved amount of a manual field (0 or positive). A DSR saved before the four fields holds only the pair's signed value (`net`): negative is the
// minus field's amount, positive the plus field's (backend config/excessShortFields.js amountOf).
export const manualAmountOf = (record, f, config = ADJUSTMENT_BOX) => {
  if (!record || !f) return 0;
  const pair = config.fields.filter((x) => x.kind === 'manual' && x.net === f.net);
  const has = (v) => v !== undefined && v !== null && v !== '';
  if (pair.some((x) => has(record[x.id]))) return amount(record[f.id]);
  const net = amount(record[f.net]);
  return f.sign < 0 ? Math.max(-net, 0) : Math.max(net, 0);
};
// The saved amounts of every manual field: { manualExcessAmount: 0, manualShortAmount: 1000, ... }.
export const manualAmountsOf = (record, config = ADJUSTMENT_BOX) => Object.fromEntries(config.fields.filter((f) => f.kind === 'manual').map((f) => [f.id, manualAmountOf(record, f, config)]));
// Only one field of a pair may hold an amount (Manual Excess OR Manual Short; Rounding Off (+) OR Rounding Off (−)). Same messages as the server.
// `valueOf(f)` the typed amount. [{ key, message }] for entryIssues.
export const pairIssues = (fields = [], valueOf = () => '') => {
  const manual = fields.filter((f) => f.kind === 'manual');
  const out = [];
  for (const net of [...new Set(manual.map((f) => f.net))]) {
    const pair = manual.filter((f) => f.net === net);
    if (pair.length === 2 && pair.every((f) => nonZero(String(valueOf(f) ?? '').trim()))) {
      out.push({ key: pair[1].id, message: `Fill either ${pair[0].label} or ${pair[1].label}, not both.` });
    }
  }
  return out;
};

// layout: the template's layout (showTips, showDiscounts, the four manual switches or the old showExcessShort / showRoundingOff).
// collectionCodes: the codes the DSR offers here (entry form: its collection rows; a saved view: the template's modes and the saved modes).
// saved: { fieldId or collection code: saved value } so a saved non-zero amount is never hidden.
// keepSavedReference: also show a saved non-zero Tips / Discounts the template no longer shows (read-only views, as before).
// Returns the visible fields of the box, in the config's order.
export const visibleBoxFields = ({ layout = {}, collectionCodes = [], saved = {}, keepSavedReference = false }, config = ADJUSTMENT_BOX) => {
  const codes = new Set(collectionCodes.map((c) => String(c).toUpperCase()));
  return config.fields.filter((f) => {
    if (f.kind === 'collection') return codes.has(f.code) || nonZero(saved[f.code]);
    if (f.kind === 'manual') return layoutShows(layout, f) || nonZero(saved[f.id]);
    return layout?.[f.flag] === true || (keepSavedReference && nonZero(saved[f.id]));
  });
};

// The box's one-line hint, naming only the fields it shows.
export const boxHint = (fields = []) => {
  const modes = fields.filter((f) => f.kind === 'collection').map((f) => f.label);
  const others = fields.some((f) => f.kind !== 'collection');
  const list = modes.length > 1 ? `${modes.slice(0, -1).join(', ')} and ${modes.at(-1)}` : modes[0];
  return [
    modes.length ? `${list} ${modes.length > 1 ? 'are' : 'is'} not added to Total Collection.` : '',
    others ? `${modes.length ? 'The other amounts are' : 'These amounts are'} recorded for reference and are not part of any total.` : '',
  ].filter(Boolean).join(' ');
};

// The account of Tips / Rounding Off (2026-12-08). A saved DSR holds its own copy, taken when it was saved (backend services/adjustmentAccounts.js): a later change
// of the mapping never changes it. Either may be linked to a customer instead of a GL (the existing "GL or customer" rule; Tips too since 2026-12-18).
// "Post to outlet customer" (2026-12-15): the mapping sends it to the outlet's own customer instead (`outlet` field on a saved DSR).
export const ACCOUNT_FIELDS = { tips: { gl: 'tipsGlCode', customer: 'tipsCustomerCode', outlet: 'tipsToOutletCustomer' }, roundingOff: { gl: 'roundingOffGlCode', customer: 'roundingOffCustomerCode', outlet: 'roundingOffToOutletCustomer' } };
export const GL_NOT_SET = 'GL not set';
export const OUTLET_CUSTOMER = 'Outlet customer';
// { glCode, customerCode, postToOutletCustomer } -> { text, missing }.
export const accountLabel = ({ glCode, customerCode, postToOutletCustomer } = {}) => {
  if (glCode) return { text: glCode, missing: false };
  if (customerCode) return { text: `Customer ${customerCode}`, missing: false };
  if (postToOutletCustomer === true) return { text: OUTLET_CUSTOMER, missing: false };
  return { text: GL_NOT_SET, missing: true };
};
// The account a saved DSR holds for a box field, or undefined for a field without one.
export const recordAccount = (record, f) => {
  const keys = f && f.account && ACCOUNT_FIELDS[f.account];
  if (!keys) return undefined;
  return accountLabel({ glCode: record?.[keys.gl], customerCode: keys.customer ? record?.[keys.customer] : '', postToOutletCustomer: record?.[keys.outlet] === true });
};
// On the entry form: the account the next save will copy, from the current mapping (`accounts` = the API's adjustmentAccounts: { tips: { glCode }, roundingOff:
// { glCode, customerCode } }). undefined for a field without one, or while the mapping is not known (a read-only DSR shows its own copy instead).
export const mappingAccount = (accounts, f) => (f && f.account && accounts ? accountLabel(accounts[f.account] || {}) : undefined);
// Submit warning (never a block): the visible box fields whose account is not set. [label, ...]
export const missingAccounts = (fields = [], accounts) => fields.filter((f) => mappingAccount(accounts, f)?.missing).map((f) => f.label);

// A saved DSR (DSR List "View", checker review): the visible fields with their saved values (0 when empty).
export const boxOfRecord = (record, config = ADJUSTMENT_BOX) => {
  const layout = record?.templateSnapshot?.layout || {};
  const collectionAmounts = Object.fromEntries((record?.collections || []).map((c) => [c.modeKey, c.amount]));
  const collectionRemarks = Object.fromEntries((record?.collections || []).map((c) => [c.modeKey, c.remark || '']));
  const saved = { ...collectionAmounts };
  for (const f of config.fields) if (f.kind !== 'collection') saved[f.id] = f.kind === 'manual' ? manualAmountOf(record, f, config) : record?.[f.id];
  const collectionCodes = [...(layout.collectionModes || []).map((m) => m.key), ...Object.keys(collectionAmounts)];
  return visibleBoxFields({ layout, collectionCodes, saved, keepSavedReference: true }, config)
    .map((f) => ({
      ...f,
      value: amount(f.kind === 'collection' ? saved[f.code] : saved[f.id]),
      ...(f.account ? { accountInfo: recordAccount(record, f) } : {}),
      ...(f.remark ? { remarkText: collectionRemarks[f.code] || '' } : {}),
    }));
};

// Read-only views list only the box fields with an amount, as the Collection section lists only the modes entered: a blank or 0 field is left out
// (boxOfRecord already turns blank into 0). With none left the section is not shown at all. Display only: no value or total changes. The entry form
// still shows every visible field.
export const shownBoxFields = (fields = []) => fields.filter((f) => Number(f.value) !== 0 && Number.isFinite(Number(f.value)));

// The one "Total" row at the bottom of the box (display only: no total, stored value, report or export uses it; not added to Total Collection).
// `fields` are the box's visible fields, `valueOf(f)` their value: the typed text on the entry form, the saved number in a read-only view
// (boxOfRecord: `(f) => f.value`). Returns the sum of ALL of them, signed values as they are (a negative reduces it; a manual field counts with its fixed
// sign, so Manual Short and Rounding Off (−) reduce it); null while any value is invalid (not a
// number, more than 2 decimals, or negative where only a non-negative amount is allowed), so a mistyped amount is never shown as 0; undefined when no field
// is visible (no row). Summed in paise, so 0.1 + 0.2 is 0.30.
const invalidAmount = (v, f) => {
  if (typeof v === 'number') return !Number.isFinite(v);
  if (signedAmountProblem(v, f.label)) return true;
  // typed text: only a signed field (Other Adjustment) may be negative; the manual fields are typed as amounts (rule 2026-12-18)
  return !f.signed && Number(v) < 0;
};

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
// A signed collection field (Other Adjustment): + or -, at most 2 decimals, and never 0 once something is typed (blank = not entered). '' when fine.
// Other collection fields keep the "0 or positive" rule (lib/dsrEntry nonNegativeProblem).
export const signedCollectionProblem = (f, value) => {
  if (!f?.signed || blank(value)) return '';
  const format = signedAmountProblem(value, f.label);
  if (format) return format;
  return Number(value) === 0 ? `${f.label} cannot be 0: enter the amount (+ or -), or leave it blank` : '';
};
// The remark of a field that takes one (Other Adjustment): required as soon as an amount is typed, at most `max` characters. '' when fine.
export const remarkProblem = (f, value, remark) => {
  if (!f?.remark || blank(value)) return '';
  const text = String(remark ?? '').trim();
  if (!text) return `${f.label}: a remark is required with the amount (at most ${f.remark.max} characters)`;
  return text.length > f.remark.max ? `${f.label}: the remark can have at most ${f.remark.max} characters` : '';
};
// Every adjustment that explains the Excess / Short (rules 2026-12-16 / 2026-12-18), for lib/dsrEntry splitCheck, signed: the box's collection fields the
// TEMPLATE shows (`templateCodes`) by their explainSign, Tips (+) when the template (`layout`) shows it, and the visible manual fields by their fixed sign
// (`always`: listed even at 0). `valueOf(f)` is the typed amount. [{ label, value, always? }]
export const explainPartsOf = (fields, templateCodes, valueOf, layout = {}) => {
  const shown = new Set((templateCodes || []).map((c) => String(c || '').trim().toUpperCase()));
  const num = (f) => { const n = Number(String(valueOf(f) ?? '').trim() || 0); return Number.isFinite(n) ? n : 0; };
  return fields.flatMap((f) => {
    if (f.kind === 'collection') return f.explainSign && shown.has(f.code) ? [{ label: f.label, value: f.explainSign * num(f) }] : [];
    if (f.kind === 'manual') return [{ label: f.label, value: f.sign * Math.abs(num(f)), always: true }];
    return f.explainSign && layoutShows(layout, f) ? [{ label: f.label, value: f.explainSign * num(f) }] : [];
  });
};

// Every problem of the box's signed / remark fields, as entryIssues items ({ key, message }): `valueOf(f)` the typed amount, `remarkOf(f)` the typed remark.
export const boxFieldIssues = (fields = [], valueOf = () => '', remarkOf = () => '') => fields.flatMap((f) => {
  const out = [];
  const amountProblem = signedCollectionProblem(f, valueOf(f));
  if (amountProblem) out.push({ key: `col-${f.code}`, message: `${amountProblem}.` });
  const remark = remarkProblem(f, valueOf(f), remarkOf(f));
  if (remark) out.push({ key: `col-${f.code}-remark`, message: `${remark}.` });
  return out;
});
export const boxTotal = (fields = [], valueOf = (f) => f.value) => {
  if (fields.length === 0) return undefined;
  const values = fields.map((f) => valueOf(f));
  if (fields.some((f, i) => invalidAmount(values[i], f))) return null;
  const paiseOf = (v, f) => (f.kind === 'manual' ? (f.sign || 1) * Math.round(Math.abs(amount(v)) * 100) : Math.round(amount(v) * 100));
  const paise = values.reduce((s, v, i) => s + paiseOf(v, fields[i]), 0);
  return paise === 0 ? 0 : paise / 100; // never -0
};
