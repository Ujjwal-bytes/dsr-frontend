// Admin Dashboard: what each card and row links to (pure, so the destinations and permission gating are unit-tested).
// Every path is an existing route (App.jsx) with query parameters its page already reads:
//   /checker/verification · /reports?tab=<REPORTS key> · /outlet/dsr?status= | ?search=&fromDate=&toDate=
// A destination the user may not open is returned as null, and the card is then shown as plain information (not clickable).
import { canUseVerificationQueue } from './access.js';

export const isAdminDashboardUser = (user) => user?.roleCode === 'ADMIN';

// "21 Sep – 20 Oct 2026", "1 – 20 Oct 2026", "20 Oct 2026"; the year (and month) are written once when shared. Dates are business dates
// (YYYY-MM-DD or ISO at UTC midnight), so they are read in UTC.
export const compactRange = (from, to) => {
  const parse = (v) => { const d = v ? new Date(String(v).length === 10 ? `${v}T00:00:00Z` : v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
  const a = parse(from); const b = parse(to);
  if (!a || !b) return '';
  // Fixed abbreviations: locale data differs between runtimes (e.g. "Sep" vs "Sept").
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayMonth = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  const full = (d) => `${dayMonth(d)} ${d.getUTCFullYear()}`;
  if (a.getTime() === b.getTime()) return full(a);
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  const start = sameYear && a.getUTCMonth() === b.getUTCMonth() ? String(a.getUTCDate()) : sameYear ? dayMonth(a) : full(a);
  return `${start} – ${full(b)}`;
};

// The short data-quality notice under Missing DSR Days (null when every outlet has an opening date).
export const openingDateNotice = (count) => (count > 0
  ? { title: `${count.toLocaleString('en-IN')} ${count === 1 ? 'outlet needs an opening date' : 'outlets need opening dates'}`, note: 'Missing opening dates may affect accuracy.' }
  : null);

const reportLink = (can, tab) => (can('REPORT_READ') ? `/reports?tab=${tab}` : null);

// The four separate workflow metrics (same KPI fields and meanings as the reports; nothing is recomputed here).
// `can` is AuthContext.hasPermission.
export const actionTiles = (kpi, can) => {
  const k = kpi || {};
  const oldest = (days) => (days > 0 ? `Oldest ${days} day${days === 1 ? '' : 's'}` : 'Oldest today');
  return [
    {
      key: 'checkerReviewPending',
      title: 'Checker Review Pending',
      value: k.checkerReviewPending,
      detail: k.checkerReviewPending > 0 ? oldest(k.checkerReviewOldestDays) : 'Nothing waiting for review',
      to: canUseVerificationQueue(can) ? '/checker/verification' : reportLink(can, 'checker-review'),
      cta: canUseVerificationQueue(can) ? 'Open verification queue' : 'Open report',
    },
    {
      key: 'pendingPosting',
      title: 'Pending Posting',
      value: k.pendingPosting,
      detail: k.pendingPosting > 0 ? oldest(k.pendingPostingOldestDays) : 'Nothing waiting to be posted',
      to: reportLink(can, 'pending-posting'),
      cta: 'Open report',
    },
    {
      key: 'makerCorrectionPending',
      title: 'Maker Correction Pending',
      value: k.makerCorrectionPending,
      detail: k.makerCorrectionPending > 0 ? oldest(k.makerCorrectionOldestDays) : 'No DSR sent back',
      to: reportLink(can, 'maker-correction'),
      cta: 'Open report',
    },
    {
      key: 'missingDays',
      title: 'Missing DSR Days',
      value: k.missingDays,
      detail: k.missingDays > 0 ? `${k.missingOutlets} outlet${k.missingOutlets === 1 ? '' : 's'} affected` : 'Every expected day reported',
      to: reportLink(can, 'missing'),
      cta: 'Open report',
    },
  ];
};

// All-time DSR counts by status; each opens the DSR List filtered to that status (DSRList reads ?status=).
export const statusRows = (kpi, can) => {
  const k = kpi || {};
  const to = (status) => (can('DSR_READ') ? `/outlet/dsr?status=${status}` : null);
  return [
    { key: 'SAVED', label: 'Saved drafts', value: k.saved, to: to('SAVED') },
    { key: 'SUBMITTED', label: 'Submitted', value: k.submitted, to: to('SUBMITTED') },
    { key: 'LOCKED', label: 'Locked for SAP', value: k.locked, to: to('LOCKED') },
    { key: 'PARTIALLY_POSTED', label: 'Partially posted', value: k.partiallyPosted, to: to('PARTIALLY_POSTED') },
    { key: 'SENT_BACK', label: 'Sent back', value: k.sentBack, to: to('SENT_BACK') },
    { key: 'POSTED', label: 'Posted', value: k.posted, to: to('POSTED') },
  ];
};

export const totalDsrs = (kpi) => (kpi ? (kpi.saved || 0) + (kpi.submitted || 0) + (kpi.locked || 0) + (kpi.partiallyPosted || 0) + (kpi.sentBack || 0) + (kpi.posted || 0) : 0);

// Each status row's share of the all-time total, for the distribution bar: exact fraction for the width, whole percent for display
// (largest-remainder rounding, so the shown percentages always add up to 100).
export const withShares = (rows) => {
  const total = rows.reduce((s, r) => s + (Number(r.value) || 0), 0);
  const out = rows.map((r) => {
    const fraction = total > 0 ? (Number(r.value) || 0) / total : 0;
    return { ...r, fraction, percent: Math.floor(fraction * 100) };
  });
  if (total > 0) {
    let left = 100 - out.reduce((s, r) => s + r.percent, 0);
    [...out].sort((a, b) => (b.fraction * 100 - b.percent) - (a.fraction * 100 - a.percent)).forEach((r) => {
      if (left > 0 && r.fraction * 100 > r.percent) { r.percent += 1; left -= 1; }
    });
  }
  return out;
};

// A workflow metric's state: 'pending' (> 0), 'clear' (exactly 0) or 'unknown' (not loaded / failed, never shown as all clear).
export const tileState = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'unknown';
  return value > 0 ? 'pending' : 'clear';
};

// Waiting time of a DSR in its current workflow stage, from the server's workflow snapshot: "Day 2 · 49.5 h".
export const waitingLabel = (workflow) => {
  if (!workflow || workflow.calendarDays === null || workflow.calendarDays === undefined) return '';
  const hours = workflow.elapsedHours === null || workflow.elapsedHours === undefined ? '' : ` · ${workflow.elapsedHours} h`;
  return `Day ${workflow.calendarDays}${hours}`;
};

// The review list is "status SUBMITTED", which holds two workflow stages: waiting for the checker, and verified but not yet posted.
// The stage comes from the server's workflow snapshot (verifiedAt), never inferred from the status alone.
const STAGE_TAGS = { CHECKER_REVIEW: 'Checker review', PENDING_POSTING: 'Pending posting', MAKER_CORRECTION: 'Maker correction' };
export const stageTag = (workflow) => (workflow?.stage ? { stage: workflow.stage, label: STAGE_TAGS[workflow.stage] || workflow.label || '' } : null);

// One DSR in the DSR List: the same outlet-code + single-business-date filter the Missing DSR Days report uses.
export const dsrRecordLink = (r) => {
  const day = String(r?.businessDate || '').slice(0, 10);
  if (!r?.outletCode || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '/outlet/dsr';
  return `/outlet/dsr?search=${encodeURIComponent(r.outletCode)}&fromDate=${day}&toDate=${day}`;
};

// Financial breakdowns that used to sit on the dashboard as top-5 cards; the full versions live on the Reports page.
// `hint` paraphrases the Reports page's own description of each tab.
export const reportLinks = (can) => (can('REPORT_READ') ? [
  { tab: 'day', label: 'Day-wise register', hint: 'Every DSR by business date' },
  { tab: 'outlet', label: 'Outlet-wise revenue', hint: 'Revenue, tax and collection per outlet' },
  { tab: 'revenue-head', label: 'Revenue head-wise', hint: 'Amount and tax per revenue head' },
  { tab: 'collection', label: 'Collection mode', hint: 'Collected amount per collection mode' },
].map((r) => ({ ...r, to: `/reports?tab=${r.tab}` })) : []);
