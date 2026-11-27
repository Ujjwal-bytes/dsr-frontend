// Multi-select filters (pure, unit-tested). A multi-select filter value is ONE comma-separated string, e.g. "BLR,DEL", in the URL, in the
// draft / applied filter state and in the API request: the server reads the same convention (see strList in the backend). An empty string
// means "no filter" (every value), exactly as the single-select "All …" option did, so existing links and saved URLs keep working.

// "BLR, DEL,BLR" -> ['BLR', 'DEL']: distinct, non-empty values in their original order.
export const parseMulti = (value) => {
  if (Array.isArray(value)) return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))];
  return [...new Set(String(value || '').split(',').map((v) => v.trim()).filter(Boolean))];
};

// ['DEL', 'BLR'] -> "BLR,DEL". Sorted, so the same selection always gives the same URL / request whatever order it was ticked in.
export const joinMulti = (values) => parseMulti(values).sort().join(',');

export const toggleValue = (values, value) => (values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);

// Options whose label or value contain the query (case-insensitive).
export const filterOptions = (options = [], query = '') => {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  return options.filter((o) => String(o.label).toLowerCase().includes(q) || String(o.value).toLowerCase().includes(q));
};

// "Select all" adds every option currently shown (the search narrows it); "Clear" removes the shown options, or everything when not
// searching. Values selected but hidden by the search are kept, so searching never loses a selection.
export const selectShown = (values, shown) => parseMulti([...values, ...shown.map((o) => o.value)]);
export const clearShown = (values, shown, query = '') => (query.trim() ? values.filter((v) => !shown.some((o) => o.value === v)) : []);

// What the closed control says: the "All …" label when nothing is selected, the labels when they fit (up to `maxLabels`), otherwise a
// count. A selected value that is no longer an option (e.g. from an old link) is shown by its raw value rather than dropped.
export const multiSummary = (values, options = [], { allLabel = 'All', maxLabels = 2 } = {}) => {
  const selected = parseMulti(values);
  if (selected.length === 0) return allLabel;
  if (selected.length > maxLabels) return `${selected.length} selected`;
  const labelOf = new Map(options.map((o) => [o.value, o.label]));
  return selected.map((v) => labelOf.get(v) ?? v).join(', ');
};

// True when the filter narrows anything. Filter counts ("More filters (n)") count a filter once, however many values it holds.
export const hasSelection = (value) => parseMulti(value).length > 0;
