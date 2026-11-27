import React, { useMemo, useState } from 'react';
import { Search, X, RotateCcw } from 'lucide-react';
import { Notice } from './MasterUI';
import CodePicker from './CodePicker';
import { customerMappingRows, filterCustomerRows, withCustomerMapping, customerRowEditMode, describeValue } from '../lib/customerMaster';

const ROW_GRID = 'grid grid-cols-1 gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-start';

// Collection customers tab of the Revenue Head form: this head's Customer Master customer for each collection mode. Saved with the head, independently of its Collection
// GL mappings (a mode may have a GL, a customer, both or neither). Master data only: nothing in DSR entry, totals or reports reads it.
const CollectionCustomerMapping = ({ modes, customers, loading, error, onRetry, mappings, savedMappings, editing = false, errors = {}, onChange }) => {
  const [query, setQuery] = useState('');
  const rows = useMemo(() => customerMappingRows(modes, customers, mappings, editing ? savedMappings : []), [modes, customers, mappings, savedMappings, editing]);
  const shown = filterCustomerRows(rows, query);
  const active = rows.filter((r) => r.status === 'ACTIVE');
  const mapped = active.filter((r) => r.mapped).length;
  const saved = new Map((savedMappings || []).map((m) => [m.collectionCode, m.customerCode]));
  const setRow = (row, code) => onChange(withCustomerMapping(mappings, row.collectionCode, code), row.collectionCode);

  if (error) return <Notice tone="error">{error} <button type="button" className="font-semibold underline" onClick={onRetry}>Retry</button></Notice>;
  if (loading) return <p className="text-helper text-slate-500">Loading collection modes…</p>;
  if (!rows.length) return <p className="text-helper text-slate-500">No active collection modes yet. Add them in the Collection Master.</p>;

  return (
    <div className="space-y-3">
      <p className="text-helper text-slate-500">
        This head's customer for each collection mode, from the Customer Master. Kept separately from the Collection GLs tab and from the Collection Master's own mappings.
        Master data only: it does not change DSR entry, totals or reports.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            className="input py-2 pl-9"
            placeholder="Search mode or customer"
            aria-label="Search collection modes and customers"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
          />
        </div>
        <span className="text-helper text-slate-600"><span className="font-semibold text-slate-900">{mapped} of {active.length}</span> active modes have a customer</span>
      </div>

      {shown.length === 0 && <p className="py-3 text-helper text-slate-500">No collection mode matches the search.</p>}
      <ul className="divide-y divide-slate-100">
        {shown.map((row) => {
          const rowError = errors[row.collectionCode];
          const inputId = `ccm-${row.collectionCode}`;
          const changed = editing && (saved.get(row.collectionCode) || '') !== (row.customerCode || '');
          const mode = customerRowEditMode(row);
          return (
            <li key={row.collectionCode} className={`${ROW_GRID} ${changed ? 'bg-amber-50/60' : ''}`}>
              <div className="min-w-0 sm:pt-2">
                <div className="break-words text-table font-medium text-slate-900">{row.collectionName}</div>
                <div className="font-mono text-caption text-slate-500">{row.collectionCode}</div>
              </div>
              <div className="min-w-0">
                {mode === 'PICK' && (
                  <CodePicker
                    id={inputId}
                    options={customers}
                    value={row.customerCode}
                    noun="customer"
                    invalid={Boolean(rowError)}
                    describedBy={rowError ? `${inputId}-err` : undefined}
                    onChange={(code) => setRow(row, code)}
                  />
                )}
                {mode === 'CLEAR_ONLY' && (
                  // An inactive mode cannot be newly mapped (server rule): its customer is read-only and can only be cleared, never changed to another one.
                  <div className="flex min-w-0 items-center gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2" data-edit-mode="CLEAR_ONLY">
                    <span id={inputId} className="shrink-0 font-mono text-table font-semibold text-slate-900">{row.customerCode}</span>
                    <span className="min-w-0 flex-1 truncate text-table text-slate-600">{describeValue(customers, row.customerCode).option?.name || 'Not found in the master'}</span>
                    <button type="button" className="btn-ghost btn-touch shrink-0 px-2 py-1 text-helper" aria-label={`Clear the customer of ${row.collectionName}`} onClick={() => setRow(row, '')}>
                      <X className="h-4 w-4" aria-hidden="true" /> Clear
                    </button>
                  </div>
                )}
                {mode === 'CLEARED' && (
                  <div className="flex min-w-0 items-center gap-2 rounded-control border border-dashed border-slate-300 px-3 py-2" data-edit-mode="CLEARED">
                    <span id={inputId} className="min-w-0 flex-1 text-table text-slate-500">Cleared (was {row.savedCustomerCode})</span>
                    <button type="button" className="btn-ghost btn-touch shrink-0 px-2 py-1 text-helper" aria-label={`Undo clearing the customer of ${row.collectionName}`} onClick={() => setRow(row, row.savedCustomerCode)}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" /> Undo
                    </button>
                  </div>
                )}
                {row.status !== 'ACTIVE' && <p className="mt-0.5 text-caption text-amber-700">This mode is inactive. Its customer cannot be changed; it can only be cleared.</p>}
                {row.customerInactive && !rowError && <p className="mt-0.5 text-caption text-amber-700">This customer is inactive or missing. It stays until changed.</p>}
                {changed && <p className="mt-0.5 text-caption font-medium text-amber-800">Unsaved · was {saved.get(row.collectionCode) || 'not mapped'}</p>}
                {rowError && <p id={`${inputId}-err`} className="mt-0.5 text-caption font-medium text-rose-700">{rowError}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default CollectionCustomerMapping;
