// Customer Master and the GL / Customer mappings that use it (pure, unit-tested). The server applies the same rules on save (backend masterController); this only decides
// what the forms offer and how they read.
//   options:  [{ code, name, status }]  (customers: customerCode / customerName, GL accounts: glCode / glName, normalised by asOptions)

import { INCOMPLETE_MESSAGE } from './postingTarget.js';

const MAX_AMOUNT = 1e12;

// Customer Master form checks, the same rules as the schema (backend models/Customer.js). Error message or null.
export const customerCodeProblem = (value = '') => {
  const v = String(value || '').trim().toUpperCase();
  if (!v) return null;
  if (v.length > 10) return 'Customer code can have at most 10 characters.';
  if (!/^[A-Z0-9_-]+$/.test(v)) return 'Customer code may contain only letters, digits, hyphens and underscores.';
  return null;
};
// eslint-disable-next-line no-control-regex
export const customerNameProblem = (value = '') => (/[\x00-\x1f\x7f]/.test(String(value || '')) ? 'Customer name must be on one line, without tabs or other invisible characters.' : null);

// A master list from the API as picker options.
export const asOptions = (records = [], codeKey, nameKey) => (records || []).map((r) => ({ code: r[codeKey], name: r[nameKey] || '', status: r.status || 'ACTIVE' }));
export const customerOptions = (customers = []) => asOptions(customers, 'customerCode', 'customerName');
export const glOptions = (gls = []) => asOptions(gls, 'glCode', 'glName');

export const optionLabel = (o) => (o ? (o.name ? `${o.code} · ${o.name}` : o.code) : '');

// What a picker offers: every ACTIVE option plus the current value (whatever its status, so a record keeps showing what it holds), filtered by code or name.
// The current value is listed first. An inactive current value is marked, and cannot be chosen again once changed.
export const pickerChoices = (options = [], { query = '', current = '' } = {}) => {
  const q = String(query || '').trim().toLowerCase();
  const listed = (options || []).filter((o) => o.status === 'ACTIVE' || (current && o.code === current));
  const matches = listed.filter((o) => !q || String(o.code).toLowerCase().includes(q) || String(o.name || '').toLowerCase().includes(q));
  return [...matches.filter((o) => o.code === current), ...matches.filter((o) => o.code !== current)]
    .map((o) => ({ ...o, current: Boolean(current) && o.code === current, inactive: o.status !== 'ACTIVE' }));
};

