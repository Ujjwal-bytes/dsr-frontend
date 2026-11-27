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

// Who can add or replace the Credit Card / Collection slips of a POSTED DSR: DSR_CREATE, DSR_UPDATE or DSR_VERIFY (P17), plus DSR_READ
// (the server checks the same: routes/attachmentRoutes.js, attachmentController). Admin passes through DSR_VERIFY.
export const canEditPostedSlips = (can) => can('DSR_READ') && (can('DSR_CREATE') || can('DSR_UPDATE') || can('DSR_VERIFY'));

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

// The outlets of a lookup list the user may actually query (a report for any other outlet is refused with 403).
export const outletsInScope = (user, outlets = []) => {
  const ids = accessibleOutletIds(user);
  return ids === null ? outlets : outlets.filter((o) => ids.includes(String(o._id)));
};
