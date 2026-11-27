// Master Data screens: display and form helpers (pure, unit-tested). Nothing here changes a stored value or what is sent to the API;
// codes stay the identifiers, these helpers only decide how they are shown and checked before submission.

export const STATUS_SEGMENTS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

export const MASTER_PAGE_SIZES = [15, 50, 100]; // the server caps a master page at 200

// The permission that activates / deactivates a master's records: `<prefix>_DELETE`, except Item Master, which has its own
// ITEM_MASTER_STATUS_UPDATE. Mirrors statusPermission in backend/src/controllers/masterController.js.
const STATUS_PERMISSION = { 'item-masters': 'ITEM_MASTER_STATUS_UPDATE', 'collection-modes': 'COLLECTION_MODE_STATUS_UPDATE', customers: 'CUSTOMER_STATUS_UPDATE' };
export const statusPermission = (type, prefix) => STATUS_PERMISSION[type] || `${prefix}_DELETE`;

// 18 -> "18%", 2.5 -> "2.5%", 12.125 -> "12.13%". The stored number is never rounded, only its display.
export const fmtRate = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
};

// code -> { names: [...], active } for showing a referenced master by name. A code can carry several names (the approved Business Area
// list repeats 6216 / 6217 under different names), so every name is kept and the caller decides how to show an ambiguous code.
export const buildLookup = (records = [], codeKey, nameKey) => {
  const map = new Map();
  for (const r of records) {
    const code = r?.[codeKey];
    if (code === undefined || code === null || code === '') continue;
    const entry = map.get(code) || { names: [], active: false };
    const name = nameKey ? r[nameKey] : undefined;
    if (name !== undefined && name !== null && name !== '' && !entry.names.includes(name)) entry.names.push(name);
    if (r.status === 'ACTIVE') entry.active = true;
    map.set(code, entry);
  }
  return map;
};

// How a referenced code reads in a table cell: { code, name, others } — name only when it is unambiguous, `others` = how many more
// names share the code (0 when the code has one name or none is known).
export const lookupLabel = (map, code) => {
  const entry = map?.get?.(code);
  if (!entry || entry.names.length === 0) return { code: code ?? '', name: '', others: 0 };
  if (entry.names.length === 1) return { code, name: entry.names[0], others: 0 };
  return { code, name: '', others: entry.names.length };
};

// A field label inside a sentence: lower case, except an abbreviation that must stay readable ("Select item revenue GL").
export const labelInSentence = (label = '') => String(label).toLowerCase().replace(/\bgl\b/g, 'GL');

// Dropdown text for a referenced master, with the code that is actually stored.
export const refOptionText = (opt, { valueKey, labelKey, format } = {}) => {
  const code = opt?.[valueKey] ?? '';
  const raw = labelKey ? opt?.[labelKey] : '';
  const label = format ? format(opt) : raw;
  const extra = opt?._sameCode ? ` (+${opt._sameCode} more ${opt._sameCode === 1 ? 'name' : 'names'} with this code)` : '';
  return label && label !== code ? `${label} — ${code}${extra}` : `${code}${extra}`;
};

// One entry per code (the first one), counting how many other rows share it. Used where a form stores only the code.
export const uniqueByCode = (records = [], valueKey) => {
  const byCode = new Map();
  for (const o of records) {
    const first = byCode.get(o[valueKey]);
    if (first) first._sameCode += 1; else byCode.set(o[valueKey], { ...o, _sameCode: 0 });
  }
  return [...byCode.values()];
};

const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// Item Master rules, mirroring backend/src/models/ItemMaster.js (a parity test runs both on the same inputs). The server trims and
// upper-cases the code BEFORE checking its length and characters, so the same normalisation is applied here.
export const ITEM_CODE_MAX = 10;
const ITEM_CODE_PATTERN = /^[A-Z0-9_-]+$/;
// Invisible control characters (C0, DEL, C1, line / paragraph separators, bidi embedding / override / isolate controls). Letters of any
// script, digits, spaces, ZWJ / ZWNJ and punctuation stay allowed.
const ITEM_NAME_CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
export const itemCodeProblem = (value) => {
  const code = String(value).trim().toUpperCase();
  if (code.length > ITEM_CODE_MAX) return `Item code can have at most ${ITEM_CODE_MAX} characters.`;
  return ITEM_CODE_PATTERN.test(code) ? null : 'Item code may contain only letters, digits, hyphens and underscores.';
};
export const itemNameProblem = (value) => (ITEM_NAME_CONTROL_CHARS.test(String(value).trim())
  ? 'Item name cannot contain line breaks, tabs or other invisible control characters.'
  : null);

