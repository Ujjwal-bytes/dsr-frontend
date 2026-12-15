import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import API from '../../lib/api';
import { PageHeader, LoadingState, ErrorState, EmptyState } from '../../components/ui';
import ExportButton from '../../components/ExportButton';
import { ListToolbar, ListEmpty, StatusSegment, Field, Notice } from '../../components/MasterUI';
import RoleMatrix, { MatrixLegend } from '../../components/RoleMatrix';
import PermissionGrid from '../../components/PermissionGrid';
import RolePermissionEditor from '../../components/RolePermissionEditor';
import Modal from '../../components/Modal';
import { useNotify } from '../../components/Notifications';
import { SYSTEM_ROLES, isOutletScopedRole } from '../../lib/access';
import { useAuth } from '../../context/AuthContext';
import { errMsg, fmtDateTime } from '../../lib/format';
import { roleLabel } from '../../lib/labels';
import { unknownCodes, registryCount } from '../../lib/rolePermissions';
import { actionsOf, sortRoles, filterRolesByKind, effectivePermissions } from '../../lib/roleMatrix';
import { searchQuery, hasActiveFilters } from '../../lib/listQuery';

// Role Master: every role compared in one role × module matrix, a read-only detail view per role, and the permission editor.
// An Admin can edit the permissions of every role except the Admin role itself (fixed: it always keeps full administrative access).
// The server validates and enforces everything; this screen only presents the registry and each role's stored permissions.
// Same rule as the server (backend/src/config/permissions.js): 3-30 characters, A-Z / 0-9 / _, starting with a letter.
const ROLE_CODE_RE = /^[A-Z][A-Z0-9_]{2,29}$/;
const EMPTY_ROLE = { roleCode: '', roleName: '', description: '' };
const isSystem = (r) => SYSTEM_ROLES.includes(r.roleCode);
const titleOf = (r) => (isSystem(r) ? roleLabel(r.roleCode) : r.roleName || r.roleCode);

const Meta = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-caption font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-body text-slate-800">{children}</dd>
  </div>
);

// Read-only details of one role: identity, notices and the full permission grid. A custom role's name and description can be edited
// from here (system roles are shown by their fixed labels, so their stored names are not offered for editing).
export const RoleDetails = ({ role, registry, fixed, canEdit, onClose, onEdit, onEditDetails }) => {
  const title = titleOf(role);
  const stored = role.permissions || [];
  const perms = effectivePermissions(role, registry.modules); // Admin: its actual access (server role rule); others: as stored
  const total = registry.modules.reduce((n, m) => n + m.permissions.length, 0);
  const legacy = unknownCodes(stored, registry.modules);
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      maxWidth="max-w-3xl"
      footer={<>
        <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
        {canEdit && !fixed && !isSystem(role) && <button type="button" className="btn-secondary" onClick={onEditDetails}>Edit details</button>}
        {canEdit && !fixed && <button type="button" className="btn-primary" onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit permissions</button>}
      </>}
    >
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
        <Meta label="Role code"><span className="font-mono text-table">{role.roleCode}</span></Meta>
        <Meta label="Type">{isSystem(role) ? 'System role' : 'Custom role'}</Meta>
        <Meta label="Permissions">{registryCount(perms, registry.modules)} of {total}</Meta>
        {role.description && <div className="sm:col-span-2"><Meta label="Description">{role.description}</Meta></div>}
        {role.updatedAt && <Meta label="Last updated">{fmtDateTime(role.updatedAt)}</Meta>}
      </dl>
      {fixed && <Notice>Fixed role: the Admin role always keeps full administrative access, so its permissions cannot be edited.</Notice>}
      {role.roleCode === 'ADMIN' && <Notice>Admin passes every permission check by role, including permissions added later (such as Item Master), except Outlet Maker DSR entry ({(registry.makerOnly || []).join(', ')}). The list below shows that access.</Notice>}
      {!fixed && !canEdit && <Notice>Only an Admin can change role permissions.</Notice>}
      {role.separationConflict && (
        <Notice tone="warning" title="Segregation of duties">
          This role combines DSR entry and DSR approval permissions (created before the segregation rule). It cannot be assigned to users until one side is removed.
        </Notice>
      )}
      {isOutletScopedRole(role) && <Notice>Holds DSR entry permissions, so each user with this role works only on the outlets assigned to them.</Notice>}
      {legacy.length > 0 && <Notice tone="warning">Also holds permission(s) that no longer exist: {legacy.join(', ')}.</Notice>}
      <PermissionGrid modules={registry.modules} selected={perms} initial={perms} roleTitle={title} />
    </Modal>
  );
};

