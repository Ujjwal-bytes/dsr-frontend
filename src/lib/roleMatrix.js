// Pure helpers for the Role Master matrix and permission grid (no React, easy to test). Everything is derived from the server's
// permission registry (GET /roles/permissions) and each role's stored permission codes; nothing here grants or rewrites access. The one
// derived value is the Admin role's displayed access (effectivePermissions), which mirrors the server's role rule and is never saved.
import { titleCase } from './labels.js';
import { roleHasPermission } from './access.js';

// Presentation-only grouping of registry modules into column groups. A module the registry adds later and that is not listed here
// still appears, under "Other", so a permission can never disappear from the screen.
export const MODULE_GROUPS = [
  { key: 'DSR_WORKFLOW', label: 'DSR workflow', modules: ['DSR', 'REPORT'] },
  { key: 'MASTER_DATA', label: 'Master data', modules: ['LOCATION', 'BRAND', 'BUSINESS_AREA', 'OUTLET', 'REVENUE_HEAD', 'ITEM_MASTER', 'COLLECTION_MODE', 'CUSTOMER', 'GL', 'TAX_CODE', 'TEMPLATE'] },
  { key: 'ADMINISTRATION', label: 'Administration', modules: ['USER', 'ROLE', 'AUDIT'] },
];

export const groupModules = (modules = []) => {
  const byKey = new Map(modules.map((m) => [m.key, m]));
  const used = new Set();
  const groups = MODULE_GROUPS.map((g) => {
    const list = g.modules.filter((k) => byKey.has(k)).map((k) => { used.add(k); return byKey.get(k); });
    return { key: g.key, label: g.label, modules: list };
  });
  const rest = modules.filter((m) => !used.has(m.key));
  if (rest.length) groups.push({ key: 'OTHER', label: 'Other', modules: rest });
  return groups.filter((g) => g.modules.length);
};

// Display column of an action. The masters and User deactivate / reactivate with DELETE (nothing is ever hard-deleted) and Item Master does
// the same with its own STATUS_UPDATE, so both share one "Activate / Deactivate" column. Permission codes and server checks are unchanged;
// each cell's tooltip still shows its exact code (TEMPLATE_DELETE stays reserved and locked).
const COLUMN_OF = { STATUS_UPDATE: 'DELETE' };
export const actionColumn = (action) => COLUMN_OF[action] || action;

// Natural column order; actions the registry adds later are appended in registry order.
const ACTION_ORDER = ['READ', 'CREATE', 'UPDATE', 'DELETE', 'VERIFY', 'POST'];
export const actionsOf = (modules = []) => {
  const all = [...new Set(modules.flatMap((m) => m.permissions.map((p) => actionColumn(p.action))))];
  const known = ACTION_ORDER.filter((a) => all.includes(a));
  return [...known, ...all.filter((a) => !ACTION_ORDER.includes(a))];
};

const STATUS_NAME = 'Activate / Deactivate';
// One letter per action in the matrix cells. Letters must differ within every module's cell (abbrClashes checks it): Retry is "T" (reTry)
// because Read already holds "R" in the SAP cell. Display only: permission codes are unchanged.
const ABBR = { READ: 'R', CREATE: 'C', UPDATE: 'U', DELETE: 'A', STATUS_UPDATE: 'A', VERIFY: 'V', POST: 'P', RETRY: 'T' };
const NAMES = { DELETE: STATUS_NAME, STATUS_UPDATE: STATUS_NAME };
export const actionAbbr = (action) => ABBR[action] || String(action).charAt(0);
export const actionName = (action) => NAMES[action] || titleCase(action);
// The name with its matrix letter, for tooltips and the detail grid: "Retry (T)".
export const actionNameWithAbbr = (action) => `${actionName(action)} (${actionAbbr(action)})`;

// Modules whose cell would show the same letter for two different actions: [{ module, letter, actions }]. Empty = every cell readable.
export const abbrClashes = (modules = []) => modules.flatMap((m) => {
  const byLetter = new Map();
  for (const p of m.permissions) {
    const col = actionColumn(p.action);
    const letter = actionAbbr(p.action);
    byLetter.set(letter, [...new Set([...(byLetter.get(letter) || []), col])]);
  }
  return [...byLetter].filter(([, cols]) => cols.length > 1).map(([letter, actions]) => ({ module: m.key, letter, actions }));
});

// The permissions a role is DISPLAYED with. The Admin role passes every server check by role, except the Outlet Maker DSR entry
// permissions (authMiddleware adminBypasses; access.js roleHasPermission), whatever its stored list says. That list is fixed and predates
// newer modules such as Item Master, so Admin is shown with every registry permission it can actually use. Every other role is shown
// exactly as stored. Display only: nothing is saved, and no other role is affected.
export const effectivePermissions = (role, modules = []) => (role?.roleCode === 'ADMIN'
  ? modules.flatMap((m) => m.permissions.map((p) => p.code)).filter((code) => roleHasPermission(role, code))
  : role?.permissions || []);

// What one role holds in one module: each registry action with granted true/false, and the overall level.
export const moduleAccess = (permissions = [], module) => {
  const actions = module.permissions.map((p) => ({ action: p.action, code: p.code, granted: permissions.includes(p.code) }));
  const count = actions.filter((a) => a.granted).length;
  return { actions, count, level: count === 0 ? 'none' : count === actions.length ? 'full' : 'partial' };
};

// Screen-reader / tooltip text for a matrix cell: "Outlet Maker · DSR: Read, Create, Update granted; Verify, Post not granted".
// `letters: true` adds each action's matrix letter ("Read (R)"), for the visible tooltip; the accessible label stays plain words.
export const cellLabel = (roleTitle, module, access, { letters = false } = {}) => {
  const name = letters ? actionNameWithAbbr : actionName;
  const granted = access.actions.filter((a) => a.granted).map((a) => name(a.action));
  const missing = access.actions.filter((a) => !a.granted).map((a) => name(a.action));
  const parts = [];
  if (granted.length) parts.push(`${granted.join(', ')} granted`);
  if (missing.length) parts.push(`${missing.join(', ')} not granted`);
  return `${roleTitle} · ${module.label}: ${access.level === 'none' ? 'no access' : parts.join('; ')}`;
};

// What a save would change, in registry order (retired codes the role still holds are reported separately by unknownCodes).
export const selectionDiff = (initial = [], selected = [], modules = []) => {
  const order = modules.flatMap((m) => m.permissions.map((p) => p.code));
  return {
    added: order.filter((c) => selected.includes(c) && !initial.includes(c)),
    removed: order.filter((c) => initial.includes(c) && !selected.includes(c)),
  };
};

// Module checkbox state in the editor: all / some / none of the module's permissions selected.
export const moduleState = (selected, module) => {
  const n = module.permissions.filter((p) => selected.includes(p.code)).length;
  return n === 0 ? 'none' : n === module.permissions.length ? 'all' : 'some';
};

// System roles first in their shipped order, then custom roles by name. Filtering by kind is presentation only.
export const sortRoles = (roles = [], systemRoles = []) => [...roles].sort((a, b) => {
  const ia = systemRoles.indexOf(a.roleCode);
  const ib = systemRoles.indexOf(b.roleCode);
  if (ia !== -1 || ib !== -1) return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib);
  return String(a.roleName || a.roleCode).localeCompare(String(b.roleName || b.roleCode));
});

export const filterRolesByKind = (roles = [], kind, systemRoles = []) => {
  if (kind === 'system') return roles.filter((r) => systemRoles.includes(r.roleCode));
  if (kind === 'custom') return roles.filter((r) => !systemRoles.includes(r.roleCode));
  return roles;
};
