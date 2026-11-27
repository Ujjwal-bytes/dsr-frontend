import { useCallback, useEffect, useRef, useState } from 'react';
import API from './api';
import { errMsg } from './format';
import { searchQuery, listRequestParams, rowsFor } from './listQuery';

// Server-side paginated list: page, search (debounced), status, sort and extra filters are all sent to the API.
// The server answers { records, pagination }. `enabled: false` (a required filter such as the date is missing) sends no request and shows no rows.
export const usePagedList = (path, { baseParams = {}, limit = 20, initialSort = '', initialStatus = '', initialSearch = '', onError, enabled = true } = {}) => {
  // Rows remember the filter combination they were loaded for, so rows of a previous filter (e.g. another date) are never shown for the new one.
  const [loaded, setLoaded] = useState({ key: null, records: [], pagination: null });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [pageSize, setPageSize] = useState(limit);
  const baseKey = JSON.stringify(baseParams);
  // The page belongs to one filter combination: when baseParams change the list starts again at page 1 in the same render,
  // so a filter change never requests an out-of-range page first.
  const [pageState, setPageState] = useState({ key: baseKey, page: 1 });
  const page = pageState.key === baseKey ? pageState.page : 1;
  const setPage = useCallback((p) => setPageState({ key: baseKey, page: p }), [baseKey]);
  const [search, setSearch] = useState(initialSearch);
  // The query sent to the server: debounced and trimmed. Typing or removing surrounding spaces does not refetch or reset the page.
  const [debounced, setDebounced] = useState(searchQuery(initialSearch));
  const [status, setStatus] = useState(initialStatus);
  const [sort, setSort] = useState(initialSort);
  const [tick, setTick] = useState(0);
  const [extra, setExtra] = useState({});
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    const t = setTimeout(() => {
      const q = searchQuery(search);
      if (q !== debounced) { setDebounced(q); setPage(1); }
    }, 300);
    return () => clearTimeout(t);
  }, [search, debounced]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setError('');
      return undefined;
    }
    let cancelled = false;
    const run = async () => {
      try {
        setLoading(true);
        setError('');
        const params = listRequestParams({ baseParams: JSON.parse(baseKey), page, limit: pageSize, search: debounced, status, sort });
        const res = await API.get(path, { params });
        if (cancelled) return;
        setLoaded({ key: baseKey, records: res.data.data.records, pagination: res.data.data.pagination });
        const { records: _r, pagination: _p, ...rest } = res.data.data;
        setExtra((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) }));
      } catch (err) {
        if (!cancelled) {
          setLoaded({ key: baseKey, records: [], pagination: null });
          setError(errMsg(err, 'Failed to load data'));
          if (errorRef.current) errorRef.current(errMsg(err, 'Failed to load data'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [path, baseKey, page, pageSize, debounced, status, sort, tick, enabled]);

  const records = rowsFor(loaded, baseKey, enabled);
  const pagination = (enabled && loaded.key === baseKey && loaded.pagination) || { page: 1, limit: pageSize, total: 0, totalPages: 1 };

  const reload = useCallback(() => setTick((n) => n + 1), []);
  const changeStatus = (v) => { setStatus(v); setPage(1); };
  const changeSort = (v) => { setSort(v); setPage(1); };
  const changePageSize = (n) => { setPageSize(n); setPage(1); };

  return { extra, records, pagination, loading, error, search, setSearch, status, setStatus: changeStatus, sort, setSort: changeSort, setPage, pageSize, setPageSize: changePageSize, reload };
};
