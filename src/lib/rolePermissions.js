// Pure helpers for the Role Master permission editor (no React, easy to test). A selection is a plain array of permission codes;
// the codes themselves always come from the server's registry and are never rewritten here.

// Which permissions of a module can be ticked for a role: Admin-only capabilities and reserved (not yet used) permissions cannot be newly
// given to a non-Admin role. One a role already holds stays switchable, so it can be removed.
export const isLocked = (code, { adminOnly = [], reserved = [], roleCode, protectedRoles = [] }, selected) =>
  protectedRoles.includes(roleCode) || ((adminOnly.includes(code) || reserved.includes(code)) && !selected.includes(code));

// Why a locked permission cannot be switched on (tooltip / accessible label).
export const lockReason = (code, { reserved = [] } = {}) => (reserved.includes(code) ? 'Reserved' : 'Admin-only');

// Segregation of duties (server: config/permissions.js): a non-Admin role may hold DSR entry OR DSR approval permissions, not both.
// Returns { maker: [...], checker: [...] } when the selection combines them, otherwise null.
export const separationConflict = (selected, { maker = ['DSR_CREATE', 'DSR_UPDATE'], checker = ['DSR_VERIFY', 'DSR_POST'] } = {}, roleCode, protectedRoles = []) => {
  if (protectedRoles.includes(roleCode)) return null;
  const m = maker.filter((c) => selected.includes(c));
  const k = checker.filter((c) => selected.includes(c));
  return m.length && k.length ? { maker: m, checker: k } : null;
};

export const toggle = (selected, code) => (selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code]);

// Select every selectable permission of a module (locked ones stay as they are) / clear the module.
export const setModule = (selected, module, on, ctx) => {
  const codes = module.permissions.map((p) => p.code);
  const rest = selected.filter((c) => !codes.includes(c));
  if (!on) return rest;
  const keep = codes.filter((c) => selected.includes(c) || !isLocked(c, ctx, selected));
  return [...rest, ...keep];
};

export const sameSelection = (a, b) => a.length === b.length && a.every((c) => b.includes(c));

export const countIn = (selected, module) => module.permissions.filter((p) => selected.includes(p.code)).length;

// Registry order, so what is sent to the server is deterministic.
export const inRegistryOrder = (selected, modules) => modules.flatMap((m) => m.permissions.map((p) => p.code)).filter((c) => selected.includes(c));

// Codes the role holds that the registry does not know (e.g. retired permissions). They are shown so nothing disappears silently.
export const unknownCodes = (selected, modules) => {
  const known = new Set(modules.flatMap((m) => m.permissions.map((p) => p.code)));
  return selected.filter((c) => !known.has(c));
};

// How many of the selected permissions are real, currently supported ones (retired codes a role may still hold are not counted,
// so the number always equals the ticked checkboxes).
export const registryCount = (selected, modules) => inRegistryOrder(selected, modules).length;

// Saving drops every retired code (the server accepts only registry permissions). The Admin must confirm, seeing the exact codes.
export const retiredRemovalMessage = (dropped) =>
  `This role still holds retired permission(s) that no longer exist: ${dropped.join(', ')}. Saving will permanently remove ${dropped.length === 1 ? 'it' : 'them'} from the role. Cancel to keep the role unchanged.`;

// Resolves true when nothing would be dropped or the Admin confirmed; false (nothing is saved) when they cancelled.
export const confirmRetiredRemoval = async (confirm, dropped) => {
  if (!dropped.length) return true;
  return Boolean(await confirm({
    title: 'Remove retired permissions?',
    message: retiredRemovalMessage(dropped),
    confirmLabel: `Remove ${dropped.join(', ')} and save`,
    cancelLabel: 'Go back, do not save',
    danger: true,
  }));
};
