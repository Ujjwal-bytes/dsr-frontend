import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { pickerChoices, describeValue } from '../lib/customerMaster';

// A searchable choice of one master record by code (customer, GL account), for master forms. It reads as a button until opened; typing filters by code or name. Only
// ACTIVE records can be chosen; the current value is always shown, even when it is inactive or no longer exists, so a record keeps what it holds until it is changed.
// Same keyboard model as GlPicker / ItemPicker: Enter or Space opens; ↓ / ↑ move, Enter chooses, Esc closes, Tab leaves.
// options: [{ code, name, status }]
const CodePicker = ({
  id, options = [], value = '', onChange, noun = 'value', placeholder, loading = false, error = '', invalid = false, describedBy, clearable = true, disabled = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const baseId = id || uid;
  const listId = `${baseId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);

  const choices = open ? pickerChoices(options, { query, current: value }) : [];
  const enabled = choices.map((c, i) => (c.inactive ? -1 : i)).filter((i) => i >= 0);
  const shown = describeValue(options, value);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(-1);
    inputRef.current?.focus();
  }, [open]);

  const close = (refocus) => {
    setOpen(false);
    if (refocus) requestAnimationFrame(() => document.getElementById(baseId)?.focus());
  };
  const choose = (c) => {
    if (!c || c.inactive) return;
    onChange(c.code);
    close(true);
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
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(false);
  };

  if (!open) {
    const text = shown.option ? shown.option.name : shown.state === 'MISSING' ? 'Not found in the master' : '';
    return (
      <div className="flex min-w-0 items-center gap-1">
        <button
          id={baseId}
          type="button"
          disabled={disabled || loading || Boolean(error)}
          onClick={() => setOpen(true)}
          aria-haspopup="listbox"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`input flex min-h-[40px] min-w-0 flex-1 items-center gap-2 text-left ${invalid ? 'border-rose-400' : ''} disabled:cursor-not-allowed disabled:bg-slate-50`}
        >
          {loading ? <span className="text-slate-400">Loading…</span>
            : value ? (
              <>
                <span className="shrink-0 font-mono font-semibold text-slate-900">{value}</span>
                <span className="min-w-0 flex-1 truncate text-slate-600" title={text}>{text}</span>
                {shown.state !== 'ACTIVE' && <span className="shrink-0 text-caption font-semibold text-amber-700">{shown.state === 'INACTIVE' ? 'Inactive' : 'Missing'}</span>}
              </>
            ) : <span className="min-w-0 flex-1 text-slate-400">{placeholder || `Select ${noun}`}</span>}
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
        {clearable && value && !disabled && (
          <button
            type="button"
            className="btn-touch flex shrink-0 items-center justify-center rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            aria-label={`Clear the ${noun}`}
            title="Clear"
            onClick={() => onChange('')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          id={baseId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          className="input py-2 pl-9"
          placeholder={`Search ${noun} code or name`}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(-1); }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul id={listId} role="listbox" className="mt-1 max-h-60 overflow-auto rounded-control border border-slate-200 bg-white py-1 shadow-sm">
        {choices.length === 0 && (
          <li className="px-3 py-2 text-helper text-slate-500" role="presentation">
            {options.some((o) => o.status === 'ACTIVE') ? `No ${noun} matches the search.` : `No active ${noun} exists yet.`}
          </li>
        )}
        {choices.map((c, i) => (
          <li
            key={c.code}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={c.current}
            aria-disabled={c.inactive || undefined}
            onMouseDown={(e) => { e.preventDefault(); choose(c); }}
            onMouseEnter={() => !c.inactive && setActive(i)}
            className={`flex items-center gap-2 px-3 py-2 text-table ${c.inactive ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-800'} ${i === active ? 'bg-primary-50' : ''}`}
          >
            <span className="w-4 shrink-0">{c.current && <Check className="h-4 w-4 text-primary-700" aria-hidden="true" />}</span>
            <span className="shrink-0 font-mono font-semibold">{c.code}</span>
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            {c.inactive && <span className="shrink-0 text-caption">Inactive</span>}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default CodePicker;
