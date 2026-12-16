import React from 'react';
import { AlertCircle } from 'lucide-react';
import { INCOMPLETE_BADGE, INCOMPLETE_MESSAGE } from '../lib/postingTarget';

// Red marker for a Collection Master mode or an adjustment mapping with nothing set (no "Post to outlet customer" tick, Customer or GL). Icon AND words, never colour
// only. It goes away once the row is filled.
const IncompleteBadge = ({ className = '' }) => (
  <span role="note" title={INCOMPLETE_MESSAGE}
    className={`inline-flex items-start gap-1 rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-caption font-semibold text-rose-800 ${className}`}>
    <AlertCircle aria-hidden="true" className="mt-px h-3 w-3 shrink-0" /> {INCOMPLETE_BADGE}
  </span>
);

export default IncompleteBadge;
