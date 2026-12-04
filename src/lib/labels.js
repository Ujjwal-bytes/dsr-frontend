// Presentation-only labels. Stored values (role codes, permission codes, audit actions, entity names) are never
// changed; these helpers only turn them into readable text. ACTION_LABELS and ENTITY_LABELS are also kept in backend/src/config/auditLabels.js
// (used by the Audit Log export); backend/src/tests/auditLogView.test.js keeps the two lists equal.

const ACRONYMS = new Set(['DSR', 'GL', 'ID', 'CSV', 'URL', 'SAP', 'UPI']);

// "REPORT_EXPORTED" -> "Report Exported", "DSR_POSTED" -> "DSR Posted", "tax-codes" -> "Tax Codes"
export const titleCase = (value) => {
  if (value === null || value === undefined || value === '') return '';
  return String(value)
    .replace(/[_\-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
};

export const ROLE_LABELS = {
  ADMIN: 'Admin',
  OUTLET_MAKER: 'Outlet Maker',
  CORPORATE_CHECKER: 'Corporate Checker',
  VIEWER: 'Viewer',
};
export const roleLabel = (code) => ROLE_LABELS[code] || titleCase(code) || '—';

// Permission codes are RESOURCE_ACTION (REPORT_READ, DSR_VERIFY, TAX_CODE_CREATE ...)
export const permissionLabel = (code) => titleCase(code);

// Order permissions by resource, then by a natural action order, so chips read predictably.
const ACTION_ORDER = ['READ', 'CREATE', 'UPDATE', 'DELETE', 'VERIFY', 'POST'];
export const sortPermissions = (codes = []) =>
  [...codes].sort((a, b) => {
    const [ra, aa] = [a.slice(0, a.lastIndexOf('_')), a.slice(a.lastIndexOf('_') + 1)];
    const [rb, ab] = [b.slice(0, b.lastIndexOf('_')), b.slice(b.lastIndexOf('_') + 1)];
    if (ra !== rb) return ra.localeCompare(rb);
    return ACTION_ORDER.indexOf(aa) - ACTION_ORDER.indexOf(ab);
  });

export const ACTION_LABELS = {
  LOGIN: 'Login',
  REPORT_EXPORTED: 'Report Exported',
  AUDIT_EXPORTED: 'Audit Log Exported',
  DSR_CREATED: 'DSR Created',
  DSR_UPDATED: 'DSR Updated',
  DSR_SUBMITTED: 'DSR Submitted',
  DSR_RESUBMITTED: 'DSR Resubmitted',
  DSR_SENT_BACK: 'DSR Sent Back',
  DSR_VERIFIED: 'DSR Verified',
  DSR_POSTED: 'DSR Posted',
  DSR_SELF_APPROVAL_DENIED: 'Own DSR Approval Refused',
  POSTED_ATTACHMENT_UPDATED: 'Posted Slip Updated',
  ATTACHMENT_ADDED_AFTER_SUBMIT: 'Document Added After Submit',
  ATTACHMENT_UPLOADED: 'Document Uploaded',
  ATTACHMENT_REPLACED: 'Document Replaced',
  ATTACHMENT_DELETED: 'Document Deleted',
  MASTER_CREATED: 'Master Created',
  MASTER_UPDATED: 'Master Updated',
  MASTER_DEACTIVATED: 'Master Deactivated',
  MASTER_REACTIVATED: 'Master Reactivated',
  MASTER_DEACTIVATION_BLOCKED: 'Deactivation Refused',
  ROLE_PERMISSIONS_UPDATED: 'Role Permissions Updated',
};
export const actionLabel = (code) => ACTION_LABELS[code] || titleCase(code) || '—';

// Coarse tone for audit actions: green = completion, amber = send back, neutral otherwise.
export const actionTone = (code = '') => {
  if (code === 'DSR_POSTED' || code === 'DSR_VERIFIED') return 'success';
  if (code === 'DSR_SENT_BACK' || code === 'DSR_SELF_APPROVAL_DENIED' || code === 'MASTER_DEACTIVATION_BLOCKED') return 'warning';
  if (code.endsWith('DEACTIVATED')) return 'danger';
  return 'neutral';
};

export const ENTITY_LABELS = {
  USER: 'User',
  ROLE: 'Role',
  DSR_RECORD: 'DSR',
  ATTACHMENT: 'Document',
  TEMPLATE: 'Template',
  OUTLET: 'Outlet',
  REPORT: 'Report',
  AUDIT_LOG: 'Audit Log',
  locations: 'Location',
  brands: 'Brand',
  'business-areas': 'Business Area',
  'gl-masters': 'GL Account',
  'tax-codes': 'Tax Code',
  items: 'Item',
  'item-masters': 'Item',
  'collection-modes': 'Collection Mode',
  customers: 'Customer',
  'adjustment-mappings': 'Excess / Short and Rounding Off mapping',
  'revenue-heads': 'Revenue Head',
  outlets: 'Outlet',
};
export const entityLabel = (code) => ENTITY_LABELS[code] || titleCase(code) || '—';

export const orDash = (v) => (v === null || v === undefined || v === '' || Number.isNaN(v) ? '—' : v);

// "[O1BUTT] NF H2 FC BUTTERFLY" - and "[O27BFI · WBS] name" when the WBS is set. An Outlet Code can be shared by several
// outlets; the WBS is what tells them apart (the outlet's _id is always what is sent to the server).
export const PROVISIONAL_TEXT = 'PROVISIONAL LOCATION';
export const PROVISIONAL_HINT = 'The location of this outlet is a temporary development value, not a confirmed business mapping.';

export const outletLabel = (o) => {
  if (!o) return '';
  const code = o.outletCode || '';
  const base = `[${code}${o.wbs ? ` · ${o.wbs}` : ''}] ${o.outletName || ''}`.trim();
  const withLocation = o.provisionalLocation === true ? `${base} · ${PROVISIONAL_TEXT}` : base;
  return o.retired === true ? `${withLocation} · OUTLET RETIRED` : withLocation;
};

// The outlet of a DSR: the live outlet when it still exists, otherwise the identity stored on the DSR (outlet retired / master replaced).
export const dsrOutlet = (r) => {
  if (!r) return null;
  if (r.outletId && r.outletId.outletCode) return r.outletId;
  const s = r.outletSnapshot || {};
  return { outletCode: s.outletCode || r.outletCode, wbs: s.wbs ?? r.outletWbs ?? '', outletName: s.outletName || '', provisionalLocation: s.provisionalLocation === true, retired: true };
};
