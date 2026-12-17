import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mail, RefreshCw, RotateCcw } from 'lucide-react';
import DataTable from '../../components/DataTable';
import { PageHeader, EmptyState } from '../../components/ui';
import { usePagedList } from '../../lib/usePagedList';
import { noResultsTitle } from '../../lib/listQuery';
import { fmtDateTimeIndia, fmtDate } from '../../lib/format';

// Email Log (Admin only, read-only; GET /api/email-logs, docs/email.md): every notification email per recipient, its status and any SMTP error.
// Filters live in the URL. Times are India time.

export const EMAIL_STATUS_LABELS = {
  SENT: 'Sent', FAILED: 'Failed', SKIPPED_DISABLED: 'Skipped (disabled)', NO_EMAIL: 'No email', TEST_REDIRECT: 'Test redirect', SENDING: 'Sending',
};
const EMAIL_STATUS_TONES = {
  SENT: 'bg-emerald-50 text-emerald-700', FAILED: 'bg-rose-50 text-rose-700', SKIPPED_DISABLED: 'bg-slate-100 text-slate-600',
  NO_EMAIL: 'bg-amber-50 text-amber-800', TEST_REDIRECT: 'bg-sky-50 text-sky-700', SENDING: 'bg-slate-100 text-slate-600',
};
const eventLabel = (e) => String(e || '').toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()).replace(/\bsap\b/i, 'SAP').replace(/\bdsr\b/gi, 'DSR');

const Field = ({ label, children }) => (
  <label className="flex min-w-0 flex-col gap-1 text-helper text-slate-600">
    <span className="section-title">{label}</span>
    {children}
  </label>
);

const FILTERS = ['status', 'event', 'fromDate', 'toDate'];

const EmailLog = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = Object.fromEntries(FILTERS.map((k) => [k, searchParams.get(k) || '']));
  const invalidRange = applied.fromDate && applied.toDate && applied.fromDate > applied.toDate ? 'From date cannot be later than To date.' : '';
  const baseParams = Object.fromEntries(Object.entries(applied).filter(([, v]) => v));
  const list = usePagedList('/email-logs', { baseParams, limit: 25, enabled: !invalidRange });
  const settings = list.extra.settings;
  const options = list.extra.filterOptions || { statuses: Object.keys(EMAIL_STATUS_LABELS).filter((s) => s !== 'SENDING'), events: [] };

  const update = (patch) => {
    const next = { ...applied, ...patch };
    setSearchParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });
  };
  const set = (k) => (e) => update({ [k]: e.target.value });

  const columns = [
    { header: 'Time', sortKey: 'timestamp', cell: (r) => <span className="whitespace-nowrap">{fmtDateTimeIndia(r.timestamp)}</span> },
    { header: 'Event', sortKey: 'event', cell: (r) => eventLabel(r.event) },
    {
      header: 'Recipient', sortKey: 'userName',
      cell: (r) => (
        <div className="min-w-0">
          <div className="text-slate-900">{r.userName || '—'}</div>
          <div className="break-all text-caption text-slate-500">{r.userEmail || 'no email set'}{r.to && r.to !== r.userEmail ? ` → ${r.to}` : ''}</div>
        </div>
      ),
    },
    { header: 'Subject', cell: (r) => <span className="break-words">{r.subject}</span>, className: 'hidden md:table-cell' },
    { header: 'Outlet / date', sortKey: 'outletCode', cell: (r) => (r.outletCode ? <span className="whitespace-nowrap">{r.outletCode} · {fmtDate(r.businessDate)}</span> : '—'), className: 'hidden lg:table-cell' },
    {
      header: 'Status', sortKey: 'status',
      cell: (r) => <span className={`badge whitespace-nowrap ${EMAIL_STATUS_TONES[r.status] || ''}`}>{EMAIL_STATUS_LABELS[r.status] || r.status}</span>,
    },
    { header: 'Error', cell: (r) => (r.error ? <span className="block max-w-xs truncate text-rose-700" title={r.error}>{r.error}</span> : ''), className: 'hidden md:table-cell' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Log"
        subtitle="Notification emails sent for the bell's events (DSR submitted / sent back, SAP failed / needs a check / paused), one row per recipient. Times are India time."
        actions={<button type="button" className="btn-secondary" onClick={list.reload}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh</button>}
      />

      {settings && !settings.enabled && (
        <div role="note" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-body text-amber-900">
          Email is switched off (EMAIL_ENABLED is not true). Notifications are only recorded here as Skipped (disabled); nothing is sent.
        </div>
      )}
      {settings && settings.enabled && !settings.complete && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-body text-rose-800">
          The SMTP settings are incomplete, so every email fails. See docs/email.md.
        </div>
      )}
      {settings && settings.testMode && (
        <div role="note" className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-helper text-sky-800">Test mode: every email goes only to the EMAIL_TEST_TO address.</div>
      )}

      <section className="card p-4 sm:p-5" aria-label="Filters">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-5">
          <Field label="Status">
            <select className="select" value={applied.status} onChange={set('status')}>
              <option value="">All statuses</option>
              {options.statuses.map((s) => <option key={s} value={s}>{EMAIL_STATUS_LABELS[s] || s}</option>)}
            </select>
          </Field>
          <Field label="Event">
            <select className="select" value={applied.event} onChange={set('event')}>
              <option value="">All events</option>
              {options.events.map((e) => <option key={e} value={e}>{eventLabel(e)}</option>)}
            </select>
          </Field>
          <Field label="From">
            <input type="date" className="input" value={applied.fromDate} max={applied.toDate || undefined} onChange={set('fromDate')} />
          </Field>
          <Field label="To">
            <input type="date" className="input" value={applied.toDate} min={applied.fromDate || undefined} onChange={set('toDate')} />
          </Field>
          <div className="flex items-end">
            <button type="button" className="btn-ghost text-helper" onClick={() => setSearchParams({}, { replace: true })}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset filters</button>
          </div>
        </div>
        {invalidRange && <p className="mt-3 text-helper font-medium text-rose-700" role="alert">{invalidRange}</p>}
      </section>

      <DataTable
        title="Emails"
        subtitle={list.sort ? 'Sorted by the selected column' : 'Latest first'}
        columns={columns}
        data={invalidRange ? [] : list.records}
        loading={list.loading}
        error={list.error ? `Could not load the email log: ${list.error}` : ''}
        onRetry={list.reload}
        searchValue={list.search}
        onSearchChange={list.setSearch}
        pagination={list.pagination}
        onPageChange={list.setPage}
        sort={list.sort}
        onSort={list.setSort}
        pageSizeOptions={[25, 50, 100]}
        onPageSizeChange={list.setPageSize}
        empty={<EmptyState className="h-60" icon={Mail} title={list.search.trim() ? noResultsTitle(list.search) : 'No emails for these filters'} text={invalidRange || 'Try a wider date range or clear a filter.'} />}
        emptyText="No emails for these filters"
      />
    </div>
  );
};

export default EmailLog;


