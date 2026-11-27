import React, { useState } from 'react';
import { Eye } from 'lucide-react';
import DataTable from '../../components/DataTable';
import Modal from '../../components/Modal';
import { PageHeader, RoleBadge, ActionBadge } from '../../components/ui';
import { usePagedList } from '../../lib/usePagedList';
import { fmtDateTime } from '../../lib/format';
import { actionLabel, entityLabel, roleLabel, orDash } from '../../lib/labels';

// Append-only audit trail (Admin only). The table shows readable names and labels; technical identifiers
// (entity id, e-mail, raw action value) live in the details dialog.
const Detail = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="section-title">{label}</dt>
    <dd className="mt-0.5 break-words text-body text-slate-900">{children}</dd>
  </div>
);

const AuditLog = () => {
  const [filters, setFilters] = useState({ fromDate: '', toDate: '', action: '' });
  const [selected, setSelected] = useState(null);

  const baseParams = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const list = usePagedList('/audit-logs', { baseParams, limit: 25 });
  const actions = list.extra.actions || [];

  const actionOptions = [
    { value: '', label: 'All actions' },
    ...[...actions].map((a) => ({ value: a, label: actionLabel(a) })).sort((a, b) => a.label.localeCompare(b.label)),
  ];
  const setFilter = (k) => (e) => { setFilters({ ...filters, [k]: e.target.value }); list.setPage(1); };

  const columns = [
    { header: 'Time', cell: (r) => <span className="whitespace-nowrap">{fmtDateTime(r.timestamp)}</span> },
    {
      header: 'User',
      wrap: true,
      cell: (r) => (
        <div className="min-w-[9rem]">
          <div className="font-medium text-slate-900">{orDash(r.userName)}</div>
          <div className="text-caption text-slate-500">{orDash(r.userEmail)}</div>
        </div>
      ),
    },
    { header: 'Role', cell: (r) => <RoleBadge role={r.role} /> },
    { header: 'Action', cell: (r) => <ActionBadge action={r.action} /> },
    { header: 'Entity', cell: (r) => entityLabel(r.entity) },
    { header: 'Outlet', cell: (r) => orDash(r.outletCode) },
    { header: 'Summary', wrap: true, cell: (r) => <span className="block min-w-[11rem] max-w-[17rem] text-slate-600">{orDash(r.summary)}</span> },
    {
      header: 'Details',
      align: 'right',
      cell: (r) => (
        <button className="btn-icon h-8 w-8" onClick={() => setSelected(r)} aria-label="View audit entry details" title="View details">
          <Eye className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Log" subtitle="Append-only record of logins, master changes and the DSR workflow. Entries cannot be edited or deleted." />
      <DataTable
        columns={columns}
        data={list.records}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        searchValue={list.search}
        onSearchChange={list.setSearch}
        pagination={list.pagination}
        onPageChange={list.setPage}
        toolbar={
          <>
            <select aria-label="Filter by action" title="Filter by action" className="select w-auto min-w-44 rounded-full py-2.5 pl-4 text-helper" value={filters.action} onChange={setFilter('action')}>
              {actionOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-helper text-slate-600">
              From <input type="date" className="input w-36 rounded-full py-2 text-helper" value={filters.fromDate} onChange={setFilter('fromDate')} />
            </label>
            <label className="flex items-center gap-1.5 text-helper text-slate-600">
              To <input type="date" className="input w-36 rounded-full py-2 text-helper" value={filters.toDate} onChange={setFilter('toDate')} />
            </label>
          </>
        }
        emptyText="No audit entries match the selected filters."
      />

      <Modal isOpen={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? actionLabel(selected.action) : ''} maxWidth="max-w-2xl">
        {selected && (
          <>
            <p className="text-body text-slate-600">{orDash(selected.summary)}</p>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <Detail label="Time">{fmtDateTime(selected.timestamp)}</Detail>
              <Detail label="User">{orDash(selected.userName)}</Detail>
              <Detail label="E-mail">{orDash(selected.userEmail)}</Detail>
              <Detail label="Role">{roleLabel(selected.role)}</Detail>
              <Detail label="Action">{actionLabel(selected.action)}</Detail>
              <Detail label="Entity">{entityLabel(selected.entity)}</Detail>
              <Detail label="Outlet">{orDash(selected.outletCode)}</Detail>
              <Detail label="Reference ID"><span className="font-mono text-helper">{orDash(selected.entityId)}</span></Detail>
            </dl>
            {selected.details && (
              <div>
                <div className="section-title mb-1.5">Recorded details</div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-slate-50 p-4 text-caption text-slate-800">{JSON.stringify(selected.details, null, 2)}</pre>
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
};

export default AuditLog;
