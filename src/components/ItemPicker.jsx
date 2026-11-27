import React, { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { itemChoices, itemLabel } from '../lib/itemPicker';

// Searchable single-select of Item Master items for the Revenue Head form (ARIA combobox + listbox). Typing filters by item code or name;
// inactive items and items linked to another head are listed but cannot be chosen; the head's current item stays chosen even if it has
// become inactive. The list opens in the page flow (not a floating panel), so the modal never clips it.
// Keyboard: ↓ / ↑ move (skipping unavailable items), Enter chooses, Esc closes, Tab leaves.
// `fieldProps` are the Field's id / aria-invalid / aria-describedby, applied to the input.
const ItemPicker = ({ fieldProps = {}, items, loading = false, error = '', value, currentId, selfId, onChange }) => {
  const uid = useId().replace(/:/g, '');
  const listId = `${fieldProps.id || uid}-items`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);

  const all = items || [];
  const selected = all.find((i) => String(i._id) === String(value || '')) || null;
  const choices = useMemo(() => itemChoices(all, { query, currentId, selfId }), [all, query, currentId, selfId]);
  const enabled = choices.map((c, i) => (c.disabled ? -1 : i)).filter((i) => i >= 0);

  const openList = () => { setOpen(true); setActive(enabled.length ? enabled[0] : -1); };
  const close = () => { setOpen(false); setQuery(''); setActive(-1); };
  const choose = (c) => {
    if (!c || c.disabled) return;
    onChange(c);
    close();
  };
  const move = (dir) => {
    if (!enabled.length) return;
    const at = enabled.indexOf(active);
    setActive(enabled[(at + dir + enabled.length) % enabled.length] ?? enabled[0]);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) openList(); else move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (open) move(-1); }
    else if (e.key === 'Enter') { if (open) { e.preventDefault(); choose(choices[active]); } }
    else if (e.key === 'Escape') { if (open) { e.preventDefault(); e.stopPropagation(); close(); } }
    else if (e.key === 'Tab') close();
  };

  const placeholder = loading ? 'Loading items…' : error ? 'Items could not be loaded' : 'Search item code or name';
  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          {...fieldProps}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          disabled={loading || Boolean(error)}
          className="input pl-9 pr-9"
          placeholder={placeholder}
          value={open ? query : itemLabel(selected)}
          onChange={(e) => { setQuery(e.target.value); if (!open) setOpen(true); setActive(-1); }}
          onFocus={openList}
          onClick={() => !open && openList()}
          onBlur={() => setTimeout(close, 120)}
          onKeyDown={onKeyDown}
        />
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label="Items" className="mt-1 max-h-56 overflow-auto rounded-control border border-slate-200 bg-white py-1 shadow-sm">
          {choices.length === 0 && <li className="px-3 py-2 text-helper text-slate-500" role="presentation">{all.length ? 'No item matches the search.' : 'No items exist yet. Create one in Item Master first.'}</li>}
          {choices.map((c, i) => {
            const isSelected = selected && String(c._id) === String(selected._id);
            return (
              <li
                key={c._id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={Boolean(isSelected)}
                aria-disabled={c.disabled || undefined}
                onMouseDown={(e) => { e.preventDefault(); choose(c); }}
                onMouseEnter={() => !c.disabled && setActive(i)}
                className={`flex items-center gap-2 px-3 py-2 text-table ${c.disabled ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-800'} ${i === active ? 'bg-primary-50' : ''}`}
              >
                <span className="w-4 shrink-0">{isSelected && <Check className="h-4 w-4 text-primary-700" aria-hidden="true" />}</span>
                <span className="font-mono font-semibold">{c.itemCode}</span>
                <span className="min-w-0 flex-1 truncate">{c.itemName}</span>
                {c.current && <span className="text-caption text-slate-500">current</span>}
                {c.reason && <span className="text-caption">{c.reason}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default ItemPicker;
