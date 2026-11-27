import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { glChoices } from '../lib/collectionGl';

// One row's GL account in a Revenue Head's Collection GL mapping. It reads as plain text until it is opened, so a long list of modes stays quiet and only one searchable
// list (ARIA combobox + listbox, like ItemPicker) exists at a time. Typing filters by GL code or name; accounts another row of this head or its Item revenue GL use are
// listed but cannot be chosen. The list opens in the page flow, so the dialog never clips it.
// Keyboard: Enter or Space opens; ↓ / ↑ move (skipping unavailable accounts), Enter chooses, Esc closes, Tab leaves.
const GlPicker = ({ id, gls, rows, row, itemGlCode = '', label, invalid, describedBy, locked = false, open, onOpen, onClose, onChange }) => {
  const uid = useId().replace(/:/g, '');
  const listId = `${id || uid}-gls`;
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const choices = open ? glChoices(gls, rows, { rowCode: row.collectionCode, query, itemGlCode }) : [];
  const enabled = choices.map((c, i) => (c.disabled ? -1 : i)).filter((i) => i >= 0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(-1);
    inputRef.current?.focus();
    listRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const choose = (c) => {
    if (!c || c.disabled) return;
    onChange(c.glCode);
    onClose();
  };
  const move = (dir) => {
    if (!enabled.length) return;
    const at = enabled.indexOf(active);
    setActive(enabled[(at + dir + enabled.length) % enabled.length] ?? enabled[0]);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(choices[active >= 0 ? active : enabled[0]]); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      requestAnimationFrame(() => document.getElementById(id)?.focus());
    } else if (e.key === 'Tab') onClose();
  };

  if (!open) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <button
          id={id}
          type="button"
          disabled={locked}
          onClick={onOpen}
          aria-label={`${label}: ${row.gl ? `${row.gl.glCode} ${row.gl.glName}` : row.glCode || 'not mapped'}. ${locked ? 'It cannot be changed.' : 'Change.'}`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`group flex min-h-[36px] min-w-0 flex-1 items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-table transition-colors ${locked ? 'cursor-default' : 'hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500'} ${invalid ? 'ring-1 ring-rose-400' : ''}`}
        >
          {row.mapped ? (
            <>
              <span className="shrink-0 font-mono font-semibold text-slate-900">{row.glCode}</span>
              <span className="min-w-0 flex-1 truncate text-slate-600" title={row.gl?.glName}>{row.gl?.glName || 'Account not found'}</span>
            </>
          ) : <span className="min-w-0 flex-1 text-slate-400">Select GL account</span>}
          {!locked && <ChevronDown className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500" aria-hidden="true" />}
        </button>
        {row.mapped && (
          <button
            type="button"
            className="btn-touch flex shrink-0 items-center justify-center rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            aria-label={`Clear the GL account of ${row.collectionName}`}
            title="Clear this mapping"
            onClick={() => onChange('')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0" ref={listRef}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          id={id}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          className="input py-2 pl-9"
          placeholder="Search GL code or name"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(-1); }}
          onBlur={() => setTimeout(onClose, 120)}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul id={listId} role="listbox" aria-label={label} className="mt-1 max-h-60 overflow-auto rounded-control border border-slate-200 bg-white py-1 shadow-sm">
        {choices.length === 0 && <li className="px-3 py-2 text-helper text-slate-500" role="presentation">{gls.length ? 'No GL account matches the search.' : 'No GL accounts exist yet. Add them in GL Master first.'}</li>}
        {choices.map((c, i) => (
          <li
            key={c.glCode}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={c.current}
            aria-disabled={c.disabled || undefined}
            onMouseDown={(e) => { e.preventDefault(); choose(c); }}
            onMouseEnter={() => !c.disabled && setActive(i)}
            className={`flex items-center gap-2 px-3 py-2 text-table ${c.disabled ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-800'} ${i === active ? 'bg-primary-50' : ''}`}
          >
            <span className="w-4 shrink-0">{c.current && <Check className="h-4 w-4 text-primary-700" aria-hidden="true" />}</span>
            <span className="shrink-0 font-mono font-semibold">{c.glCode}</span>
            <span className="min-w-0 flex-1 truncate">{c.glName}</span>
            {c.reason && <span className="shrink-0 text-caption">{c.reason}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default GlPicker;
