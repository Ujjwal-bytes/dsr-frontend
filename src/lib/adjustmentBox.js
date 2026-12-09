// The "Excess / Short & Adjustments" box (pure, unit-tested): which of its fields a DSR shows and with which value. Which fields and codes exist comes from
// config/adjustmentBox.js. Nothing here changes a total or what is sent: the entry form still keeps the three collection modes in `collections`.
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

// Collection rows of the grid: every row except the box's codes (matched by code, never by label).
export const gridCollectionRows = (rows = [], config = ADJUSTMENT_BOX) => rows.filter((r) => !inBox(r.key, config));

// layout: the template's layout (showTips, showDiscounts, showExcessShort, showRoundingOff).
// collectionCodes: the codes the DSR offers here (entry form: its collection rows; a saved view: the template's modes and the saved modes).
// saved: { fieldId or collection code: saved value } so a saved non-zero amount is never hidden.
// keepSavedReference: also show a saved non-zero Tips / Discounts the template no longer shows (read-only views, as before).
// Returns the visible fields of the box, in the config's order.
export const visibleBoxFields = ({ layout = {}, collectionCodes = [], saved = {}, keepSavedReference = false }, config = ADJUSTMENT_BOX) => {
  const codes = new Set(collectionCodes.map((c) => String(c).toUpperCase()));
  return config.fields.filter((f) => {
    if (f.kind === 'collection') return codes.has(f.code) || nonZero(saved[f.code]);
    if (f.kind === 'manual') return layout?.[f.flag] === true || nonZero(saved[f.id]);
    return layout?.[f.flag] === true || (keepSavedReference && nonZero(saved[f.id]));
  });
};

// The box's one-line hint, naming only the fields it shows.
export const boxHint = (fields = []) => {
  const modes = fields.filter((f) => f.kind === 'collection').map((f) => f.label);
  const others = fields.some((f) => f.kind !== 'collection');
  const list = modes.length > 1 ? `${modes.slice(0, -1).join(', ')} and ${modes.at(-1)}` : modes[0];
  return [
    modes.length ? `${list} ${modes.length > 1 ? 'count' : 'counts'} in Total Collection.` : '',
    others ? `${modes.length ? 'The other amounts are' : 'These amounts are'} recorded for reference and are not part of any total.` : '',
  ].filter(Boolean).join(' ');
};

// The account of Tips / Rounding Off (2026-12-08). A saved DSR holds its own copy, taken when it was saved (backend services/adjustmentAccounts.js): a later change
// of the mapping never changes it. Rounding Off may be linked to a customer instead of a GL (the existing "GL or customer" rule); Tips to a GL only.
export const ACCOUNT_FIELDS = { tips: { gl: 'tipsGlCode' }, roundingOff: { gl: 'roundingOffGlCode', customer: 'roundingOffCustomerCode' } };
export const GL_NOT_SET = 'GL not set';
// { glCode, customerCode } -> { text, missing }.
export const accountLabel = ({ glCode, customerCode } = {}) => {
  if (glCode) return { text: glCode, missing: false };
  if (customerCode) return { text: `Customer ${customerCode}`, missing: false };
  return { text: GL_NOT_SET, missing: true };
};
// The account a saved DSR holds for a box field, or undefined for a field without one.
export const recordAccount = (record, f) => {
  const keys = f && f.account && ACCOUNT_FIELDS[f.account];
  if (!keys) return undefined;
  return accountLabel({ glCode: record?.[keys.gl], customerCode: keys.customer ? record?.[keys.customer] : '' });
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
  const saved = { ...collectionAmounts };
  for (const f of config.fields) if (f.kind !== 'collection') saved[f.id] = record?.[f.id];
  const collectionCodes = [...(layout.collectionModes || []).map((m) => m.key), ...Object.keys(collectionAmounts)];
  return visibleBoxFields({ layout, collectionCodes, saved, keepSavedReference: true }, config)
    .map((f) => ({ ...f, value: amount(f.kind === 'collection' ? saved[f.code] : saved[f.id]), ...(f.account ? { accountInfo: recordAccount(record, f) } : {}) }));
};

// The one "Total" row at the bottom of the box (display only: no total, stored value, report or export uses it; not added to Total Collection).
// `fields` are the box's visible fields, `valueOf(f)` their value: the typed text on the entry form, the saved number in a read-only view
// (boxOfRecord: `(f) => f.value`). Returns the sum of ALL of them, signed values as they are (a negative reduces it); null while any value is invalid (not a
// number, more than 2 decimals, or negative where only a non-negative amount is allowed), so a mistyped amount is never shown as 0; undefined when no field
// is visible (no row). Summed in paise, so 0.1 + 0.2 is 0.30.
const invalidAmount = (v, f) => {
  if (typeof v === 'number') return !Number.isFinite(v);
  if (signedAmountProblem(v, f.label)) return true;
  return f.kind !== 'manual' && Number(v) < 0;
};
export const boxTotal = (fields = [], valueOf = (f) => f.value) => {
  if (fields.length === 0) return undefined;
  const values = fields.map((f) => valueOf(f));
  if (fields.some((f, i) => invalidAmount(values[i], f))) return null;
  const paise = values.reduce((s, v) => s + Math.round(amount(v) * 100), 0);
  return paise === 0 ? 0 : paise / 100; // never -0
};
