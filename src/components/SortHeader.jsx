import React from 'react';
import { ArrowUp, ArrowDown, ChevronsUpDown } from 'lucide-react';
import { sortDirection, nextSort } from '../lib/listQuery';

// A sortable column header: click to sort ascending, again for descending; the arrow shows the current order (a neutral icon when the list is
// sorted by another column). Render it inside <th aria-sort={ariaSort(sort, key)}>. `sort` follows the 'field' / '-field' convention.
export const ariaSort = (sort, sortKey) => {
  const dir = sortDirection(sort, sortKey);
  return dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined;
};

const SortHeader = ({ label, sortKey, sort, onSort, sortLabel, align }) => {
  const dir = sortDirection(sort, sortKey);
  const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ChevronsUpDown;
  const name = sortLabel || (typeof label === 'string' ? label.toLowerCase() : sortKey);
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-slate-900 ${align === 'right' ? 'flex-row-reverse text-right' : 'text-left'}`}
      onClick={() => onSort(nextSort(sort, sortKey))}
      title={dir ? `Sorted by ${name}, ${dir === 'asc' ? 'ascending' : 'descending'}. Select to reverse.` : `Sort by ${name}`}
    >
      {label}
      <Icon aria-hidden="true" className={`h-3 w-3 shrink-0 ${dir ? 'text-primary-700' : 'text-slate-400'}`} />
    </button>
  );
};

export default SortHeader;
