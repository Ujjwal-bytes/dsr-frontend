import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Search, X, MoreHorizontal, Plus, AlertCircle, Info, AlertTriangle, SearchX, Database } from 'lucide-react';
import { STATUS_SEGMENTS } from '../lib/masterView';
import { hasActiveFilters, noResultsTitle } from '../lib/listQuery';
import { EmptyState } from './ui';

// Building blocks shared by every Master Data screen (Location … Outlet, Templates, Users), so they read as one application:
// one toolbar, one status filter, one row-action pattern, one form layout and one set of notices.

// All / Active / Inactive as a compact segmented control; applied immediately (one request per click).
export const StatusSegment = ({ value, onChange, options = STATUS_SEGMENTS, label = 'Filter by status' }) => (
  <div className="inline-flex shrink-0 self-start rounded-full border border-slate-200 bg-slate-50 p-0.5 sm:self-auto" role="group" aria-label={label}>
    {options.map((o) => {
      const active = value === o.value;
      return (
        <button
          key={o.value || 'all'}
          type="button"
          aria-pressed={active}
          onClick={() => !active && onChange(o.value)}
          className={`rounded-full px-3 py-1.5 text-helper font-semibold transition-colors ${
            active ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {o.label}
        </button>
      );
    })}
  </div>
);

// Search (applied as you type, debounced by the list hook so typing never fires one request per key) + status + the record count.
// `onClear` adds a "Clear filters" action, shown only while a search or status is set (`filtered` overrides that check for lists with more filters).
export const ListToolbar = ({ search, onSearch, placeholder = 'Search', searchHint, status, onStatus, total, loading, onClear, filtered, children }) => {
  const anyFilter = filtered !== undefined ? filtered : hasActiveFilters({ search, status });
  const id = useId();
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:px-5" role="search">
      {onSearch && (
        <div className="relative min-w-0 sm:w-72">
          <label htmlFor={id} className="sr-only">Search</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id={id}
            type="search"
            className="input rounded-full py-2 pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
            placeholder={placeholder}
            title={searchHint}
            value={search}
            maxLength={50}
            onChange={(e) => onSearch(e.target.value)}
          />
          {search && (
            <button type="button" onClick={() => onSearch('')} aria-label="Clear search" title="Clear search" className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {onStatus && <StatusSegment value={status} onChange={onStatus} />}
      {children}
      {onClear && anyFilter && (
        <button type="button" className="btn-ghost text-helper" onClick={onClear}><X className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters</button>
      )}
      {total !== undefined && (
        <span className="text-helper text-slate-500 sm:ml-auto" aria-live="polite">
          {loading ? 'Loading…' : `${Number(total).toLocaleString('en-IN')} ${total === 1 ? 'record' : 'records'}`}
        </span>
      )}
    </div>
  );
};

// Row actions: the primary action as a visible button, everything else in a compact "More actions" menu.
// The menu is positioned against the viewport, so a table's scroll container never clips it.
// primary: { label, icon?, onClick, ariaLabel? } | null; items: [{ label, onClick, danger?, disabled?, title? }]
export const RowActions = ({ primary, items = [], label }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();
  const visible = items.filter(Boolean);

  const close = (focusTrigger) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const r = triggerRef.current.getBoundingClientRect();
    const width = 200;
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom > 48 * visible.length + 16;
    setPos(below ? { left, top: r.bottom + 4, width } : { left, bottom: window.innerHeight - r.top + 4, width });
  }, [open]);

  // Focus the first item once the menu is positioned and rendered.
  useEffect(() => {
    if (open && pos) menuRef.current?.querySelector('button:not(:disabled)')?.focus();
  }, [open, pos]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!menuRef.current?.contains(e.target) && !triggerRef.current?.contains(e.target)) close(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(true); } };
    const onMove = () => close(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const onMenuKey = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const buttons = [...menuRef.current.querySelectorAll('button:not(:disabled)')];
    const i = buttons.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const Icon = primary?.icon;
  return (
    <div className="flex items-center justify-end gap-1">
      {primary && (
        <button type="button" onClick={primary.onClick} className="btn-ghost btn-touch px-2.5 py-1.5 text-slate-700" aria-label={primary.ariaLabel}>
          {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />} <span className={Icon ? 'max-sm:sr-only' : ''}>{primary.label}</span>
        </button>
      )}
      {visible.length > 0 && (
        <button
          ref={triggerRef}
          type="button"
          className="btn-touch inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 aria-expanded:bg-slate-100"
          aria-label={label ? `More actions for ${label}` : 'More actions'}
          title="More actions"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {open && pos && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label ? `Actions for ${label}` : 'Actions'}
          onKeyDown={onMenuKey}
          className="fixed z-50 overflow-hidden rounded-control border border-slate-200 bg-white py-1 shadow-overlay"
          style={pos}
        >
          {visible.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              title={it.title}
              onClick={() => { close(true); it.onClick(); }}
              className={`block w-full px-3.5 py-2 text-left text-body transition-colors focus:outline-none disabled:cursor-not-allowed disabled:text-slate-300 ${
                it.danger ? 'text-rose-700 hover:bg-rose-50 focus:bg-rose-50' : 'text-slate-700 hover:bg-slate-50 focus:bg-slate-50'
              }`}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// Actions column: pinned to the right edge on narrow screens, so Edit / More stay reachable while a wide table scrolls.
export const ACTIONS_COL = 'pr-3 sm:pr-4 max-md:sticky max-md:right-0 max-md:bg-white max-md:shadow-[-10px_0_10px_-10px_rgba(18,32,26,0.25)] max-md:[th&]:bg-slate-50';

// A titled group of fields inside a form. Small forms simply skip the title.
export const FormSection = ({ title, description, children, columns = 2 }) => (
  <fieldset className="min-w-0 space-y-3">
    {title && (
      <legend className="mb-1 w-full">
        <span className="block text-helper font-semibold uppercase tracking-wider text-slate-500">{title}</span>
        {description && <span className="mt-0.5 block text-helper text-slate-500">{description}</span>}
      </legend>
    )}
    <div className={`grid gap-x-4 gap-y-4 ${columns === 2 ? 'sm:grid-cols-2' : columns === 3 ? 'sm:grid-cols-3' : ''}`}>{children}</div>
  </fieldset>
);

// Label + control + helper text + the field's own validation message. `children` receives the props that link them.
export const Field = ({ id, label, required, hint, error, wide, children }) => {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`min-w-0 ${wide ? 'sm:col-span-full' : ''}`}>
      <label className="label" htmlFor={id}>
        {label}{required && <span className="ml-0.5 text-rose-600" aria-hidden="true">*</span>}
        {required && <span className="sr-only"> (required)</span>}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error && <p id={errorId} className="mt-1 flex items-center gap-1 text-helper font-medium text-rose-700"><AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{error}</p>}
      {hint && !error && <p id={hintId} className="mt-1 text-caption text-slate-500">{hint}</p>}
    </div>
  );
};

const NOTICE = {
  error: { icon: AlertCircle, cls: 'border-rose-200 bg-rose-50 text-rose-800', ic: 'text-rose-600' },
  warning: { icon: AlertTriangle, cls: 'border-amber-200 bg-amber-50 text-amber-900', ic: 'text-amber-600' },
  info: { icon: Info, cls: 'border-slate-200 bg-slate-50 text-slate-700', ic: 'text-slate-500' },
};
// Inline message inside a page or form (errors keep role="alert" so they are announced).
export const Notice = ({ tone = 'info', title, children, className = '' }) => {
  const { icon: Icon, cls, ic } = NOTICE[tone];
  return (
    <div role={tone === 'error' ? 'alert' : undefined} className={`flex items-start gap-2.5 rounded-control border px-3.5 py-3 text-helper ${cls} ${className}`}>
      <Icon className={`mt-px h-4 w-4 shrink-0 ${ic}`} aria-hidden="true" />
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        <div className={title ? 'mt-0.5' : ''}>{children}</div>
      </div>
    </div>
  );
};

// Empty list: "nothing matches" ('No results for “term”') offers to clear the search / status; "nothing yet" offers the create action when allowed.
export const ListEmpty = ({ filtered, search, noun = 'records', onClear, onCreate, createLabel }) => (
  <div className="flex flex-col items-center pb-10">
    <EmptyState
      className="pb-4"
      icon={filtered ? SearchX : Database}
      title={filtered ? noResultsTitle(search) : `No ${noun} yet`}
      text={filtered ? `No ${noun} match the current search or filters. Try a different term or clear the filters.` : `No ${noun} have been added.`}
    />
    {filtered && onClear && <button type="button" className="btn-secondary" onClick={onClear}>Clear filters</button>}
    {!filtered && onCreate && <button type="button" className="btn-primary" onClick={onCreate}><Plus className="h-4 w-4" aria-hidden="true" /> {createLabel}</button>}
  </div>
);

// Secondary line under a primary value in a table cell (code under a name, e-mail under a user name …).
export const CellStack = ({ primary, secondary, mono = false, title }) => (
  <div className="min-w-0" title={title}>
    <div className="break-words font-medium text-slate-900">{primary}</div>
    {secondary && <div className={`mt-0.5 break-words text-caption text-slate-500 ${mono ? 'font-mono' : ''}`}>{secondary}</div>}
  </div>
);

export const Code = ({ children, strong = false }) => (
  <span className={`whitespace-nowrap font-mono text-helper ${strong ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>{children}</span>
);
