import React, { useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import API from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useNotify } from '../../components/Notifications';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import { PageHeader } from '../../components/ui';
import ExportButton from '../../components/ExportButton';
import Modal from '../../components/Modal';
import { usePagedList } from '../../lib/usePagedList';
import { errMsg } from '../../lib/format';
import { roleLabel, orDash, outletLabel } from '../../lib/labels';
import { isOutletScopedRole, SYSTEM_ROLES } from '../../lib/access';
import { MASTER_PAGE_SIZES, emptyKind } from '../../lib/masterView';
import { ListToolbar, RowActions, FormSection, Field, Notice, ListEmpty, CellStack, Code, ACTIONS_COL } from '../../components/MasterUI';

// System roles have fixed labels; a custom role is shown by its Role Master name.
const nameOfRole = (r) => (r && !SYSTEM_ROLES.includes(r.roleCode) && r.roleName ? r.roleName : roleLabel(r?.roleCode));

const EMPTY_FORM = { userId: '', name: '', email: '', password: '', roleId: '', outletAccess: [], status: 'ACTIVE' };

const UserMaster = () => {
  const { user: me, hasPermission } = useAuth();
  const notify = useNotify();
  const list = usePagedList('/users', { limit: MASTER_PAGE_SIZES[0] });
  // Same permissions the server checks on each call; a reader gets a clean read-only list.
  const canCreate = hasPermission('USER_CREATE');
  const canUpdate = hasPermission('USER_UPDATE');
  const canDelete = hasPermission('USER_DELETE');

  const [roles, setRoles] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState('');

  // Roles and outlets are only needed by the add / edit form, so a read-only user never requests them.
  useEffect(() => {
    if (!canCreate && !canUpdate) return;
    const load = async () => {
      try {
        const [rolesRes, outletsRes] = await Promise.all([
          API.get('/roles'),
          API.get('/outlets', { params: { limit: 200, status: 'ACTIVE' } }),
        ]);
        setRoles(rolesRes.data.data);
        setOutlets(outletsRes.data.data.records);
      } catch (err) {
        notify.error(errMsg(err, 'Failed to load roles and outlets'));
      }
    };
    load();
  }, []);

  const selectedRole = roles.find((r) => r._id === formData.roleId);

  const openCreate = () => {
    setEditingUser(null);
    setFormData({ ...EMPTY_FORM, roleId: roles[0]?._id || '' });
    setFormError(''); setPasswordError('');
    setIsModalOpen(true);
  };

  const openEdit = (u) => {
    setEditingUser(u);
    setFormData({
      userId: u.userId,
      name: u.name,
      email: u.email,
      password: '',
      roleId: u.role?._id || '',
      outletAccess: (u.outletAccess || []).map((o) => o._id || o),
      status: u.status,
    });
    setFormError(''); setPasswordError('');
    setIsModalOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    setPasswordError('');
    if (!editingUser && formData.password.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      document.getElementById('u-pw')?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const body = { ...formData };
      if (editingUser && !body.password) delete body.password; // blank = keep the current password
      if (editingUser) await API.put(`/users/${editingUser._id}`, body);
      else await API.post('/users', body);
      notify.success(editingUser ? 'User updated.' : 'User created.');
      setIsModalOpen(false);
      list.reload();
    } catch (err) {
      setFormError(errMsg(err, 'Operation failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (u) => {
    const deactivating = u.status === 'ACTIVE';
    const ok = await notify.confirm({
      title: deactivating ? 'Deactivate user?' : 'Activate user?',
      message: deactivating ? `${u.name} will no longer be able to sign in.` : `${u.name} will be able to sign in again.`,
      confirmLabel: deactivating ? 'Deactivate' : 'Activate',
      danger: deactivating,
    });
    if (!ok) return;
    setTogglingId(u._id);
    try {
      await API.delete(`/users/${u._id}`);
      notify.success(deactivating ? 'User deactivated.' : 'User activated.');
      list.reload();
    } catch (err) {
      notify.error(errMsg(err, 'Failed to update user status'));
    } finally {
      setTogglingId('');
    }
  };

  const toggleOutlet = (id) =>
    setFormData((f) => ({
      ...f,
      outletAccess: f.outletAccess.includes(id) ? f.outletAccess.filter((x) => x !== id) : [...f.outletAccess, id],
    }));

  const roleOf = (u) => (u.role && u.role.roleCode ? u.role : { roleCode: u.roleCode });
  const columns = [
    { header: 'User', sortKey: 'name', sortLabel: 'name', wrap: true, className: 'min-w-[14rem] pl-4 sm:pl-5', cell: (u) => <CellStack primary={orDash(u.name)} secondary={orDash(u.email)} /> },
    { header: 'User ID', sortKey: 'userId', cell: (u) => <Code strong>{u.userId}</Code> },
    { header: 'Role', sortKey: 'roleCode', sortLabel: 'role code', cell: (u) => <span className="text-slate-800">{nameOfRole(roleOf(u))}</span> },
    {
      header: 'Outlet access',
      cell: (u) => {
        const n = (u.outletAccess || []).length;
        if (n > 0) return `${n} outlet${n > 1 ? 's' : ''}`;
        return isOutletScopedRole(roleOf(u)) ? <span className="font-medium text-rose-700">No outlet assigned</span> : <span className="text-slate-500">All outlets</span>;
      },
    },
    { header: 'Status', sortKey: 'status', cell: (u) => <StatusBadge status={u.status} /> },
    ...(canUpdate || canDelete
      ? [{
          header: <span className="sr-only">Actions</span>,
          className: ACTIONS_COL,
          cell: (u) => {
            const self = u._id === me?._id;
            return (
              <RowActions
                label={u.name || u.userId}
                primary={canUpdate ? { label: 'Edit', icon: Pencil, onClick: () => openEdit(u), ariaLabel: `Edit user ${u.userId}` } : null}
                items={canDelete ? [{
                  label: u.status === 'ACTIVE' ? 'Deactivate…' : 'Activate…',
                  danger: u.status === 'ACTIVE',
                  disabled: self || togglingId === u._id,
                  title: self ? 'You cannot deactivate your own account' : undefined,
                  onClick: () => toggleStatus(u),
                }] : []}
              />
            );
          },
        }]
      : []),
  ];

  const filtered = emptyKind({ search: list.search, status: list.status }) === 'filtered';
  const clearFilters = () => { list.setSearch(''); list.setStatus(''); };

  return (
    <div className="space-y-5">
      <PageHeader
        title="User Master"
        subtitle="Users, their role and the outlets they can work with."
        actions={<>
          <ExportButton path="/users" filters={{ search: list.search, status: list.status, sort: list.sort }} fallbackName="Users.xlsx" />
          {canCreate && <button type="button" className="btn-primary" onClick={openCreate}><Plus className="h-4 w-4" aria-hidden="true" /> Add user</button>}
        </>}
      />

      <section className="card overflow-hidden" aria-label="Users">
        <ListToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Search name, user ID or e-mail"
          searchHint="Searches user ID, name and e-mail"
          status={list.status}
          onStatus={list.setStatus}
          onClear={clearFilters}
          total={list.error ? undefined : list.pagination.total}
          loading={list.loading && list.records.length === 0}
        />
        <DataTable
          className=""
          scrollClassName="min-h-[16rem] md:max-h-[calc(100vh-17rem)]"
          columns={columns}
          data={list.records}
          loading={list.loading}
          keepRowsWhileLoading
          error={list.error}
          onRetry={list.reload}
          pagination={list.pagination}
          onPageChange={list.setPage}
          sort={list.sort}
          onSort={list.setSort}
          pageSizeOptions={MASTER_PAGE_SIZES}
          onPageSizeChange={list.setPageSize}
          empty={<ListEmpty filtered={filtered} search={list.search} noun="users" onClear={clearFilters} onCreate={canCreate ? openCreate : undefined} createLabel="Add user" />}
        />
      </section>

      <Modal
        isOpen={isModalOpen}
        onClose={() => !submitting && setIsModalOpen(false)}
        title={editingUser ? `Edit user · ${editingUser.userId}` : 'New user'}
        maxWidth="max-w-2xl"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)} disabled={submitting}>Cancel</button>
            <button type="submit" form="user-form" className="btn-primary" disabled={submitting}>
              {submitting ? 'Saving…' : editingUser ? 'Save changes' : 'Add user'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={submit} className="space-y-6">
          {formError && <Notice tone="error" title="The user was not saved">{formError}</Notice>}

          <FormSection title="Account">
            <Field id="u-name" label="Full name" required>
              {(props) => <input {...props} className="input" required maxLength={50} autoComplete="off" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />}
            </Field>
            <Field id="u-id" label="User ID" required hint={editingUser ? 'The User ID cannot be changed.' : 'Up to 30 characters.'}>
              {(props) => <input {...props} className="input font-mono" required maxLength={30} autoComplete="off" disabled={Boolean(editingUser)} value={formData.userId} onChange={(e) => setFormData({ ...formData, userId: e.target.value })} />}
            </Field>
            <Field id="u-email" label="E-mail" required>
              {(props) => <input {...props} type="email" className="input" required autoComplete="off" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />}
            </Field>
            <Field id="u-pw" label="Password" required={!editingUser} error={passwordError} hint={editingUser ? 'Leave blank to keep the current password.' : 'At least 8 characters.'}>
              {(props) => <input {...props} type="password" autoComplete="new-password" className="input" minLength={8} value={formData.password} onChange={(e) => { setFormData({ ...formData, password: e.target.value }); setPasswordError(''); }} />}
            </Field>
          </FormSection>

          <FormSection title="Role and status">
            <Field id="u-role" label="Role" required>
              {(props) => (
                <select {...props} className="select" required value={formData.roleId} onChange={(e) => setFormData({ ...formData, roleId: e.target.value })}>
                  {roles.map((r) => (
                    <option key={r._id} value={r._id} disabled={r.separationConflict && r._id !== editingUser?.role?._id && r._id !== editingUser?.role}>
                      {nameOfRole(r)}{SYSTEM_ROLES.includes(r.roleCode) ? '' : ` (custom · ${r.roleCode})`}{r.separationConflict ? ' — not assignable: combines maker and checker' : ''}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field id="u-status" label="Status">
              {(props) => (
                <select {...props} className="select" value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              )}
            </Field>
          </FormSection>

          <FormSection
            title={`Outlet access${formData.outletAccess.length ? ` · ${formData.outletAccess.length} selected` : ''}`}
            description={isOutletScopedRole(selectedRole)
              ? 'This role enters DSRs: the user can only see and enter DSRs for the selected outlets.'
              : 'Leave empty for access to all outlets, or select outlets to limit this user.'}
            columns={1}
          >
            <div className="grid max-h-52 gap-0.5 overflow-y-auto rounded-control border border-slate-200 p-1.5 sm:grid-cols-2">
              {outlets.map((o) => (
                <label key={o._id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-helper text-slate-700 hover:bg-slate-50">
                  <input type="checkbox" className="mt-0.5" checked={formData.outletAccess.includes(o._id)} onChange={() => toggleOutlet(o._id)} />
                  <span className="min-w-0">{outletLabel(o)}</span>
                </label>
              ))}
              {outlets.length === 0 && <span className="px-2 py-1.5 text-helper text-slate-500">No active outlets.</span>}
            </div>
          </FormSection>
        </form>
      </Modal>
    </div>
  );
};

export default UserMaster;
