// Permissions that belong to the Outlet Maker workflow (DSR entry, save, edit, submit / resubmit).
// ADMIN is a separate business role: it passes every other permission check but never holds these.
// The server enforces the same rule (backend/src/middleware/authMiddleware.js); this file only keeps the UI consistent.
export const MAKER_ONLY_PERMISSIONS = ['DSR_CREATE', 'DSR_UPDATE'];

// The roles the application ships with (backend/src/config/permissions.js SYSTEM_ROLES). Any other role code is a custom role.
export const SYSTEM_ROLES = ['ADMIN', 'OUTLET_MAKER', 'CORPORATE_CHECKER', 'VIEWER'];

// Mirrors backend isOutletScoped: the Outlet Maker, or a CUSTOM role holding a maker permission, sees its assigned outlets only.
// `role` is { roleCode, permissions } (a Role Master record, or the logged-in user, whose permissions come from the role).
export const isOutletScopedRole = (role) => Boolean(role) && (role.roleCode === 'OUTLET_MAKER'
  || (!SYSTEM_ROLES.includes(role.roleCode) && MAKER_ONLY_PERMISSIONS.some((p) => (role.permissions || []).includes(p))));

// Who can work in the Verification Queue: it lists and opens DSRs (DSR_READ) for a reviewer whose actions are Send back (DSR_VERIFY) and
// Verify & Post (DSR_POST), each on its own permission (the server checks the same ones). `can` is AuthContext.hasPermission.
export const canUseVerificationQueue = (can) => can('DSR_READ') && (can('DSR_VERIFY') || can('DSR_POST'));

export const roleHasPermission = (user, permissionCode) => {
  if (!user) return false;
  if (user.roleCode === 'ADMIN') return !MAKER_ONLY_PERMISSIONS.includes(permissionCode);
  return Array.isArray(user.permissions) && user.permissions.includes(permissionCode);
};

// Mirrors the server READ scope (backend/src/utils/access.js accessibleOutletIds). null = every outlet.
//  Admin: all · Outlet Maker: assigned only (none = nothing) · Checker / Viewer: assigned list when configured, otherwise all.
export const accessibleOutletIds = (user) => {
  if (!user) return [];
  if (user.roleCode === 'ADMIN') return null;
  const assigned = (user.outletAccess || []).map((o) => String(o._id || o));
  if (isOutletScopedRole(user)) return assigned;
  return assigned.length ? assigned : null;
};

// Who can add a supporting document to a DSR after it was submitted (SUBMITTED, LOCKED, PARTIALLY_POSTED or POSTED, any time): with DSR_READ, a checker (DSR_VERIFY, which
// Admin passes) who can see the outlet, or a maker whose outlets include it. The server checks the same (attachmentController addDocumentAfterSubmit).
export const canAddDocuments = (user, record) => {
  if (!['SUBMITTED', 'LOCKED', 'PARTIALLY_POSTED', 'POSTED'].includes(record?.status) || !roleHasPermission(user, 'DSR_READ')) return false;
  const outletId = String(record.outletId?._id || record.outletId);
  const visible = accessibleOutletIds(user);
  const asChecker = roleHasPermission(user, 'DSR_VERIFY') && (visible === null || visible.includes(outletId));
  const asMaker = MAKER_ONLY_PERMISSIONS.some((p) => roleHasPermission(user, p)) && (user.outletAccess || []).some((o) => String(o._id || o) === outletId);
  return asChecker || asMaker;
};

// The outlets of a lookup list the user may actually query (a report for any other outlet is refused with 403).
export const outletsInScope = (user, outlets = []) => {
  const ids = accessibleOutletIds(user);
  return ids === null ? outlets : outlets.filter((o) => ids.includes(String(o._id)));
};
