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
  SYSTEM: 'System', // automatic actions (the SAP worker)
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
  MASTER_EXPORTED: 'Master Exported',
  DSR_CREATED: 'DSR Created',
  DSR_UPDATED: 'DSR Updated',
  DSR_SUBMITTED: 'DSR Submitted',
  DSR_RESUBMITTED: 'DSR Resubmitted',
  DSR_SENT_BACK: 'DSR Sent Back',
  DSR_VERIFIED: 'DSR Verified',
  DSR_POSTED: 'DSR Posted',
  DSR_SELF_APPROVAL_DENIED: 'Own DSR Approval Refused',
  DSR_LOCKED: 'DSR Locked',
  DSR_UNLOCKED: 'DSR Unlocked',
  SAP_REVENUE_POSTED: 'SAP Revenue Posted',
  SAP_COLLECTION_POSTED: 'SAP Collection Posted',
  SAP_REVENUE_FAILED: 'SAP Revenue Posting Failed',
  SAP_COLLECTION_FAILED: 'SAP Collection Posting Failed',
  SAP_REVENUE_NEEDS_CHECK: 'SAP Revenue Needs Check',
  SAP_COLLECTION_NEEDS_CHECK: 'SAP Collection Needs Check',
  NO_DSR_DECLARED: 'No DSR Declared',
  NO_DSR_SUBMITTED: 'No DSR Submitted',
  NO_DSR_SENT_BACK: 'No DSR Sent Back',
  NO_DSR_APPROVED: 'No DSR Approved',
  NO_DSR_DISCARDED: 'No DSR Discarded',
  DSR_TOTALS_RECALCULATED: 'DSR Totals Recalculated',
  POSTED_ATTACHMENT_UPDATED: 'Posted Slip Updated',
  ATTACHMENT_ADDED_AFTER_SUBMIT: 'Document Added After Submit',
  ATTACHMENT_UPLOADED: 'Document Uploaded',
  ATTACHMENT_REPLACED: 'Document Replaced',
  ATTACHMENT_DELETED: 'Document Deleted',
  DOCUMENT_DELETED: 'Document Deleted by Checker',
  MASTER_CREATED: 'Master Created',
  MASTER_UPDATED: 'Master Updated',
  MASTER_DEACTIVATED: 'Master Deactivated',
  MASTER_REACTIVATED: 'Master Reactivated',
  MASTER_DEACTIVATION_BLOCKED: 'Deactivation Refused',
  ROLE_PERMISSIONS_UPDATED: 'Role Permissions Updated',
  SAP_SENT: 'Sent to SAP',
  SAP_FAILED: 'SAP Posting Failed',
  SAP_RETRIED: 'SAP Posting Retried',
  SAP_NEEDS_CHECK: 'SAP Posting Needs Check',
  SAP_MARKED_SENT: 'SAP Posting Marked as Sent',
  SAP_PAUSED: 'SAP Sending Paused',
  SAP_RESUMED: 'SAP Sending Resumed',
};
export const actionLabel = (code) => ACTION_LABELS[code] || titleCase(code) || '—';

// Coarse tone for audit actions: green = completion, amber = send back, neutral otherwise.
export const actionTone = (code = '') => {
  if (code === 'DSR_POSTED' || code === 'DSR_VERIFIED' || code === 'SAP_SENT' || code === 'NO_DSR_APPROVED' || code === 'SAP_REVENUE_POSTED' || code === 'SAP_COLLECTION_POSTED') return 'success';
  if (code === 'SAP_FAILED' || code === 'SAP_PAUSED' || code === 'SAP_REVENUE_FAILED' || code === 'SAP_COLLECTION_FAILED') return 'danger';
  if (code === 'SAP_NEEDS_CHECK' || code === 'SAP_REVENUE_NEEDS_CHECK' || code === 'SAP_COLLECTION_NEEDS_CHECK') return 'warning';
  if (code === 'DSR_SENT_BACK' || code === 'NO_DSR_SENT_BACK' || code === 'DSR_SELF_APPROVAL_DENIED' || code === 'MASTER_DEACTIVATION_BLOCKED') return 'warning';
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
