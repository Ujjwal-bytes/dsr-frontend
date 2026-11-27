import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, CircleDot, Search } from 'lucide-react';
import { Notice, StatusSegment } from './MasterUI';
import GlPicker from './GlPicker';
import {
  mappingRows, mappingSummary, filterRows, withMapping, viewOptions, nextRowAfter, savedGlOf, glLabel, searchEnterTarget, focusAfterClear, rowSaveState,
} from '../lib/collectionGl';

const ROW_GRID = 'grid grid-cols-1 gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-start';
const STATE_ICON = {
  ERROR: <AlertCircle className="h-4 w-4 text-rose-600" aria-hidden="true" />,
  UNSAVED: <CircleDot className="h-4 w-4 text-amber-600" aria-hidden="true" />,
  SAVED: <CheckCircle2 className="h-4 w-4 text-primary-600" aria-hidden="true" />,
};
const STATE_TEXT = { ERROR: 'Has a problem', UNSAVED: 'Not saved yet', SAVED: 'Saved' };

// Collection GLs tab of the Revenue Head form: this head's GL account for each collection mode, part of the form and saved with the head. Modes and accounts come from their
// masters. Only what needs attention stands out: an unmapped row is a quiet prompt, a problem is coloured, a tick means saved, and a changed row says what it was.
const CollectionGlMapping = ({ modes, gls, loading, error, onRetry, mappings, savedMappings, editing = false, itemGlCode, errors = {}, onChange }) => {
  const [query, setQuery] = useState('');
  const [view, setView] = useState('');
  const [openCode, setOpenCode] = useState('');
  const rows = useMemo(() => mappingRows(modes, gls, mappings), [modes, gls, mappings]);
  const shown = useMemo(() => filterRows(rows, { query, view }), [rows, query, view]);
  const summary = mappingSummary(rows);
  const errorCount = Object.keys(errors).length;
  const itemGl = gls.find((g) => g.glCode === itemGlCode);

  // A problem on a row the current search or view hides must not stay hidden.
  useEffect(() => {
    if (!errorCount) return;
    setQuery('');
    setView('');
    const first = rows.find((r) => errors[r.collectionCode]);
    if (first) requestAnimationFrame(() => document.getElementById(`cgl-${first.collectionCode}`)?.scrollIntoView({ block: 'center' }));
  }, [errorCount]);

  // The Inactive view goes away with its last row: return to a view that lists something.
  useEffect(() => {
    if (view === 'INACTIVE' && !rows.some((r) => r.status !== 'ACTIVE')) setView('');
  }, [view, rows]);

  if (error) return <Notice tone="error">{error} <button type="button" className="font-semibold underline" onClick={onRetry}>Retry</button></Notice>;
  if (loading) return <p className="text-helper text-slate-500">Loading collection modes…</p>;
  if (!rows.length) return <p className="text-helper text-slate-500">No active collection modes yet. Add them in the Collection Master.</p>;

  const setRowGl = (row, glCode) => {
    const nextMappings = withMapping(mappings, row.collectionCode, glCode);
    onChange(nextMappings, row.collectionCode);
    // Ready for the next account: focus moves to the next row that still needs one, without opening it. A cleared row has just lost the button that was focused.
    const target = glCode
      ? nextRowAfter(shown, row.collectionCode)?.collectionCode
      : focusAfterClear(shown, filterRows(mappingRows(modes, gls, nextMappings), { query, view }), row.collectionCode) || 'search';
    if (target) requestAnimationFrame(() => document.getElementById(`cgl-${target}`)?.focus());
  };

  // This box is inside the form, so without this Enter would save the whole head. It works with what was found instead: the first row that can be changed opens.
  const onSearchKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const target = searchEnterTarget(shown);
    if (target) setOpenCode(target.collectionCode);
  };

  const states = shown.map((row) => rowSaveState(row, savedMappings, { editing, hasError: Boolean(errors[row.collectionCode]) }));

  return (
    <div className="space-y-3">
      <p className="text-helper text-slate-500">
        This head's GL account for each collection mode. Master data only: it does not change DSR entry, totals or reports.
        {' '}Each mode needs its own account, separate from the Item revenue GL{itemGlCode ? <> (<span className="font-medium text-slate-700">{itemGl ? glLabel(itemGl) : itemGlCode}</span>)</> : ''}.
      </p>

      <div className="sticky -top-5 z-10 -mx-1 space-y-2 border-b border-slate-100 bg-white px-1 pb-3 pt-1">
        <div className="flex items-center gap-3">
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={summary.total} aria-valuenow={summary.mapped} aria-label="Collection modes mapped">
            <div className="h-full rounded-full bg-primary-600 transition-all" style={{ width: `${summary.total ? (summary.mapped / summary.total) * 100 : 0}%` }} />
          </div>
          <span className="shrink-0 text-helper text-slate-600"><span className="font-semibold text-slate-900">{summary.mapped} of {summary.total}</span> active modes mapped</span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative min-w-0 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="cgl-search"
              type="search"
              className="input py-2 pl-9"
              placeholder="Search mode or GL"
              aria-label="Search collection modes and GL accounts. Enter opens the first result."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKeyDown}
            />
          </div>
          <div className="max-w-full overflow-x-auto">
            <StatusSegment value={view} onChange={setView} options={viewOptions(rows)} label="Filter by mapping" />
          </div>
        </div>
        {states.includes('UNSAVED') && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-slate-500" data-testid="gl-legend">
            <span className="inline-flex items-center gap-1">{STATE_ICON.UNSAVED} Not saved yet</span>
            {editing && <span className="inline-flex items-center gap-1">{STATE_ICON.SAVED} Saved</span>}
          </p>
        )}
      </div>

      {shown.length === 0 && <p className="py-3 text-helper text-slate-500">No collection mode matches this view.</p>}
      <ul className="divide-y divide-slate-100">
        {shown.map((row, i) => {
          const rowError = errors[row.collectionCode];
          const inputId = `cgl-${row.collectionCode}`;
          const saved = savedGlOf(savedMappings, row.collectionCode);
          const state = states[i];
          const changed = editing && state === 'UNSAVED'; // on a new head everything is unsaved, so it needs no caption or tint
          return (
            <li key={row.collectionCode} className={`${ROW_GRID} ${changed ? 'bg-amber-50/60' : ''}`} data-save-state={state}>
              <div className="flex min-w-0 items-start gap-2 sm:pt-2">
                <span className="mt-0.5 w-4 shrink-0" title={STATE_TEXT[state]}>
                  {STATE_ICON[state]}
                  {STATE_TEXT[state] && <span className="sr-only">{STATE_TEXT[state]}</span>}
                </span>
                <div className="min-w-0">
                  <div className="break-words text-table font-medium text-slate-900">{row.collectionName}</div>
                  <div className="font-mono text-caption text-slate-500">{row.collectionCode}</div>
                </div>
              </div>
              <div className="min-w-0 pl-6 sm:pl-0">
                <GlPicker
                  id={inputId}
                  gls={gls}
                  rows={rows}
                  row={row}
                  itemGlCode={itemGlCode}
                  label={`GL account of ${row.collectionName}`}
                  invalid={Boolean(rowError)}
                  describedBy={rowError ? `${inputId}-err` : undefined}
                  locked={row.status !== 'ACTIVE'}
                  open={openCode === row.collectionCode}
                  onOpen={() => setOpenCode(row.collectionCode)}
                  onClose={() => setOpenCode((c) => (c === row.collectionCode ? '' : c))}
                  onChange={(glCode) => setRowGl(row, glCode)}
                />
                {row.status !== 'ACTIVE' && <p className="mt-0.5 px-2.5 text-caption text-amber-700">This mode is inactive. Its mapping is kept and can only be cleared.</p>}
                {row.glInactive && !rowError && <p className="mt-0.5 px-2.5 text-caption text-amber-700">This GL account is inactive or missing. It stays until changed.</p>}
                {changed && <p className="mt-0.5 px-2.5 text-caption font-medium text-amber-800">Unsaved · was {saved || 'not mapped'}</p>}
                {rowError && <p id={`${inputId}-err`} className="mt-0.5 px-2.5 text-caption font-medium text-rose-700">{rowError}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default CollectionGlMapping;