// How a stored code reads: the option it names, or a note that it is missing or inactive (it stays until changed).
export const describeValue = (options = [], code = '') => {
  if (!code) return { code: '', option: null, state: 'NONE' };
  const option = (options || []).find((o) => o.code === code) || null;
  if (!option) return { code, option: null, state: 'MISSING' };
  return { code, option, state: option.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE' };
};

// ---- Revenue Head: customer per collection mode ---------------------------------------------------------------------------------------------------------------
// modes: [{ collectionCode, collectionName, status }], customers: picker options, mappings: [{ collectionCode, customerCode }]
// saved: the head's stored rows (editing), so an inactive mode whose stored customer was just cleared stays listed until the form is saved or the clear is undone.
// Listed: every ACTIVE mode, and an INACTIVE mode this head maps now or in what is saved. Independent of the head's Collection GL mappings.
export const customerMappingRows = (modes = [], customers = [], mappings = [], saved = []) => {
  const byCode = new Map((customers || []).map((c) => [c.code, c]));
  const held = new Map((mappings || []).map((m) => [m.collectionCode, m.customerCode]));
  const stored = new Map((saved || []).map((m) => [m.collectionCode, m.customerCode]));
  const listed = (modes || []).filter((m) => m.status === 'ACTIVE' || held.has(m.collectionCode) || stored.has(m.collectionCode));
  return [...listed.filter((m) => m.status === 'ACTIVE'), ...listed.filter((m) => m.status !== 'ACTIVE')].map((m) => {
    const customerCode = held.get(m.collectionCode) || '';
    const customer = byCode.get(customerCode) || null;
    return {
      collectionCode: m.collectionCode,
      collectionName: m.collectionName,
      status: m.status,
      customerCode,
      customer,
      savedCustomerCode: stored.get(m.collectionCode) || '',
      mapped: Boolean(customerCode),
      customerInactive: Boolean(customerCode) && (!customer || customer.status !== 'ACTIVE'),
    };
  });
};

// What a row allows, matching the server rule (a mode can be newly mapped only while it is ACTIVE; an existing mapping can always be cleared, and an unchanged one
// is always kept):
//   'PICK'        an ACTIVE mode: choose, change or clear its customer
//   'CLEAR_ONLY'  an INACTIVE mode that still holds a customer: the customer is shown read-only and can only be cleared (never changed to another one)
//   'CLEARED'     an INACTIVE mode whose stored customer was cleared on this form: it can only be restored (undo) to that same stored customer
//   'NONE'        anything else
export const customerRowEditMode = (row = {}) => {
  if (row.status === 'ACTIVE') return 'PICK';
  if (row.mapped) return 'CLEAR_ONLY';
  return row.savedCustomerCode ? 'CLEARED' : 'NONE';
};

// The head's rows after one row changes. A blank customer removes the row.
export const withCustomerMapping = (mappings = [], collectionCode, customerCode) => {
  const rest = (mappings || []).filter((m) => m.collectionCode !== collectionCode);
  return customerCode ? [...rest, { collectionCode, customerCode }] : rest;
};

export const customerMappingsEqual = (a = [], b = []) => {
  const key = (list) => (list || []).map((m) => `${m.collectionCode}=${m.customerCode}`).sort().join('|');
  return key(a) === key(b);
};

export const customerMappingChangeCount = (mappings = [], saved = []) => {
  const now = new Map((mappings || []).map((m) => [m.collectionCode, m.customerCode]));
  const was = new Map((saved || []).map((m) => [m.collectionCode, m.customerCode]));
  return [...new Set([...now.keys(), ...was.keys()])].filter((code) => now.get(code) !== was.get(code)).length;
};

export const filterCustomerRows = (rows = [], query = '') => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => [r.collectionCode, r.collectionName, r.customerCode, r.customer?.name].some((v) => String(v || '').toLowerCase().includes(q)));
};

// Server row errors tagged as customer mapping errors ([{ collectionCode, message, kind: 'customer' }]) by collection code. GL row errors have no kind.
export const customerRowErrors = (errors = []) => Object.fromEntries((Array.isArray(errors) ? errors : [])
  .filter((e) => e?.collectionCode && e.kind === 'customer').map((e) => [e.collectionCode, e.message]));
export const glRowErrors = (errors = []) => (Array.isArray(errors) ? errors : []).filter((e) => e?.kind !== 'customer');

// ---- Excess / Short, Rounding Off and Tips mapping (Collection Master) ------------------------------------------------------------------------------------------
// One company-wide mapping per adjustment, saved separately. "Post to outlet customer" (2026-12-15, lib/postingTarget.js): ticked = the outlet's customer, no GL /
// customer; not ticked = a GL account or a customer, never both. Excess / Short, Rounding Off and Tips cannot be saved with nothing set (INCOMPLETE_MESSAGE); one saved
// that way earlier stays as it is and shows as incomplete. Tips follows the same rule since 2026-12-18 (it is sent to SAP); `glOnly` (GL or "Not set", never
// a customer) is kept for a mapping the server marks so, which none is now.
// draft: { postToOutletCustomer, linkType: 'GL' | 'CUSTOMER' | 'NONE' (Tips only) | '', glCode, customerCode }. Both codes are kept while editing, so switching
// the type back restores the earlier choice; only the chosen one is sent.
export const LINK_TYPES = [{ value: 'GL', label: 'GL account' }, { value: 'CUSTOMER', label: 'Customer' }, { value: 'NONE', label: 'Not set' }];
// A glOnly mapping: a GL account or Not set. The others (all of them now): a GL account or a customer.
export const linkTypesOf = (mapping = {}) => LINK_TYPES.filter((t) => (mapping.glOnly ? t.value !== 'CUSTOMER' : t.value !== 'NONE'));

