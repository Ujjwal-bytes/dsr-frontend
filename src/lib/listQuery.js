// Pure request helpers of usePagedList (no React, unit-tested).

// The query a search box sends: surrounding spaces are not part of it, and only spaces means no search.
export const searchQuery = (raw) => (typeof raw === 'string' ? raw.trim() : '');

// The rows a paged list may show for the filters now in force. Rows loaded for another filter combination (e.g. the previous date) are never
// shown, and a disabled list (a required date is missing) shows none.
export const rowsFor = (loaded, key, enabled = true) => (enabled && loaded && loaded.key === key ? loaded.records : []);

// GET parameters of one page of a server-side list. Empty search / status / sort are left out; the search always travels with every page,
// status and sort, so paging or re-sorting never drops it.
export const listRequestParams = ({ baseParams = {}, page = 1, limit = 20, search = '', status = '', sort = '' } = {}) => {
  const params = { ...baseParams, page, limit };
  const q = searchQuery(search);
  if (q) params.search = q;
  if (status) params.status = status;
  if (sort) params.sort = sort;
  return params;
};

// The filters an "Export to Excel" request sends: the list's search / status / other filters, without paging (the export takes every matching row).
// Blank values are left out, like listRequestParams.
export const exportParams = ({ search = '', status = '', ...rest } = {}) => {
  const params = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const q = searchQuery(search);
  if (q) params.search = q;
  if (status) params.status = status;
  return params;
};

// ---- Column sorting (one convention for every list: 'field' = ascending, '-field' = descending) ------------------------------------------------
// The direction a column is sorted in now: 'asc', 'desc', or null when the list is sorted by something else.
export const sortDirection = (sort, key) => {
  if (!key || !sort) return null;
  if (sort === key) return 'asc';
  if (sort === `-${key}`) return 'desc';
  return null;
};
// Clicking a column header: ascending first, then descending, then ascending again.
export const nextSort = (sort, key) => (sort === key ? `-${key}` : key);

// ---- Filters ----------------------------------------------------------------------------------------------------------------------------------
// Whether any filter is set (search of only spaces does not count), so a list can offer "Clear filters".
export const hasActiveFilters = (filters = {}) => Object.entries(filters).some(([k, v]) => (k === 'search' ? Boolean(searchQuery(v)) : Array.isArray(v) ? v.length > 0 : Boolean(v)));

// Title of the empty state of a filtered list: 'No results for “brand”', or a plain line when only other filters are set.
export const noResultsTitle = (search) => {
  const q = searchQuery(search);
  return q ? `No results for “${q}”` : 'No results for these filters';
};