const RolesPage = () => {
  const { user } = useAuth();
  const notify = useNotify();
  const [creating, setCreating] = useState(null);
  const [createError, setCreateError] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [roles, setRoles] = useState([]);
  const [registry, setRegistry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(null);
  const [kind, setKind] = useState('');
  // Server-side search on role code, name and description (debounced). Roles are few and shown as one matrix, so the list is not paged.
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [details, setDetails] = useState(null); // { role, roleName, description } while a custom role's name / description is edited
  const [detailsError, setDetailsError] = useState('');
  const [detailsBusy, setDetailsBusy] = useState(false);

  const canEdit = user?.roleCode === 'ADMIN';
  const isFixed = (r) => Boolean(registry?.protectedRoles?.includes(r.roleCode));

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [rolesRes, registryRes] = await Promise.all([API.get('/roles'), API.get('/roles/permissions')]);
      setRoles(rolesRes.data.data);
      setRegistry(registryRes.data.data);
    } catch (err) {
      setError(errMsg(err, 'Failed to load roles'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchQuery(search)), 300);
    return () => clearTimeout(t);
  }, [search]);
  const firstQuery = React.useRef(true);
  useEffect(() => {
    if (firstQuery.current) { firstQuery.current = false; return undefined; } // the first load already holds every role
    let cancelled = false;
    setSearching(true);
    API.get('/roles', { params: query ? { search: query } : {} })
      .then((res) => { if (!cancelled) setRoles(res.data.data); })
      .catch((err) => { if (!cancelled) notify.error(errMsg(err, 'Searching roles failed')); })
      .finally(() => { if (!cancelled) setSearching(false); });
    return () => { cancelled = true; };
  }, [query]);
  const clearFilters = () => { setSearch(''); setKind(''); };

  const sorted = useMemo(() => sortRoles(roles, SYSTEM_ROLES), [roles]);
  const customCount = sorted.filter((r) => !isSystem(r)).length;
  const shown = filterRolesByKind(sorted, customCount ? kind : '', SYSTEM_ROLES);
  const total = registry ? registry.modules.reduce((n, m) => n + m.permissions.length, 0) : 0;

  const createRole = async (e) => {
    e.preventDefault();
    if (createBusy) return;
    setCreateError('');
    const code = creating.roleCode.trim().toUpperCase();
    if (!ROLE_CODE_RE.test(code)) { setCreateError('Role code: 3-30 characters, letters, digits and underscores, starting with a letter (e.g. AREA_SUPERVISOR).'); return; }
    if (SYSTEM_ROLES.includes(code)) { setCreateError(`${code} is a system role code.`); return; }
    setCreateBusy(true);
    try {
      // A new role starts with NO permissions; they are chosen next in the permission editor (validated against the registry on the server).
      const res = await API.post('/roles', { roleCode: code, roleName: creating.roleName.trim(), description: creating.description.trim(), permissions: [] });
      notify.success(`Role ${res.data.data.roleName} created. Choose its permissions now.`);
      setRoles((list) => [res.data.data, ...list]);
      setCreating(null);
      setEditing(res.data.data);
    } catch (err) {
      setCreateError(errMsg(err, 'Creating the role failed'));
    } finally {
      setCreateBusy(false);
    }
  };

  const saved = (role) => {
    setRoles((list) => list.map((r) => (r._id === role._id ? role : r)));
    setEditing(null);
  };

  // Name and description only; the role code is immutable and permissions are saved by the permission editor.
  const saveDetails = async (e) => {
    e.preventDefault();
    if (detailsBusy) return;
    setDetailsError('');
    const roleName = details.roleName.trim();
    if (!roleName) { setDetailsError('Role name is required.'); return; }
    setDetailsBusy(true);
    try {
      const res = await API.put(`/roles/${details.role._id}`, { roleName, description: details.description.trim() });
      notify.success(`Role ${res.data.data.roleName} saved.`);
      setRoles((list) => list.map((r) => (r._id === res.data.data._id ? { ...r, ...res.data.data } : r)));
      setDetails(null);
    } catch (err) {
      setDetailsError(errMsg(err, 'Saving the role failed'));
    } finally {
      setDetailsBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Role Master"
        subtitle="Manage roles and access permissions. The server enforces every permission on each request."
        actions={<>
          <ExportButton path="/roles" filters={{ search, kind: customCount ? kind : '' }} fallbackName="Roles.xlsx" />
          {canEdit && registry && <button type="button" className="btn-primary" onClick={() => { setCreating(EMPTY_ROLE); setCreateError(''); }}><Plus className="h-4 w-4" aria-hidden="true" /> Add role</button>}
        </>}
      />
      <section className="card overflow-hidden" aria-label="Role permissions">
        {loading ? (
          <LoadingState className="h-60" />
        ) : error ? (
          <ErrorState className="h-60" message={error} onRetry={load} />
        ) : !registry ? (
          <EmptyState className="h-60" title="No roles found" />
        ) : (
          <>
            <ListToolbar
              search={search}
              onSearch={setSearch}
              placeholder="Search role code or name"
              searchHint="Searches role code, role name and description"
              onClear={clearFilters}
              filtered={hasActiveFilters({ search, kind })}
            >
              {customCount > 0 && (
                <StatusSegment
                  value={kind}
                  onChange={setKind}
                  label="Filter by role type"
                  options={[
                    { value: '', label: `All (${sorted.length})` },
                    { value: 'system', label: `System (${sorted.length - customCount})` },
                    { value: 'custom', label: `Custom (${customCount})` },
                  ]}
                />
              )}
              <MatrixLegend actions={actionsOf(registry.modules)} />
              <span className="text-helper text-slate-500 lg:ml-auto" aria-live="polite">{searching ? 'Searching…' : `${shown.length} ${shown.length === 1 ? 'role' : 'roles'} · ${total} permissions`}</span>
            </ListToolbar>
            {shown.length === 0 ? (
              <ListEmpty filtered={hasActiveFilters({ search, kind })} search={search} noun="roles" onClear={clearFilters} />
            ) : (
              <>
                <RoleMatrix
                  roles={shown}
                  modules={registry.modules}
                  titleOf={titleOf}
                  total={total}
                  isSystem={isSystem}
                  isFixed={isFixed}
                  canEdit={canEdit}
                  onView={setViewing}
                  onEdit={setEditing}
                />
                <p className="border-t border-slate-100 px-4 py-3 text-caption text-slate-500 sm:px-5">
                  Select a role name for its full permission list. Hover a cell for its exact permissions.
                </p>
              </>
            )}
          </>
        )}
      </section>
      <Modal
        isOpen={Boolean(creating)}
        onClose={() => !createBusy && setCreating(null)}
        title="Add role"
        footer={<>
          <button type="button" className="btn-secondary" disabled={createBusy} onClick={() => setCreating(null)}>Cancel</button>
          <button type="submit" form="role-form" className="btn-primary" disabled={createBusy}>{createBusy ? 'Creating…' : 'Create and choose permissions'}</button>
        </>}
      >
        {creating && (
          <form id="role-form" onSubmit={createRole} className="space-y-4">
            {createError && <Notice tone="error">{createError}</Notice>}
            <Field id="r-code" label="Role code" required hint="Cannot be changed later. Letters, digits and underscores, e.g. AREA_SUPERVISOR.">
              {(p) => <input {...p} className="input font-mono uppercase" required maxLength={30} value={creating.roleCode} onChange={(e) => setCreating({ ...creating, roleCode: e.target.value.toUpperCase() })} placeholder="AREA_SUPERVISOR" />}
            </Field>
            <Field id="r-name" label="Role name" required>
              {(p) => <input {...p} className="input" required maxLength={50} value={creating.roleName} onChange={(e) => setCreating({ ...creating, roleName: e.target.value })} />}
            </Field>
            <Field id="r-desc" label="Description">
              {(p) => <input {...p} className="input" maxLength={200} value={creating.description} onChange={(e) => setCreating({ ...creating, description: e.target.value })} />}
            </Field>
            <Notice>A role holding DSR entry permissions works only on the outlets assigned to each user. Admin-only permissions cannot be given to a custom role, and nobody can verify, post or send back a DSR they made.</Notice>
          </form>
        )}
      </Modal>
      {viewing && registry && (
        <RoleDetails
          role={viewing}
          registry={registry}
          fixed={isFixed(viewing)}
          canEdit={canEdit}
          onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null); }}
          onEditDetails={() => { setDetails({ role: viewing, roleName: viewing.roleName || '', description: viewing.description || '' }); setDetailsError(''); setViewing(null); }}
        />
      )}
      <Modal
        isOpen={Boolean(details)}
        onClose={() => !detailsBusy && setDetails(null)}
        title={details ? `Edit details · ${titleOf(details.role)}` : 'Edit details'}
        footer={<>
          <button type="button" className="btn-secondary" disabled={detailsBusy} onClick={() => setDetails(null)}>Cancel</button>
          <button type="submit" form="role-details-form" className="btn-primary" disabled={detailsBusy}>{detailsBusy ? 'Saving…' : 'Save details'}</button>
        </>}
      >
        {details && (
          <form id="role-details-form" onSubmit={saveDetails} className="space-y-4">
            {detailsError && <Notice tone="error">{detailsError}</Notice>}
            <Field id="rd-code" label="Role code" hint="Cannot be changed.">
              {(p) => <input {...p} className="input font-mono" value={details.role.roleCode} disabled />}
            </Field>
            <Field id="rd-name" label="Role name" required>
              {(p) => <input {...p} className="input" required maxLength={50} value={details.roleName} onChange={(e) => setDetails({ ...details, roleName: e.target.value })} />}
            </Field>
            <Field id="rd-desc" label="Description">
              {(p) => <input {...p} className="input" maxLength={200} value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} />}
            </Field>
          </form>
        )}
      </Modal>
      {editing && registry && (
        <RolePermissionEditor key={editing._id} role={editing} registry={registry} onClose={() => setEditing(null)} onSaved={saved} />
      )}
    </div>
  );
};

export default RolesPage;
