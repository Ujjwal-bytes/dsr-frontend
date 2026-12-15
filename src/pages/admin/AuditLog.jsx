import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Filter, RotateCcw, X, FileSpreadsheet, FileText, ArrowRight, Loader2, History } from 'lucide-react';
import DataTable from '../../components/DataTable';
import { PageHeader, ActionBadge, EmptyState } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useNotify } from '../../components/Notifications';
import { usePagedList } from '../../lib/usePagedList';
import { noResultsTitle } from '../../lib/listQuery';
import { downloadFile } from '../../lib/download';
import { errMsg } from '../../lib/format';
import { roleLabel, orDash } from '../../lib/labels';
import {
  parseAuditQuery, auditSearch, auditApiParams, defaultAuditFilters, rangeError, activeFilterCount, fmtAuditTime, changeRows, auditDsrLink,
} from '../../lib/auditLogView';

// Append-only audit trail (AUDIT_READ; Admin through its bypass). Filters live in the URL, the server filters, pages and masks
// (GET /api/audit-logs); the details panel shows the recorded before / after as "field: old -> new".

const Field = ({ label, children }) => (
  <label className="flex min-w-0 flex-col gap-1 text-helper text-slate-600">
    <span className="section-title">{label}</span>
    {children}
  </label>
);

const ChangeList = ({ rows }) => {
  if (!rows.length) return <p className="text-helper text-slate-500">No changed values were recorded for this entry.</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100" data-testid="audit-changes">
      {rows.map((row, i) => (
        <li key={`${row.field}-${i}`} className="px-4 py-2.5 text-body">
          <div className="text-helper font-medium text-slate-500">{row.label}</div>
          {row.kind === 'change' && (
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 break-words">
              <span className="text-slate-500 line-through decoration-slate-300">{row.before}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 self-center text-slate-400" aria-label="changed to" />
              <span className="font-medium text-slate-900">{row.after}</span>
            </div>
          )}
          {row.kind === 'list' && (
            <div className="mt-0.5 space-y-0.5 break-words">
              <div><span className="font-medium text-primary-800">Added:</span> {row.added.join(', ') || '(none)'}</div>
              <div><span className="font-medium text-rose-700">Removed:</span> {row.removed.join(', ') || '(none)'}</div>
            </div>
          )}
          {row.kind === 'fact' && <div className="mt-0.5 break-words text-slate-900">{row.value}</div>}
        </li>
      ))}
    </ul>
  );
};

