import React from 'react';

// Pill badges. Green is reserved for Posted / Active (success); gray = draft; amber = needs attention;
// rose = error / missing. SUBMITTED is an outlined green pill: in flight, not yet complete.
const STYLES = {
  // DSR lifecycle
  PENDING: 'bg-rose-50 text-rose-700',
  SAVED: 'bg-slate-100 text-slate-600',
  SUBMITTED: 'bg-white text-primary-800 ring-1 ring-inset ring-primary-300',
  LOCKED: 'bg-primary-50 text-primary-800 ring-1 ring-inset ring-primary-300', // locked for posting to SAP (frozen)
  PARTIALLY_POSTED: 'bg-primary-50 text-primary-800 ring-1 ring-inset ring-primary-500', // one part in SAP, still frozen
  SENT_BACK: 'bg-amber-50 text-amber-800',
  POSTED: 'bg-primary-100 text-primary-800',
  APPROVED: 'bg-primary-100 text-primary-800', // a No DSR declaration, approved (final)
  MISSING: 'bg-rose-50 text-rose-700', // Day-wise register: an outlet day with no DSR and no No DSR declaration

  // Master / user status
  ACTIVE: 'bg-primary-100 text-primary-800',
  INACTIVE: 'bg-slate-100 text-slate-500',

  // Template types
  STANDARD: 'bg-primary-50 text-primary-700',
  CUSTOM: 'bg-slate-100 text-slate-600',
};

const DOT = {
  PENDING: 'bg-rose-500', SAVED: 'bg-slate-400', SUBMITTED: 'bg-primary-500', LOCKED: 'bg-primary-500', PARTIALLY_POSTED: 'bg-primary-600', SENT_BACK: 'bg-amber-500',
  POSTED: 'bg-primary-600', APPROVED: 'bg-primary-600', MISSING: 'bg-rose-500', ACTIVE: 'bg-primary-600', INACTIVE: 'bg-slate-400', STANDARD: 'bg-primary-500', CUSTOM: 'bg-slate-400',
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
