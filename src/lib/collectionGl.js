// Collection GL mapping section of the Revenue Head form (pure, unit-tested). Each head holds one GL per collection mode. The server applies the same rules on save (backend
// masterController resolveCollectionGlMappings); this only decides what the section offers and how it reads.
//  - Listed: every ACTIVE mode, and an INACTIVE mode this head still maps, so the row can be cleared.
//  - A GL can be chosen when it is ACTIVE, is not on another row of this head and is not this head's Item revenue GL.
// modes: [{ collectionCode, collectionName, status }], gls: [{ glCode, glName, status }] (GET /revenue-heads/gl-mapping-options)
// mappings: [{ collectionCode, glCode }], the head's rows; a mode with no row is not mapped.

// The view filter, with how many rows each view holds. The views do not overlap, so they add up to All: progress counts active modes, so Mapped and Not mapped count
// active modes too, and an inactive mode that still holds a mapping has a view of its own while one exists.
export const viewOptions = (rows = []) => {
  const active = rows.filter((r) => r.status === 'ACTIVE');
  const mapped = active.filter((r) => r.mapped).length;
  const inactive = rows.length - active.length;
  return [
    { value: '', label: `All ${rows.length}` },
    { value: 'UNMAPPED', label: `Not mapped ${active.length - mapped}` },
    { value: 'MAPPED', label: `Mapped ${mapped}` },
    ...(inactive ? [{ value: 'INACTIVE', label: `Inactive ${inactive}` }] : []),
  ];
};

export const glLabel = (gl) => (gl ? `${gl.glCode} · ${gl.glName}` : '');

export const mappingRows = (modes = [], gls = [], mappings = []) => {
  const byGl = new Map(gls.map((g) => [g.glCode, g]));
  const held = new Map((mappings || []).map((m) => [m.collectionCode, m.glCode]));
  const listed = modes.filter((m) => m.status === 'ACTIVE' || held.has(m.collectionCode));
  return [...listed.filter((m) => m.status === 'ACTIVE'), ...listed.filter((m) => m.status !== 'ACTIVE')] // inactive modes last: they only need clearing
    .map((m) => {
      const glCode = held.get(m.collectionCode) || '';
      const gl = byGl.get(glCode) || null;
      return {
        collectionCode: m.collectionCode,
        collectionName: m.collectionName,
        status: m.status,
        glCode,
        gl,
        mapped: Boolean(glCode),
        glInactive: Boolean(glCode) && (!gl || gl.status !== 'ACTIVE'),
      };
    });
};

export const mappingSummary = (rows = []) => {
  const active = rows.filter((r) => r.status === 'ACTIVE');
  return { total: active.length, mapped: active.filter((r) => r.mapped).length };
};

export const filterRows = (rows = [], { query = '', view = '' } = {}) => {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (view === 'MAPPED' && (!r.mapped || r.status !== 'ACTIVE')) return false;
    if (view === 'UNMAPPED' && (r.mapped || r.status !== 'ACTIVE')) return false;
    if (view === 'INACTIVE' && r.status === 'ACTIVE') return false;
    if (!q) return true;
    return [r.collectionCode, r.collectionName, r.glCode, r.gl?.glName].some((v) => String(v || '').toLowerCase().includes(q));
  });
};

// What one row's picker offers: its current GL and every other ACTIVE GL, each with the reason it cannot be chosen, if any.
export const glChoices = (gls = [], rows = [], { rowCode = '', query = '', itemGlCode = '' } = {}) => {
  const q = query.trim().toLowerCase();
  const current = rows.find((r) => r.collectionCode === rowCode)?.glCode || '';
  const usedBy = new Map(rows.filter((r) => r.mapped && r.collectionCode !== rowCode).map((r) => [r.glCode, r.collectionName]));
  return gls
    .filter((g) => g.status === 'ACTIVE' || g.glCode === current)
    .filter((g) => !q || String(g.glCode).toLowerCase().includes(q) || String(g.glName).toLowerCase().includes(q))
    .map((g) => {
      let reason = null;
      if (usedBy.has(g.glCode)) reason = `Used by ${usedBy.get(g.glCode)}`;
      else if (itemGlCode && g.glCode === itemGlCode) reason = 'Item revenue GL';
      return { ...g, current: g.glCode === current, disabled: Boolean(reason), reason };
    });
};

