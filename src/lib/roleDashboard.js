// Role dashboards (Outlet Maker, Corporate Checker, Viewer): which dashboard a user gets and what each card links to.
// Pure, so the destinations and permission gating are unit-tested. Every path is an existing route (App.jsx) with query parameters its
// page already reads; a destination the user may not open is returned as null and the card is then plain information.
import { MAKER_ONLY_PERMISSIONS } from './access.js';
import { dsrRecordLink } from './adminDashboard.js';

// Admin keeps its own dashboard. Otherwise the role's permissions decide (custom roles included):
//   DSR entry permissions -> maker · verify / post -> checker · anything else -> viewer (read-only).
// The two groups never meet in one non-admin role (segregation of duties is enforced by the server).
export const dashboardKind = (user, can) => {
  if (!user) return 'viewer';
  if (user.roleCode === 'ADMIN') return 'admin';
  if (MAKER_ONLY_PERMISSIONS.some((p) => can(p))) return 'maker';
  if (can('DSR_VERIFY') || can('DSR_POST')) return 'checker';
  return 'viewer';
};

const listLink = (can, status) => (can('DSR_READ') ? `/outlet/dsr?status=${status}` : null);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The maker's own DSRs by status (scoped to the outlet chosen in the header). `attention` marks counts that mean "work for you":
// only those get the amber marker; submitted and posted DSRs are information.
export const makerTiles = (kpi, can) => {
  const k = kpi || {};
  const inFlight = typeof k.checkerReviewPending === 'number' && typeof k.pendingPosting === 'number' && k.submitted > 0
    ? `${k.checkerReviewPending} in review · ${k.pendingPosting} awaiting posting`
    : 'Nothing with the checker';
  return [
    {
      key: 'sentBack',
      title: 'Sent back to you',
      value: k.sentBack,
      attention: true,
      detail: k.sentBack > 0 ? `Correct and resubmit ${k.sentBack === 1 ? 'it' : 'them'}` : 'Nothing to correct',
      to: listLink(can, 'SENT_BACK'),
      cta: 'Open sent back DSRs',
    },
    {
      key: 'saved',
      title: 'Saved drafts',
      value: k.saved,
      attention: true,
      detail: k.saved > 0 ? 'Not yet submitted' : 'No unfinished drafts',
      to: listLink(can, 'SAVED'),
      cta: 'Open saved drafts',
    },
    {
      key: 'submitted',
      title: 'With the checker',
      value: k.submitted,
      attention: false,
      detail: inFlight,
      to: listLink(can, 'SUBMITTED'),
      cta: 'Open submitted DSRs',
    },
    {
      key: 'posted',
      title: 'Posted',
      value: k.posted,
      attention: false,
      detail: 'Verified and locked',
      to: listLink(can, 'POSTED'),
      cta: 'Open posted DSRs',
    },
  ];
};

// "Missing DSR Days" for the maker: dates the outlet was expected to report but has no submitted DSR (drafts do not count).
export const missingSummary = (kpi) => {
  if (!kpi || typeof kpi.missingDays !== 'number') return null;
  if (kpi.missingDays === 0) return { tone: 'clear', text: 'Every expected business day has a submitted DSR.' };
  return { tone: 'attention', text: `${plural(kpi.missingDays, 'expected business day')} without a submitted DSR.` };
};

// Where a maker continues a DSR: its edit page when they may still change it (Saved / Sent back), otherwise the record in the DSR List.
export const makerRecordLink = (r, can) => (
  r?._id && can('DSR_UPDATE') && ['SAVED', 'SENT_BACK'].includes(r.status) ? `/outlet/dsr/${r._id}/edit` : dsrRecordLink(r)
);

// One DSR in the Verification Queue: the queue reads search / fromDate / toDate from the URL (same outlet-code + single-date filter
// the DSR List link uses), so the checker lands on the record with its Review action one click away.
export const queueRecordLink = (r) => {
  const day = String(r?.businessDate || '').slice(0, 10);
  if (!r?.outletCode || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '/checker/verification';
  return `/checker/verification?search=${encodeURIComponent(r.outletCode)}&fromDate=${day}&toDate=${day}`;
};

// Every report on the Reports page (labels and hints paraphrase the page's own tab descriptions). All need REPORT_READ.
export const allReportLinks = (can) => (can('REPORT_READ') ? [
  { tab: 'day', group: 'Sales', label: 'Day-wise register', hint: 'Every DSR by business date' },
  { tab: 'outlet', group: 'Sales', label: 'Outlet-wise revenue', hint: 'Revenue, tax and collection per outlet' },
  { tab: 'revenue-head', group: 'Sales', label: 'Revenue head-wise', hint: 'Amount and tax per revenue head' },
  { tab: 'collection', group: 'Sales', label: 'Collection mode', hint: 'Collected amount per collection mode' },
  { tab: 'missing', group: 'Workflow', label: 'Missing DSRs', hint: 'Expected dates with no submitted DSR' },
  { tab: 'checker-review', group: 'Workflow', label: 'Checker review', hint: 'Submitted DSRs waiting for the checker' },
  { tab: 'maker-correction', group: 'Workflow', label: 'Maker correction', hint: 'Sent-back DSRs waiting for the outlet' },
  { tab: 'pending-posting', group: 'Workflow', label: 'Pending posting', hint: 'Verified DSRs not yet posted' },
].map((r) => ({ ...r, to: `/reports?tab=${r.tab}` })) : []);

// A one-line reason preview for a sent-back DSR (the full text is on the record).
export const reasonPreview = (text, max = 90) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};
