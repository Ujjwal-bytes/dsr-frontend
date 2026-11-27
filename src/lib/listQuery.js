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
