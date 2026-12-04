// Switches for menu entries that can be hidden from navigation while a module is not ready to be shown to users. A false flag only removes the
// menu entry: the route, its route guard, the backend API and its permission check are unchanged. Hiding a link is not access control.
// Both modules are shown: Role Master since 2026-10-27, Audit Log since 2026-12-04.
export const NAV_VISIBLE = {
  roleMaster: true,
  auditLog: true,
};
