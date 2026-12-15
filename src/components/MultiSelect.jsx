import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { parseMulti, joinMulti, toggleValue, filterOptions, selectShown, clearShown, multiSummary } from '../lib/multiSelect';

const SEARCH_FROM = 8; // a search box is offered once the list is longer than this

// Checkbox multi-select dropdown for list / report FILTERS (never for form fields that hold one value). `value` and `onChange` use the
// comma-separated string of lib/multiSelect, so it drops into the existing draft-filter state; '' = nothing selected = `allLabel`.
// Ticking an option keeps the panel open. Keyboard: ↓ / Enter / Space open; ↑ ↓ Home End move; Enter or Space ticks; Esc or Tab closes.
// onEnter (optional): Enter on the closed control calls it instead of opening the panel (e.g. a report filter form applies its filters);
// ↓ and Space still open it. The panel is rendered in a portal (fixed position), so cards with overflow-hidden never clip it.
const MultiSelect = ({ id, label, allLabel, options = [], value, onChange, className = '', disabled = false, onEnter }) => {
  const uid = useId();
  const baseId = id || `ms-${uid.replace(/:/g, '')}`;
  const listId = `${baseId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);

  const selected = parseMulti(value);
  const shown = useMemo(() => filterOptions(options, query), [options, query]);
  const searchable = options.length > SEARCH_FROM;
  const summary = multiSummary(selected, options, { allLabel });
  // The latest value, including changes not yet rendered: two quick ticks in a row both count (each builds on the one before).
  const latest = useRef(value);
  latest.current = value;
  const current = () => parseMulti(latest.current);
  const commit = (values) => { latest.current = joinMulti(values); onChange(latest.current); };

  const place = () => {
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(Math.max(r.width, 256), window.innerWidth - 16);
    const below = window.innerHeight - r.bottom;
    const up = below < 260 && r.top > below;
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      width,
      top: up ? undefined : r.bottom + 4,
      bottom: up ? window.innerHeight - r.top + 4 : undefined,
      maxHeight: Math.max(160, Math.min(360, (up ? r.top : below) - 12)),
    });
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);

  // A press outside the control and its panel closes it (focus is left where the user put it).
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (buttonRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); };
  }, [open]);

  useEffect(() => {
    if (open && pos) (searchable ? searchRef.current : listRef.current)?.focus({ preventScroll: true });
  }, [open, Boolean(pos)]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const show = () => { if (disabled) return; setQuery(''); setActive(0); setPos(null); setOpen(true); };
  const close = (refocus) => { setOpen(false); if (refocus) buttonRef.current?.focus(); };
  const toggleAt = (i) => { const o = shown[i]; if (o) commit(toggleValue(current(), o.value)); };

  const onPanelKey = (e) => {
    const last = shown.length - 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(last, a + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); } else if (e.key === 'Home' && e.target !== searchRef.current) { e.preventDefault(); setActive(0); } else if (e.key === 'End' && e.target !== searchRef.current) { e.preventDefault(); setActive(Math.max(0, last)); } else if (e.key === 'Enter' || (e.key === ' ' && e.target !== searchRef.current)) {
      // Enter inside the panel ticks an option; it never submits the surrounding filter form.
      if (e.target.closest?.('button')) return;
      e.preventDefault();
      toggleAt(active);
    } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); } else if (e.key === 'Tab') { close(true); }
  };

  const onButtonKey = (e) => {
    if (e.key === 'ArrowDown' && !open) { e.preventDefault(); show(); } else if (e.key === 'Enter' && !open && onEnter) { e.preventDefault(); onEnter(); }
  };

  const activeId = shown.length ? `${listId}-${Math.min(active, shown.length - 1)}` : undefined;

  return (
    <div className={`min-w-0 ${className}`}>
      <label className="label" htmlFor={baseId}>{label}</label>
      <button
        ref={buttonRef}
        id={baseId}
        type="button"
        disabled={disabled}
        className={`select relative flex items-center py-2 text-left ${selected.length ? 'font-medium text-slate-900' : 'text-slate-700'}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={selected.length ? multiSummary(selected, options, { allLabel, maxLabels: Infinity }) : undefined}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={onButtonKey}
      >
        <span className="block min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && pos && createPortal(
        <div
          ref={panelRef}
          className="fixed z-50 flex flex-col overflow-hidden rounded-control border border-slate-200 bg-white shadow-lg"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
          onKeyDown={onPanelKey}
        >
          {searchable && (
            <div className="relative border-b border-slate-100 p-2">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                className="input py-1.5 pl-8 text-helper"
                placeholder={`Search ${label.toLowerCase()}`}
                aria-label={`Search ${label.toLowerCase()}`}
                aria-controls={listId}
                aria-activedescendant={activeId}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              />
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-helper">
            <span className="text-slate-500" aria-live="polite">{selected.length ? `${selected.length} selected` : allLabel}</span>
            <span className="flex gap-3">
              <button type="button" className="font-semibold text-primary-800 hover:underline disabled:text-slate-300 disabled:no-underline" disabled={shown.length === 0} onClick={() => commit(selectShown(current(), shown))}>Select all</button>
              <button type="button" className="font-semibold text-slate-600 hover:underline disabled:text-slate-300 disabled:no-underline" disabled={selected.length === 0} onClick={() => commit(clearShown(current(), shown, query))}>Clear</button>
            </span>
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            aria-label={label}
            aria-activedescendant={searchable ? undefined : activeId}
            tabIndex={searchable ? -1 : 0}
            className="min-h-0 flex-1 overflow-y-auto py-1 focus:outline-none"
          >
            {shown.length === 0 && <li className="px-3 py-2 text-helper text-slate-500">{options.length ? 'No matches' : 'No options'}</li>}
            {shown.map((o, i) => {
              const on = selected.includes(o.value);
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={on}
                  className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-table ${i === active ? 'bg-slate-100' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { setActive(i); commit(toggleValue(current(), o.value)); }}
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-primary-700 bg-primary-700 text-white' : 'border-slate-300 bg-white'}`} aria-hidden="true">
                    {on && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={o.label}>{o.label}</span>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end border-t border-slate-100 px-3 py-1.5">
            <button type="button" className="text-helper font-semibold text-primary-800 hover:underline" onClick={() => close(true)}>Done</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default MultiSelect;
