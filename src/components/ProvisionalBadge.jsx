import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { PROVISIONAL_TEXT, PROVISIONAL_HINT } from '../lib/labels';

// Visible, non-colour-only marker for an outlet whose Location Code is a temporary development value.
// It carries a warning icon, a dashed border AND the words, and is announced by screen readers.
const ProvisionalBadge = ({ outlet, className = '' }) => {
  if (!outlet || outlet.provisionalLocation !== true) return null;
  return (
    <span
      role="note"
      title={PROVISIONAL_HINT}
      aria-label={`${PROVISIONAL_TEXT}: ${PROVISIONAL_HINT}`}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded border-2 border-dashed border-amber-600 bg-amber-50 px-1.5 py-0.5 text-caption font-bold uppercase tracking-wide text-amber-900 ${className}`}
    >
      <AlertTriangle aria-hidden="true" className="h-3 w-3 shrink-0" /> {PROVISIONAL_TEXT}
    </span>
  );
};

export default ProvisionalBadge;
