import React from 'react';
import AmountInput from './AmountInput';
import { num } from '../lib/format';
import { ExcessShortValue } from './DsrView';
import { isEntered, SHORT_LIST_MAX } from '../lib/dsrEntry';

const ROW_ONE_COLUMN = 'grid-cols-[minmax(0,1fr)_9.5rem] gap-x-3';
// Sized from measurement: the longest mode name needs up to 134px and an amount like 1234567.89 needs 91px. From 1280px the summary panel takes its place beside the form, so the
// columns are at their narrowest until 1360px: the amount gives up some width and padding there, which keeps both on one line and the inputs aligned.
const ROW_TWO_COLUMNS = 'grid-cols-[minmax(0,1fr)_9.5rem] gap-x-2 xl:grid-cols-[minmax(0,1fr)_7.25rem] min-[1360px]:grid-cols-[minmax(0,1fr)_9.5rem]';
const INPUT_TWO_COLUMNS = 'xl:px-2.5 min-[1360px]:px-3.5';
// The spinner arrows take room from the figure while it is being edited, and nobody steps a day's takings up by 0.01.
const NO_SPINNER = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

// Collection section of the DSR entry form: every mode the template offers, ready to type into, always in the template's order. A blank amount is simply not sent, so there
// is nothing to add or remove. Enter moves to the next amount, like Tab, for working down a settlement report.
const CollectionEntry = ({ rows, visibleRows, onlyEntered, enteredCount, collections, onAmount, onShowAll, onShowEntered, totalCollection, excessShort, noneAvailable }) => {
  const focusNextAfter = (key) => {
    const at = visibleRows.findIndex((r) => r.key === key);
    const next = visibleRows[at + 1];
    const input = next && document.getElementById(`col-${next.key}`);
    if (input) { input.focus(); input.select(); }
  };

  if (noneAvailable) return <p className="text-helper text-slate-500">No collection modes are available for this outlet. Ask an administrator to check its template and the Collection Master.</p>;

  const twoColumns = visibleRows.length > SHORT_LIST_MAX;
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="text-helper text-slate-600"><span className="font-semibold text-slate-900">{enteredCount}</span> of {rows.length} modes entered</span>
        {rows.length > SHORT_LIST_MAX && (onlyEntered
          ? <button type="button" className="text-helper font-semibold text-primary-800 hover:underline" onClick={onShowAll}>Show all {rows.length} modes</button>
          : <button type="button" className="text-helper font-semibold text-primary-800 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline" disabled={enteredCount === 0} onClick={onShowEntered}>Show entered only</button>)}
      </div>
      <ul className={`grid grid-cols-1 ${twoColumns ? 'gap-x-4 md:grid-cols-2 xl:gap-x-3 min-[1360px]:gap-x-4' : ''}`}>
        {visibleRows.map((m) => {
          const entered = isEntered(collections[m.key]);
          return (
            <li key={m.key} className={`grid items-center border-b border-slate-100 py-2 ${twoColumns ? ROW_TWO_COLUMNS : ROW_ONE_COLUMN}`}>
              <div className="min-w-0">
                <label htmlFor={`col-${m.key}`} className={`block break-words text-table ${entered ? 'font-semibold text-slate-900' : 'font-medium text-slate-600'}`}>{m.label}</label>
                {!m.selectable && <span id={`col-${m.key}-note`} className="block text-caption text-amber-700">No longer offered. Clear it to remove it from this DSR.</span>}
              </div>
              <AmountInput
                id={`col-${m.key}`}
                value={collections[m.key] ?? ''}
                onChange={(v) => onAmount(m.key, v)}
                describedBy={!m.selectable ? `col-${m.key}-note` : undefined}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); focusNextAfter(m.key); } }}
                className={`${NO_SPINNER} ${twoColumns ? INPUT_TWO_COLUMNS : ''} ${entered ? 'bg-white' : ''}`}
              />
            </li>
          );
        })}
      </ul>
      <dl className="mt-4 flex flex-wrap justify-between gap-x-6 gap-y-1 rounded-2xl bg-slate-50 px-4 py-3 text-table">
        <div className="flex gap-2"><dt className="text-slate-600">Total collection</dt><dd className="font-semibold tabular-nums text-slate-900">{num(totalCollection)}</dd></div>
        <div className="flex gap-2"><dt className="text-slate-600">Against gross revenue</dt><dd className="font-semibold"><ExcessShortValue value={excessShort} /></dd></div>
      </dl>
    </>
  );
};

export default CollectionEntry;
