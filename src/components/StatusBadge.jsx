import React from 'react';

// Pill badges. Green is reserved for Posted / Active (success); gray = draft; amber = needs attention;
// rose = error / missing. SUBMITTED is an outlined green pill: in flight, not yet complete.
const STYLES = {
  // DSR lifecycle
  PENDING: 'bg-rose-50 text-rose-700',
  SAVED: 'bg-slate-100 text-slate-600',
  SUBMITTED: 'bg-white text-primary-800 ring-1 ring-inset ring-primary-300',
  SENT_BACK: 'bg-amber-50 text-amber-800',
  POSTED: 'bg-primary-100 text-primary-800',

  // Master / user status
  ACTIVE: 'bg-primary-100 text-primary-800',
  INACTIVE: 'bg-slate-100 text-slate-500',

  // Template types
  STANDARD: 'bg-primary-50 text-primary-700',
  CUSTOM: 'bg-slate-100 text-slate-600',
};

const DOT = {
  PENDING: 'bg-rose-500', SAVED: 'bg-slate-400', SUBMITTED: 'bg-primary-500', SENT_BACK: 'bg-amber-500',
  POSTED: 'bg-primary-600', ACTIVE: 'bg-primary-600', INACTIVE: 'bg-slate-400', STANDARD: 'bg-primary-500', CUSTOM: 'bg-slate-400',
};

const StatusBadge = ({ status }) => {
  const normalized = (status || '').toUpperCase();
  const style = STYLES[normalized] || 'bg-slate-100 text-slate-600';

  return (
    <span className={`badge uppercase tracking-wide ${style}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[normalized] || 'bg-slate-400'}`} />
      {normalized.replace('_', ' ')}
    </span>
  );
};

export default StatusBadge;