export const adjustmentDraftOf = (mapping = {}) => {
  const saved = mapping.linkType === 'GL' || mapping.linkType === 'CUSTOMER' ? mapping.linkType : mapping.glCode ? 'GL' : mapping.customerCode ? 'CUSTOMER' : '';
  return {
    postToOutletCustomer: mapping.postToOutletCustomer === true,
    linkType: saved || (mapping.glOnly ? (mapping.updatedAt ? 'NONE' : 'GL') : ''),
    glCode: mapping.glCode || '',
    customerCode: mapping.customerCode || '',
  };
};

// What a save sends: the flag and the chosen link only, the other blank (both blank when ticked or "Not set").
export const adjustmentPayload = (draft = {}) => {
  const ticked = draft.postToOutletCustomer === true;
  return {
    postToOutletCustomer: ticked,
    glCode: !ticked && draft.linkType === 'GL' ? draft.glCode || '' : '',
    customerCode: !ticked && draft.linkType === 'CUSTOMER' ? draft.customerCode || '' : '',
  };
};

export const adjustmentChanged = (draft = {}, mapping = {}) => {
  const p = adjustmentPayload(draft);
  return p.postToOutletCustomer !== (mapping.postToOutletCustomer === true) || p.glCode !== (mapping.glCode || '') || p.customerCode !== (mapping.customerCode || '');
};

// Problems a save would be refused for, checked before sending: nothing set (not ticked, no GL or customer chosen; Tips excepted), no value for the chosen type,
// or a newly chosen value that is inactive or unknown. [{ field: 'linkType' | 'glCode' | 'customerCode', message }]
export const adjustmentProblems = (draft = {}, mapping = {}, { gls = [], customers = [] } = {}) => {
  if (draft.postToOutletCustomer === true || (mapping.glOnly && draft.linkType === 'NONE')) return [];
  if (draft.linkType !== 'GL' && draft.linkType !== 'CUSTOMER') return [{ field: 'linkType', message: INCOMPLETE_MESSAGE }];
  const [field, options, noun] = draft.linkType === 'GL' ? ['glCode', gls, 'GL account'] : ['customerCode', customers, 'Customer'];
  const value = draft[field] || '';
  if (!value) return [{ field, message: `Select the ${noun === 'Customer' ? 'customer' : 'GL account'}` }];
  if (value === (mapping[field] || '')) return [];
  const d = describeValue(options, value);
  if (d.state === 'MISSING') return [{ field, message: `${noun} ${value} does not exist` }];
  if (d.state === 'INACTIVE') return [{ field, message: `${noun} ${value} is inactive and cannot be selected` }];
  return [];
};

// ---- Manual DSR amounts (Manual Excess / Short, Rounding Off) --------------------------------------------------------------------------------------------------
// Signed: positive, zero and negative amounts with decimals are allowed. Blank means 0. Returns an error message, or null.
export const signedAmountProblem = (value, label) => {
  if (value === '' || value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return `${label}: enter a number, for example 12.50 or -3.75`;
  const n = Number(s);
  if (!Number.isFinite(n) || Math.abs(n) > MAX_AMOUNT) return `${label}: the amount is too large`;
  if (/\.\d{3,}$/.test(s)) return `${label}: use at most 2 decimal places`;
  return null;
};

// The value sent to the server: a number, 0 when blank.
export const signedAmountValue = (value) => {
  if (value === '' || value === null || value === undefined) return 0;
  const n = Number(String(value).trim());
  if (!Number.isFinite(n)) return 0;
  const r = Math.sign(n) * (Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100); // half away from zero, as the server rounds
  return r === 0 ? 0 : r; // never -0
};

// A saved amount as the form's text: blank for 0, so an untouched field stays blank.
export const signedAmountText = (n) => (n ? String(n) : '');
