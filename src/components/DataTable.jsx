import React from 'react';
import { Search, Plus, ChevronLeft, ChevronRight, ArrowUp, ArrowDown, ChevronsUpDown } from 'lucide-react';
import { EmptyState, LoadingState, ErrorState } from './ui';
import { rangeText } from '../lib/dsrListView';

const DEFAULT_STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

// Enterprise data table: server-side search / filter / sort / pagination, sticky header, empty state.
// columns: [{ header, cell(row) | accessor, sortKey?, sortLabel?, align?: 'right', className? (th + td, e.g. 'hidden md:table-cell') }]
// sort: 'field' (ascending) or '-field' (descending); onSort receives the new value.
// Opt-in (DSR List): `empty` replaces the default empty state, `keepRowsWhileLoading` keeps the current rows (dimmed) during a reload
// and shows skeleton rows on the first load, `scrollClassName` replaces the scroll-area sizing, and `onPageSizeChange` +
// `pageSizeOptions` give the footer a result range and a rows-per-page selector.
const DataTable = ({
  title,
  subtitle,
  columns,
  data = [],
  loading = false,
  searchValue = '',
  onSearchChange,
  statusFilter = '',
  onStatusFilterChange,
  statusOptions = DEFAULT_STATUS_OPTIONS,
  toolbar,
  onCreate,
  createLabel = 'Create Record',
  pagination,
  onPageChange,
  sort,
  onSort,
  error = '',
  onRetry,
  emptyText = 'There are no matching entries.',
  empty,
  keepRowsWhileLoading = false,
  scrollClassName = 'max-h-[calc(100vh-20rem)] min-h-[260px]',
  pageSizeOptions,
  onPageSizeChange,
  className = 'card overflow-hidden',
}) => {
  const nextSort = (key) => (sort === key ? `-${key}` : key);
  const hasToolbar = Boolean(title || onSearchChange || onStatusFilterChange || toolbar || onCreate);
  const skeleton = keepRowsWhileLoading && loading && data.length === 0;
  const showRows = data.length > 0 && (!loading || keepRowsWhileLoading);

  return (
    <div className={className}>
      {hasToolbar && <div className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
        {title ? (
          <div>
            <h2 className="text-section font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-helper text-slate-500">{subtitle}</p>}
          </div>
        ) : <div />}

        <div className="flex flex-wrap items-center gap-2">
          {onSearchChange && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search this list"
                placeholder="Search…"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                className="w-48 rounded-full border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-helper text-slate-800 placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20 md:w-60"
              />
            </div>
          )}
          {onStatusFilterChange && (
            <select aria-label="Filter by status" title="Filter by status" value={statusFilter} onChange={(e) => onStatusFilterChange(e.target.value)} className="select w-auto min-w-40 rounded-full py-2.5 pl-4 text-helper">
              {statusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          )}
          {toolbar}
          {onCreate && (
            <button onClick={onCreate} className="btn-primary"><Plus className="h-4 w-4" /> {createLabel}</button>
          )}
        </div>
      </div>}

      <div className={`${scrollClassName} overflow-auto ${hasToolbar ? 'border-t border-slate-100' : ''}`} aria-busy={loading || undefined}>
        {error ? (
          <ErrorState className="h-60" message={error} onRetry={onRetry} />
        ) : loading && !skeleton && !showRows ? (
          <LoadingState className="h-60" />
        ) : !loading && data.length === 0 ? (
          empty || <EmptyState className="h-60" title="No records found" text={emptyText} />
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="sticky top-0 z-10 bg-slate-50">
                {columns.map((col, idx) => {
                  const sortable = col.sortKey && onSort;
                  const active = sortable && (sort === col.sortKey || sort === `-${col.sortKey}`);
                  const Icon = !active ? ChevronsUpDown : sort.startsWith('-') ? ArrowDown : ArrowUp;
                  return (
                    <th
                      key={idx}
                      scope="col"
                      className={`th ${col.align === 'right' ? 'text-right' : ''} ${col.className || ''}`}
                      aria-sort={active ? (sort.startsWith('-') ? 'descending' : 'ascending') : undefined}
                    >
                      {sortable ? (
                        <button className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-slate-900 ${col.align === 'right' ? 'flex-row-reverse text-right' : 'text-left'}`} onClick={() => onSort(nextSort(col.sortKey))} title={col.sortLabel ? `Sort by ${col.sortLabel}` : undefined}>
                          {col.header}
                          <Icon aria-hidden="true" className={`h-3 w-3 shrink-0 ${active ? 'text-primary-700' : 'text-slate-400'}`} />
                        </button>
                      ) : col.header}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100/80 transition-opacity ${loading && showRows ? 'opacity-50' : ''}`}>
              {skeleton && Array.from({ length: 6 }, (_, i) => (
                <tr key={`sk${i}`} aria-hidden="true">
                  {columns.map((col, colIdx) => (
                    <td key={colIdx} className={`td ${col.className || ''}`}><span className={`block h-3.5 animate-pulse rounded bg-slate-100 ${col.align === 'right' ? 'ml-auto w-16' : 'w-24'}`} /></td>
                  ))}
                </tr>
              ))}
              {showRows && data.map((row, rowIdx) => (
                <tr key={row._id || rowIdx} className="transition-colors hover:bg-primary-50/50">
                  {columns.map((col, colIdx) => (
                    <td key={colIdx} className={`td ${col.align === 'right' ? 'text-right' : ''} ${col.wrap ? '' : 'whitespace-nowrap'} ${col.className || ''}`}>
                      {col.cell ? col.cell(row) : row[col.accessor]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pagination && (
        <div className={`flex items-center justify-between border-t border-slate-100 text-helper text-slate-500 ${onPageSizeChange ? 'flex-wrap gap-x-4 gap-y-2 px-4 py-3 sm:px-5' : 'px-5 py-3.5'}`}>
          {onPageSizeChange ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span aria-live="polite"><span className="font-semibold text-slate-800">{rangeText(pagination)}</span> records</span>
              <label className="inline-flex items-center gap-1.5">
                Rows per page
                <select className="select w-auto py-1 pl-2.5 pr-8 text-helper" value={pagination.limit} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
                  {(pageSizeOptions || [pagination.limit]).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          ) : (
            <div>
              Page <span className="font-semibold text-slate-800">{pagination.page}</span> of{' '}
              <span className="font-semibold text-slate-800">{pagination.totalPages || 1}</span> ({pagination.total} records)
            </div>
          )}
          <div className="flex items-center gap-2">
            {onPageSizeChange && <span className="mr-1">Page {pagination.page} of {pagination.totalPages || 1}</span>}
            <button
              aria-label="Previous page"
              title="Previous page"
              disabled={pagination.page <= 1}
              onClick={() => onPageChange && onPageChange(pagination.page - 1)}
              className="btn-icon h-8 w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              aria-label="Next page"
              title="Next page"
              disabled={pagination.page >= (pagination.totalPages || 1)}
              onClick={() => onPageChange && onPageChange(pagination.page + 1)}
              className="btn-icon h-8 w-8"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataTable;
