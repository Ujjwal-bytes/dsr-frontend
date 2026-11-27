import React, { useEffect, useState } from 'react';
import { CalendarDays, History } from 'lucide-react';
import API from '../lib/api';
import { fmtDate } from '../lib/format';
import { DATE_REQUIRED_MESSAGE, quickRanges, fallbackToday, isPendingStatus } from '../lib/dateGate';

// GET /dsr/date-guide for the list's current filters (without its dates): the business day today and, for a pending status, how many DSRs
// wait and on which business dates. `null` until loaded or when it cannot be read (the prompt then offers the quick ranges only).
// `version` changes after a workflow action on the page (submit, send back, post), so the counts are read again.
export const useDateGuide = (params, enabled = true, version = 0) => {
  const key = JSON.stringify(params);
  const [guide, setGuide] = useState({ key: null, data: null });
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    API.get('/dsr/date-guide', { params: JSON.parse(key) })
      .then((res) => { if (!cancelled) setGuide({ key, data: res.data.data }); })
      .catch(() => { if (!cancelled) setGuide({ key, data: null }); });
    return () => { cancelled = true; };
  }, [key, enabled, version]);
  return enabled && guide.key === key ? guide.data : null;
};

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

// Shown instead of a date-required list until a date is chosen. Nothing is loaded meanwhile; the requested status (from a dashboard card or
// the bell) is kept and named, and the user picks the dates: a quick range, the date inputs, or, for pending work, the exact span of
// business dates that holds every pending DSR (so no backlog item is out of reach).
const DatePrompt = ({ guide, statusLabel = '', status = '', noun = 'list', onPick }) => {
  const today = guide?.today || fallbackToday();
  const pending = isPendingStatus(status) ? guide?.pending : null;
  return (
    <div role="status" className="flex flex-col items-center px-4 py-12 text-center">
      <CalendarDays className="h-8 w-8 text-amber-600" aria-hidden="true" />
      <p className="mt-3 text-body font-semibold text-amber-900">{DATE_REQUIRED_MESSAGE}</p>
      <p className="mt-1 max-w-xl text-helper text-slate-500">
        {statusLabel ? <>The {noun} will show <span className="font-semibold text-slate-700">{statusLabel}</span> DSRs of the dates you choose. </> : null}
        Pick a range below or enter a From and / or To date above.
      </p>

      {pending && pending.count > 0 && (
        <div className="mt-5 w-full max-w-xl rounded-2xl border border-primary-200 bg-primary-50/60 px-4 py-3 text-left">
          <p className="text-helper text-slate-700">
            <span className="font-semibold text-slate-900">{plural(pending.count, `${statusLabel || 'pending'} DSR`)}</span>
            {' '}{pending.count === 1 ? 'is' : 'are'} pending, business dates {fmtDate(pending.fromDate)}{pending.toDate !== pending.fromDate ? ` – ${fmtDate(pending.toDate)}` : ''}.
          </p>
          <button type="button" className="btn-primary mt-2 px-4 py-2" onClick={() => onPick(pending.fromDate, pending.toDate, 'pending')}>
            <History className="h-4 w-4" aria-hidden="true" /> Show all pending dates
          </button>
        </div>
      )}
      {pending && pending.count === 0 && (
        <p className="mt-4 text-helper font-medium text-slate-600">No {statusLabel || 'pending'} DSRs are waiting in your scope.</p>
      )}

      <div className="mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="Quick date ranges">
        {quickRanges(today).map((r) => (
          <button key={r.key} type="button" className="btn-secondary px-3 py-1.5 text-helper" onClick={() => onPick(r.fromDate, r.toDate, 'quick')}>
            {r.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default DatePrompt;

// Shown above a date-filtered list of pending work when some pending DSRs of the same status and filters fall outside the chosen dates.
export const OutsideRangeNotice = ({ outside, pending, statusLabel, onShowAll }) => (outside > 0 && pending?.fromDate ? (
  <div role="note" className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/70 px-4 py-2 text-helper text-amber-900 sm:px-5">
    <span>
      {plural(outside, `more ${statusLabel || 'pending'} DSR`)} {outside === 1 ? 'falls' : 'fall'} outside the selected dates
      {' '}(pending business dates {fmtDate(pending.fromDate)}{pending.toDate !== pending.fromDate ? ` – ${fmtDate(pending.toDate)}` : ''}).
    </span>
    <button type="button" className="font-semibold text-primary-800 underline underline-offset-2" onClick={() => onShowAll(pending.fromDate, pending.toDate, 'pending')}>
      Show all pending dates
    </button>
  </div>
) : null);
