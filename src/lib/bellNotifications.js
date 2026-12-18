// Header bell (components/NotificationBell.jsx; data from GET /api/notifications, backend/src/services/notifications.js). Pure, so who gets a
// bell and where every item / "View all" leads are unit-tested. Every destination is an existing route with query parameters its page reads.
import { MAKER_ONLY_PERMISSIONS, canUseVerificationQueue } from './access.js';

// Mirrors backend bellKind. `can` is AuthContext.hasPermission. null = no bell (Viewer, read-only custom roles).
export const bellKind = (user, can) => {
  if (!user) return null;
  if (user.roleCode === 'ADMIN') return can('SAP_READ') ? 'admin' : null;
  if (MAKER_ONLY_PERMISSIONS.some((p) => can(p)) && can('DSR_READ')) return 'maker';
  if (canUseVerificationQueue(can)) return 'checker';
  return null;
};

// The badge: RED items only, hidden at 0 (or before the first load).
export const bellBadge = (redCount) => (typeof redCount === 'number' && redCount > 0 ? (redCount > 99 ? '99+' : String(redCount)) : null);

export const ageText = (days) => {
  if (typeof days !== 'number') return '';
  if (days <= 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
};

// MISSING: a day with no DSR and no No DSR declaration (the maker's "missing" group). A declaration (recordType NO_DSR) reads "No DSR · <state>".
const STATUS_TEXT = { SENT_BACK: 'Sent back', SAVED: 'Saved', SUBMITTED: 'Submitted', LOCKED: 'Locked, not posted', PARTIALLY_POSTED: 'Partially posted', MISSING: 'Missing', FAILED: 'Failed', NEEDS_CHECK: 'Needs check', PAUSED: 'Paused' };
export const itemStatus = (item = {}) => {
  if (item.recordType === 'NO_DSR') return `No DSR · ${STATUS_TEXT[item.status] || item.status}`;
  const code = item.sapStatus || item.status;
  if (code === 'SUBMITTED' && item.verified) return 'Verified, not posted';
  const text = STATUS_TEXT[code] || code || '';
  // A DSR posted part by part: the part(s) in that SAP status ("Failed · Revenue").
  return Array.isArray(item.parts) && item.parts.length ? `${text} · ${item.parts.join(', ')}` : text;
};

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
const dayRange = (day) => ({ fromDate: day, toDate: day });

// Where an item leads, or null (then it is plain information). `switchTo`: the outlet to choose in the header first (a new DSR is made for
// the outlet selected there).
export const itemTarget = (groupKey, item, can) => {
  switch (groupKey) {
    case 'sentBack':
    case 'saved':
      if (can('DSR_UPDATE')) return { to: `/outlet/dsr/${item.id}/edit` };
      return can('DSR_READ') ? { to: `/outlet/dsr?${qs({ search: item.outletCode, ...dayRange(item.businessDate) })}` } : null;
    case 'missing':
      return can('DSR_CREATE') ? { to: `/outlet/dsr/new?date=${item.businessDate}`, switchTo: item.outletId } : null;
    case 'submitted':
      return { to: `/checker/verification?${qs({ search: item.outletCode, ...dayRange(item.businessDate), open: item.id })}` };
    case 'sapFailed':
    case 'sapNeedsCheck':
      return { to: `/admin/sap-postings?${qs({ status: item.sapStatus, open: item.id })}` };
    case 'sapPaused':
      return { to: '/admin/sap-postings' };
    default:
      return null;
  }
};

// "View all": the filtered list page for the whole group, or null.
export const viewAllTarget = (group, can) => {
  const r = group.range || {};
  switch (group.key) {
    case 'sentBack': return `/outlet/dsr?${qs({ status: 'SENT_BACK', fromDate: r.from, toDate: r.to })}`;
    case 'saved': return `/outlet/dsr?${qs({ status: 'SAVED', fromDate: r.from, toDate: r.to })}`;
    case 'missing': return can('REPORT_READ') ? `/reports?${qs({ tab: 'missing', fromDate: r.from, toDate: r.to })}` : null;
    case 'submitted': return `/checker/verification?${qs({ fromDate: r.from, toDate: r.to })}`;
    case 'sapFailed': return '/admin/sap-postings?status=FAILED';
    case 'sapNeedsCheck': return '/admin/sap-postings?status=NEEDS_CHECK';
    default: return null;
  }
};

export const bellLabel = (redCount) => (redCount > 0 ? `Notifications: ${redCount} need${redCount === 1 ? 's' : ''} your action` : 'Notifications');

const PANEL_EDGE = 8; // px kept clear of the screen edges
const PANEL_W = 384; // 24rem: the desktop width
const SM = 640; // Tailwind's sm breakpoint

// Where the panel goes (position: fixed, so no parent can clip it). Phones (< 640px): full width under the header with 8px margins.
// Wider: under the bell, right-aligned to it, but clamped so it never leaves the screen (max width = viewport - 16px).
export const panelPlacement = (vw, vh, bell, headerBottom) => {
  if (vw < SM) {
    const top = Math.round(headerBottom + PANEL_EDGE / 2);
    return { mobile: true, top, left: PANEL_EDGE, width: vw - 2 * PANEL_EDGE, maxHeight: Math.max(160, Math.min(vh * 0.7, vh - top - PANEL_EDGE)) };
  }
  const width = Math.min(PANEL_W, vw - 2 * PANEL_EDGE);
  const left = Math.min(Math.max(bell.right - width, PANEL_EDGE), vw - PANEL_EDGE - width);
  const top = Math.round(bell.bottom + PANEL_EDGE);
  return { mobile: false, top, left, width, maxHeight: Math.max(160, Math.min(vh * 0.7, 576, vh - top - PANEL_EDGE)) };
};
