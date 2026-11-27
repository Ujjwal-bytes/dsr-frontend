// Pure tax helpers shared by DSR Entry (preview) and the Template editor. They mirror the server rules in
// backend/src/utils/dsrCalc.js and templateLayout.js; the server stays the source of truth and recalculates everything.

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const hasAmount = (v) => v !== undefined && v !== null && v !== '';
const toNumber = (v) => (hasAmount(v) ? Number(v) : 0);

// taxMap: { [taxCode]: { percentage, status } }. A valid rate of 0 is fine; only a missing / unknown / inactive code is a problem.
export const buildTaxMap = (taxCodes) =>
  Object.fromEntries((taxCodes || []).map((t) => [t.taxCode, { percentage: t.taxPercentage, status: t.status }]));

export const taxCodeProblem = (taxCode, taxMap) => {
  if (!taxCode) return 'has no Tax Code';
  const t = taxMap[taxCode];
  if (!t) return `uses Tax Code [${taxCode}], which does not exist`;
  if (t.status !== 'ACTIVE') return `uses Tax Code [${taxCode}], which is inactive`;
  if (!Number.isFinite(Number(t.percentage))) return `uses Tax Code [${taxCode}], which has no valid rate`;
  return '';
};

// Tax per head for the entered amounts. A head whose Tax Code is not usable is reported in `problems` (never silently 0%),
// but only when an amount is actually being entered for it, because the server only validates the lines it receives.
export const previewTax = (heads, revenue, taxMap) => {
  const taxByHead = {};
  const problems = [];
  for (const h of heads) {
    const amt = toNumber(revenue[h.revenueCode]);
    const problem = taxCodeProblem(h.taxCode, taxMap);
    if (problem) {
      taxByHead[h.revenueCode] = 0;
      if (hasAmount(revenue[h.revenueCode])) problems.push({ revenueCode: h.revenueCode, revenueHead: h.revenueHead, message: `Revenue Head [${h.revenueCode}] ${problem}.` });
    } else {
      taxByHead[h.revenueCode] = round2((amt * taxMap[h.taxCode].percentage) / 100);
    }
  }
  return { taxByHead, problems };
};

// Same display grouping as taxColumnsFor on the server: a head is counted in the first column that lists it, and positive
// tax on unmapped heads appears once as "Other Tax". Never changes the total tax.
export const groupTaxByColumn = (taxColumns, taxByHead) => {
  const owner = new Map();
  for (const c of taxColumns || []) for (const h of c.revenueHeads) if (!owner.has(h)) owner.set(h, c.key);
  const cols = (taxColumns || []).map((c) => ({
    key: c.key,
    label: c.label,
    amount: round2(Object.entries(taxByHead).filter(([code]) => owner.get(code) === c.key).reduce((s, [, v]) => s + v, 0)),
  }));
  const other = round2(Object.entries(taxByHead).filter(([code]) => !owner.has(code)).reduce((s, [, v]) => s + v, 0));
  if (other > 0) cols.push({ key: 'OTHER', label: 'Other Tax', amount: other });
  return cols;
};

// Revenue Heads listed in more than one tax column: [{ revenueCode, columns: [label, ...] }]. Empty when the layout is valid.
export const findTaxColumnOverlaps = (taxColumns) => {
  const owners = new Map();
  for (const c of taxColumns || []) {
    for (const h of c.revenueHeads || []) owners.set(h, [...(owners.get(h) || []), c.label || c.key || 'unnamed column']);
  }
  return [...owners].filter(([, cols]) => cols.length > 1).map(([revenueCode, columns]) => ({ revenueCode, columns }));
};

export const overlapMessage = (overlaps) =>
  `A Revenue Head can belong to only one tax column. ${overlaps.map((o) => `[${o.revenueCode}] is in ${o.columns.join(' and ')}`).join('; ')}.`;
