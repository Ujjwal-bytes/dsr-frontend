import React, { useEffect, useMemo, useState } from 'react';
import API from '../lib/api';
import Modal from './Modal';
import PermissionGrid from './PermissionGrid';
import { Notice } from './MasterUI';
import { useNotify } from './Notifications';
import { errMsg } from '../lib/format';
import { roleLabel } from '../lib/labels';
import { SYSTEM_ROLES } from '../lib/access';
import { separationConflict, toggle, setModule, sameSelection, inRegistryOrder, unknownCodes, isLocked, lockReason, registryCount, confirmRetiredRemoval } from '../lib/rolePermissions';
import { selectionDiff } from '../lib/roleMatrix';

// Edit dialog for one role: every permission of the server registry as a switch in a module × action grid. Saves exactly the
// switched-on set; nothing is saved until "Save permissions" is pressed.
const RolePermissionEditor = ({ role, registry, onClose, onSaved }) => {
  const notify = useNotify();
  const initial = useMemo(() => role.permissions || [], [role]);
  const [selected, setSelected] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // System roles have fixed labels; a custom role is shown by its Role Master name.
  const roleTitle = SYSTEM_ROLES.includes(role.roleCode) ? roleLabel(role.roleCode) : role.roleName || role.roleCode;
  const ctx = { adminOnly: registry.adminOnly, reserved: registry.reserved || [], protectedRoles: registry.protectedRoles, roleCode: role.roleCode };
  const dirty = !sameSelection(selected, initial);
  const conflict = separationConflict(selected, registry.separation, role.roleCode, registry.protectedRoles);
  const total = registry.modules.reduce((n, m) => n + m.permissions.length, 0);
  const legacy = unknownCodes(initial, registry.modules);
  const { added, removed } = selectionDiff(initial, selected, registry.modules);

  // Browser-level protection while there are unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const requestClose = async () => {
    if (saving) return;
    if (dirty) {
      const ok = await notify.confirm({
        title: 'Discard unsaved changes?',
        message: `The permission changes for ${roleTitle} have not been saved and will be lost.`,
        confirmLabel: 'Discard changes',
        danger: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  const save = async () => {
    setError('');
    if (!dirty || saving) return;
    // Retired permissions are dropped by a save: ask first, naming them. Cancelling leaves the role (and this form) untouched.
    if (!(await confirmRetiredRemoval(notify.confirm, legacy))) return;
    setSaving(true);
    try {
      const res = await API.put(`/roles/${role._id}`, { permissions: inRegistryOrder(selected, registry.modules) });
      notify.success(`Permissions of ${roleTitle} saved.`);
      onSaved(res.data.data);
    } catch (err) {
      const details = err?.response?.data?.errors;
      setError([errMsg(err, 'Failed to save permissions'), ...(Array.isArray(details) ? details : [])].join(' · '));
    } finally {
      setSaving(false);
    }
  };

  const changeText = [added.length && `${added.length} added`, removed.length && `${removed.length} removed`].filter(Boolean).join(', ');

  return (
    <Modal
      isOpen
      onClose={requestClose}
      title={`Edit permissions · ${roleTitle}`}
      maxWidth="max-w-3xl"
      footer={(
        <>
          <span className="mr-auto text-helper text-slate-600" aria-live="polite">
            <span className="font-semibold text-slate-800">{`${registryCount(selected, registry.modules)} of ${total}`}</span> permissions selected
            {dirty && <span className="text-amber-800"> · unsaved changes{changeText ? ` (${changeText})` : ''}</span>}
          </span>
          <button type="button" className="btn-secondary" onClick={requestClose} disabled={saving}>Cancel</button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving || !dirty || Boolean(conflict)} title={conflict ? 'Maker and checker permissions cannot be combined in one role' : undefined}>{saving ? 'Saving…' : 'Save permissions'}</button>
        </>
      )}
    >
      {conflict && (
        <Notice tone="warning" title="Segregation of duties">
          DSR entry ({conflict.maker.join(', ')}) and DSR approval ({conflict.checker.join(', ')}) cannot be in the same role. Switch one side off to save.
        </Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="space-y-1 text-helper text-slate-600">
        {role.description && <p className="text-body text-slate-700">{role.description}</p>}
        <p>
          Switch on the permissions this role should have. Only what is switched on is saved; nothing is added back automatically.
          Changed switches are marked with a dot until you save. Permissions with a lock are Admin-only, or reserved (not used by any action
          yet), and cannot be given to this role.
        </p>
      </div>
      {legacy.length > 0 && (
        <Notice tone="warning">
          This role holds permission(s) that no longer exist ({legacy.join(', ')}). You will be asked to confirm before they are removed.
        </Notice>
      )}
      <PermissionGrid
        modules={registry.modules}
        selected={selected}
        initial={initial}
        editable
        roleTitle={roleTitle}
        isLocked={(code) => isLocked(code, ctx, selected)}
        lockReason={(code) => lockReason(code, ctx)}
        onToggle={(code) => setSelected((s) => toggle(s, code))}
        onModule={(m, on) => setSelected((s) => setModule(s, m, on, ctx))}
      />
    </Modal>
  );
};

export default RolePermissionEditor;