// The head's rows after one row changes. A blank GL removes the row: the mode is simply not mapped.
export const withMapping = (mappings = [], collectionCode, glCode) => {
  const rest = (mappings || []).filter((m) => m.collectionCode !== collectionCode);
  return glCode ? [...rest, { collectionCode, glCode }] : rest;
};

// Enter in the search box works with what the search found: it opens the first row that can be changed. It never saves the form. Null when nothing can be opened.
export const searchEnterTarget = (shown = []) => shown.find((r) => r.status === 'ACTIVE') || null;

// Where focus belongs after a row is cleared, whose clear button has just gone: the row itself if it is still listed and can be changed, otherwise the next such row. Null
// when there is none, and the caller falls back to the search box. `before` and `after` are the listed rows either side of the clear.
export const focusAfterClear = (before = [], after = [], collectionCode = '') => {
  const usable = new Set(after.filter((r) => r.status === 'ACTIVE').map((r) => r.collectionCode));
  if (usable.has(collectionCode)) return collectionCode;
  const at = before.findIndex((r) => r.collectionCode === collectionCode);
  return before.slice(at + 1).find((r) => usable.has(r.collectionCode))?.collectionCode || [...usable][0] || null;
};

// Whether a row's value is what is stored: SAVED, UNSAVED (also a saved row that was cleared), ERROR, or NONE. On a new head nothing is stored yet, so a chosen account is
// UNSAVED. An inactive or missing GL has its own warning, and is not presented as settled.
export const rowSaveState = (row, savedMappings = [], { editing = false, hasError = false } = {}) => {
  if (hasError) return 'ERROR';
  if (!editing) return row.mapped ? 'UNSAVED' : 'NONE';
  if ((savedGlOf(savedMappings, row.collectionCode) || '') !== (row.glCode || '')) return 'UNSAVED';
  return row.mapped && !row.glInactive ? 'SAVED' : 'NONE';
};

// The next row that still needs an account, after the one just filled in. Inactive modes never do.
export const nextRowAfter = (rows = [], collectionCode = '') => {
  const at = rows.findIndex((r) => r.collectionCode === collectionCode);
  return rows.slice(at + 1).find((r) => r.status === 'ACTIVE' && !r.mapped) || null;
};

export const savedGlOf = (saved = [], collectionCode = '') => (saved || []).find((m) => m.collectionCode === collectionCode)?.glCode || '';

// How many modes differ from what is saved, whatever the row order.
export const mappingChangeCount = (mappings = [], saved = []) => {
  const now = new Map((mappings || []).map((m) => [m.collectionCode, m.glCode]));
  const was = new Map((saved || []).map((m) => [m.collectionCode, m.glCode]));
  return [...new Set([...now.keys(), ...was.keys()])].filter((code) => now.get(code) !== was.get(code)).length;
};

export const mappingsEqual = (a = [], b = []) => {
  const key = (list) => (list || []).map((m) => `${m.collectionCode}=${m.glCode}`).sort().join('|');
  return key(a) === key(b);
};

// The same checks the server makes on the rows themselves, so problems show before a save (for example after the Item revenue GL changed). [{ collectionCode, message }]
export const mappingProblems = (mappings = [], itemGlCode = '', modes = []) => {
  const name = new Map(modes.map((m) => [m.collectionCode, m.collectionName]));
  const first = new Map();
  const problems = [];
  for (const m of mappings || []) {
    if (itemGlCode && m.glCode === itemGlCode) problems.push({ collectionCode: m.collectionCode, message: `${m.glCode} is this head's Item revenue GL. Each collection and the item need a separate GL.` });
    else if (first.has(m.glCode)) problems.push({ collectionCode: m.collectionCode, message: `${m.glCode} is already used for ${name.get(first.get(m.glCode)) || first.get(m.glCode)}. Each collection needs a separate GL.` });
    else first.set(m.glCode, m.collectionCode);
  }
  return problems;
};

// Row errors ([{ collectionCode, message }]) as a lookup by collection code.
export const rowErrorMap = (errors = []) => Object.fromEntries((Array.isArray(errors) ? errors : []).filter((e) => e?.collectionCode).map((e) => [e.collectionCode, e.message]));
