// TEMPORARY: modules hidden from navigation until they are ready to be shown to users. This only removes the menu entries:
// the routes (/admin/roles, /admin/audit), their admin route guards, the backend APIs and permission checks, and audit logging are unchanged.
// Hiding a link is not access control. Set a flag back to true to show the entry again.
export const NAV_VISIBLE = {
  roleMaster: true,
  auditLog: false,
};