// Details side panel (full width on a phone).
export const DetailsPanel = ({ record, onClose, canOpenDsr }) => {
  useEffect(() => {
    if (!record) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);
  if (!record) return null;
  const rows = changeRows(record);
  const hasDiff = rows.some((r) => r.kind !== 'fact');
  const dsrLink = canOpenDsr ? auditDsrLink(record) : null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-forest-900/45" role="dialog" aria-modal="true" aria-label="Audit entry details" onClick={onClose}>
      <aside className="flex h-full w-full max-w-lg flex-col bg-white shadow-overlay" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-6">
          <div className="min-w-0">
            <ActionBadge action={record.action} />
            <h3 className="mt-2 text-section font-semibold text-slate-900">{record.subject?.text || record.entityLabel}</h3>
            <p className="mt-0.5 text-helper text-slate-500">{fmtAuditTime(record.timestamp)}</p>
          </div>
          <button onClick={onClose} aria-label="Close details" title="Close" className="btn-icon shrink-0"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto border-t border-slate-100 px-5 py-5 sm:px-6">
          {record.summary && <p className="text-body text-slate-700">{record.summary}</p>}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-body">
            <div className="min-w-0"><dt className="section-title">User</dt><dd className="break-words text-slate-900">{orDash(record.userName)}</dd><dd className="break-words text-caption text-slate-500">{record.userEmail}</dd></div>
            <div><dt className="section-title">Role</dt><dd className="text-slate-900">{roleLabel(record.role)}</dd></div>
            <div><dt className="section-title">Outlet</dt><dd className="text-slate-900">{orDash(record.outletCode)}</dd></div>
            <div><dt className="section-title">Record type</dt><dd className="text-slate-900">{record.entityLabel}</dd></div>
          </dl>
          {dsrLink && (
            <Link to={dsrLink} className="btn-secondary w-full justify-center sm:w-auto" onClick={onClose}>
              Open this DSR <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          <div>
            <div className="section-title mb-2">{hasDiff ? 'Changes (before → after)' : 'Recorded details'}</div>
            <ChangeList rows={rows} />
            {record.truncated && <p className="mt-2 text-caption text-slate-500">Only the first 150 values are shown.</p>}
          </div>
          <p className="text-caption text-slate-400">Reference: <span className="font-mono">{record.entityId}</span></p>
        </div>
      </aside>
    </div>
  );
};

const AuditLog = () => {
  const { hasPermission } = useAuth();
  const notify = useNotify();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const applied = useMemo(() => parseAuditQuery(searchParams), [searchKey]);
  const [selected, setSelected] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false); // phones only; always shown from md up
  const [exporting, setExporting] = useState('');

  const invalidRange = rangeError(applied.fromDate, applied.toDate);
  const baseParams = auditApiParams(applied);
  const list = usePagedList('/audit-logs', { baseParams, limit: 25, initialSearch: applied.search, enabled: !invalidRange });
  const options = list.extra.filterOptions || { actions: [], users: [], outlets: [] };

  const update = (patch) => setSearchParams(auditSearch({ ...applied, ...patch }), { replace: true });
  const set = (k) => (e) => update({ [k]: e.target.value });

  // Opened without dates (sidebar link): the default last-7-days range is written into the URL, so the address can be shared as it is.
  useEffect(() => {
    if (!searchParams.has('fromDate') && !searchParams.has('toDate')) setSearchParams(auditSearch(applied), { replace: true });
  }, [searchKey]);

  // The search box (debounced by the paged list) is written back to the URL, so a refresh keeps it.
  useEffect(() => {
    const t = setTimeout(() => { if ((list.search || '').trim() !== applied.search) update({ search: list.search }); }, 400);
    return () => clearTimeout(t);
  }, [list.search]);

  const reset = () => { list.setSearch(''); setSearchParams(auditSearch(defaultAuditFilters()), { replace: true }); };
  const exportAs = async (format) => {
    setExporting(format);
    try {
      await downloadFile('/audit-logs/export', { ...baseParams, ...(applied.search ? { search: applied.search } : {}), ...(list.sort ? { sort: list.sort } : {}), format }, `audit-log.${format}`);
    } catch (e) {
      notify.error(errMsg(e, 'The export failed. Please try again.'));
    } finally {
      setExporting('');
    }
  };

  // Options always include the current choice, even if it no longer appears in the log.
  const withCurrent = (opts, value, label) => (value && !opts.some((o) => o.value === value) ? [{ value, label: label || value }, ...opts] : opts);
  const userOptions = withCurrent(options.users, applied.userId, 'Selected user');
  const actionOptions = withCurrent(options.actions, applied.action);
  const outletOptions = withCurrent(options.outlets.map((o) => ({ value: o, label: o })), applied.outletCode);
  const count = activeFilterCount(applied);

  const columns = [
    { header: 'Date / time', sortKey: 'timestamp', sortLabel: 'date and time', cell: (r) => <span className="whitespace-nowrap">{fmtAuditTime(r.timestamp)}</span> },
    {
      header: 'User',
      sortKey: 'userName',
      sortLabel: 'user name',
      wrap: true,
      cell: (r) => (
        <div className="min-w-[8rem]">
          <div className="font-medium text-slate-900">{orDash(r.userName)}</div>
          <div className="text-caption text-slate-500">{r.role ? roleLabel(r.role) : '—'}</div>
        </div>
      ),
    },
    { header: 'Action', sortKey: 'action', cell: (r) => <ActionBadge action={r.action} /> },
    {
      header: 'About',
      wrap: true,
      cell: (r) => <span className="block min-w-[10rem] max-w-[16rem] text-slate-800">{r.subject?.text || r.entityLabel}</span>,
    },
    { header: 'Summary', wrap: true, className: 'hidden lg:table-cell', cell: (r) => <span className="block min-w-[12rem] max-w-[20rem] text-slate-600">{orDash(r.summary)}</span> },
    {
      header: 'Details',
      align: 'right',
      cell: (r) => (
        <button className="btn-icon h-8 w-8" onClick={() => setSelected(r)} aria-label={`View details: ${r.actionLabel || r.action}`} title="View details">
          <Eye className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  const exportButton = (format, Icon, label) => (
    <button type="button" className="btn-secondary disabled:cursor-wait disabled:opacity-70" onClick={() => exportAs(format)} disabled={Boolean(exporting) || Boolean(invalidRange)} aria-busy={exporting === format}>
      {exporting === format ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Icon className="h-4 w-4" aria-hidden="true" />} {label}
    </button>
  );

  return (
    <>
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        subtitle="Who did what, and when: logins, master changes, documents and the DSR workflow. Entries cannot be edited or deleted. Times are India time."
        actions={<>{exportButton('csv', FileText, 'Export CSV')}{exportButton('xlsx', FileSpreadsheet, 'Export Excel')}</>}
      />

      <section className="card p-4 sm:p-5" aria-label="Filters">
        <div className="flex items-center justify-between gap-3 md:hidden">
          <button type="button" className="btn-secondary" aria-expanded={filtersOpen} aria-controls="audit-filters" onClick={() => setFiltersOpen((o) => !o)}>
            <Filter className="h-4 w-4" aria-hidden="true" /> Filters{count ? ` (${count})` : ''}
          </button>
          <button type="button" className="btn-ghost text-helper" onClick={reset}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset</button>
        </div>
        <div id="audit-filters" className={`${filtersOpen ? 'grid' : 'hidden'} mt-4 grid-cols-1 gap-3 sm:grid-cols-2 md:mt-0 md:grid md:grid-cols-3 xl:grid-cols-6`}>
          <Field label="From">
            <input type="date" className="input" value={applied.fromDate} max={applied.toDate || undefined} onChange={set('fromDate')} />
          </Field>
          <Field label="To">
            <input type="date" className="input" value={applied.toDate} min={applied.fromDate || undefined} onChange={set('toDate')} />
          </Field>
          <Field label="User">
            <select className="select" value={applied.userId} onChange={set('userId')}>
              <option value="">All users</option>
              {userOptions.map((u) => <option key={u.value} value={u.value}>{u.label}{u.roleLabel ? ` (${u.roleLabel})` : ''}</option>)}
            </select>
          </Field>
          <Field label="Action">
            <select className="select" value={applied.action} onChange={set('action')}>
              <option value="">All actions</option>
              {actionOptions.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </Field>
          <Field label="Outlet">
            <select className="select" value={applied.outletCode} onChange={set('outletCode')}>
              <option value="">All outlets</option>
              {outletOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <div className="hidden items-end md:flex">
            <button type="button" className="btn-ghost text-helper" onClick={reset} title="Back to the last 7 days, no other filter">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset filters
            </button>
          </div>
        </div>
        {invalidRange && <p className="mt-3 text-helper font-medium text-rose-700" role="alert">{invalidRange}</p>}
      </section>

      <DataTable
        title="Activity"
        subtitle={`${applied.fromDate || applied.toDate ? `${applied.fromDate || 'start'} to ${applied.toDate || 'today'}` : 'All dates'}${list.sort ? '' : ', newest first'}`}
        columns={columns}
        data={invalidRange ? [] : list.records}
        loading={list.loading}
        error={list.error ? `Could not load the audit log: ${list.error}` : ''}
        onRetry={list.reload}
        searchValue={list.search}
        onSearchChange={list.setSearch}
        pagination={list.pagination}
        onPageChange={list.setPage}
        sort={list.sort}
        onSort={list.setSort}
        pageSizeOptions={[25, 50, 100]}
        onPageSizeChange={list.setPageSize}
        empty={<EmptyState className="h-60" icon={History} title={noResultsTitle(list.search)} text={invalidRange || 'Try a wider date range or clear a filter.'} />}
        emptyText="No activity for these filters"
      />
    </div>
    {/* Outside the space-y container, whose top margin would otherwise push the fixed panel down. */}
    <DetailsPanel record={selected} onClose={() => setSelected(null)} canOpenDsr={hasPermission('DSR_READ')} />
    </>
  );
};

export default AuditLog;