// Collection Master fields: the same rules as backend/src/models/CollectionMode.js.
// Business Area code: one record per code, compared trimmed and upper-cased (as the server stores it). `records` are rows found by a search
// for the code; the server and the unique index still decide, this only shows the message before the round trip.
export const normaliseBusinessAreaCode = (value) => String(value ?? '').trim().toUpperCase();
export const businessAreaCodeTakenMessage = (code) => `Business Area code [${normaliseBusinessAreaCode(code)}] already exists. Each Business Area code can be used only once.`;
export const businessAreaCodeTaken = (code, records = []) => {
  const wanted = normaliseBusinessAreaCode(code);
  return wanted !== '' && records.some((r) => normaliseBusinessAreaCode(r?.businessAreaCode) === wanted);
};

export const collectionCodeProblem = (value) => {
  const code = String(value).trim().toUpperCase();
  if (code.length < 2 || code.length > 30) return 'Collection code must have 2 to 30 characters.';
  return /^[A-Z0-9_]+$/.test(code) ? null : 'Collection code may contain only letters, digits and underscores.';
};
export const collectionNameProblem = (value) => (ITEM_NAME_CONTROL_CHARS.test(String(value).trim())
  ? 'Collection name cannot contain line breaks, tabs or other invisible control characters.'
  : null);

// Field-level checks run before a save, mirroring rules the server already enforces (required, maximum length, number range, a field's
// own `check`), so the message appears next to the field instead of after a round trip. The server still validates everything.
// fields: [{ name, label, required?, maxLength?, type?, min?, max?, check?(value) -> message | null }] -> { [name]: message }
export const validateFields = (fields = [], data = {}) => {
  const errors = {};
  for (const f of fields) {
    const v = data[f.name];
    const label = f.errorLabel || f.label;
    if (f.required && isBlank(v)) { errors[f.name] = `${label} is required.`; continue; }
    if (isBlank(v)) continue;
    if (f.maxLength && typeof v === 'string' && v.trim().length > f.maxLength) {
      errors[f.name] = `${label} can have at most ${f.maxLength} characters.`;
      continue;
    }
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) errors[f.name] = `${label} must be a number.`;
      else if (f.min !== undefined && n < f.min) errors[f.name] = `${label} cannot be less than ${f.min}.`;
      else if (f.max !== undefined && n > f.max) errors[f.name] = `${label} cannot be more than ${f.max}.`;
      continue;
    }
    const problem = f.check ? f.check(v) : null;
    if (problem) errors[f.name] = problem;
  }
  return errors;
};

// Which empty state a list shows: 'filtered' (search / status narrowed it to nothing) or 'none' (nothing exists yet).
export const emptyKind = ({ search = '', status = '' } = {}) => (String(search).trim() || status ? 'filtered' : 'none');

// One dependency line in the deactivation dialogs (same wording as before).
export const dependencyLine = (d) =>
  `${d.label}: ${d.count}${d.sample?.length ? ` (${d.sample.join(', ')}${d.count > d.sample.length ? ', …' : ''})` : ''} — ${d.effect}.`;

// "OUT1, OUT2, OUT3 +4 more" for a cell that lists many identifiers; the full list goes in a tooltip.
export const shortList = (items = [], max = 2) => {
  if (items.length <= max) return items.join(', ');
  return `${items.slice(0, max).join(', ')} +${items.length - max} more`;
};

// Which form field a server message is about (fields declare `serverMatch`, a RegExp), so the message can sit next to that field.
// Returns the field name, or null when the message is general.
export const matchServerError = (message = '', fields = []) => {
  for (const f of fields) if (f.serverMatch && f.serverMatch.test(message)) return f.name;
  return null;
};
