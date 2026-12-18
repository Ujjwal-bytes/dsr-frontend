import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ChevronDown, Download, AlertTriangle, SlidersHorizontal, X, Info } from 'lucide-react';
import DatePrompt from '../../components/DatePrompt';
import API from '../../lib/api';
import { useNotify } from '../../components/Notifications';
import { useAuth } from '../../context/AuthContext';
import StatusBadge from '../../components/StatusBadge';
import ProvisionalBadge from '../../components/ProvisionalBadge';
import { EmptyState, LoadingState, ErrorState } from '../../components/ui';
import SortHeader, { ariaSort } from '../../components/SortHeader';
import MultiSelect from '../../components/MultiSelect';
import { downloadFile } from '../../lib/download';
import { num, fmtDate, fmtDateTime, errMsg } from '../../lib/format';
import { outletsInScope } from '../../lib/access';
import { dateRangeError } from '../../lib/dsrFilters';
import {
  REPORT_GROUPS, EMPTY_FILTERS, ALL_STATUSES, SHORTCUT_FILTERS, parseReportQuery, activeFiltersFor, reportSearch, sameFilters, secondaryCount,
  duplicateNames, outletDisplay, reasonSummary, needsDate,
} from '../../lib/reportsView';
import { DATE_REQUIRED_MESSAGE, NO_RECORDS_FOR_DATE } from '../../lib/dateGate';
import { revenueDocumentReferences } from '../../lib/dsrEntry';
import { NoDsrTag } from '../../components/NoDsrView';
import { isNoDsr } from '../../lib/noDsr';
import { ADJUSTMENT_BOX } from '../../config/adjustmentBox';

// Day-wise rows that are not DSRs: a Missing outlet day (no record at all) or a No DSR declaration. Neither has amounts or counts in a total.
const notDsr = (r) => r.missing === true || isNoDsr(r);

// ---- Report registry ------------------------------------------------------------------------------------------------------------------
// `cell(row, view)` renders a column; `view` resolves outlet and business-area display names. Columns, data and the API are unchanged:
// only the on-screen presentation of identifiers is simplified (exports keep every code column).

const Outlet = ({ o, view, inactive = false }) => {
  const { name, code } = view.outlet(o);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-medium text-slate-900" title={code || undefined}>{name}</span>
      {o?.retired === true && <span className="text-caption text-slate-500">retired</span>}
      {inactive && <span className="text-caption text-slate-500">inactive</span>}
      <ProvisionalBadge outlet={o} />
    </span>
  );
};

const amountCols = [
  { header: 'Net Revenue', align: 'right', cell: (r) => num(r.netRevenue) },
  { header: 'Tax', align: 'right', cell: (r) => num(r.totalTax) },
  { header: 'Gross Revenue', align: 'right', strong: true, cell: (r) => num(r.grossRevenue) },
  { header: 'Collection', align: 'right', cell: (r) => num(r.totalCollection) },
  {
    header: 'Excess / Short', align: 'right',
    cell: (r) => <span className={r.excessShort < 0 ? 'text-rose-700' : r.excessShort > 0 ? 'text-primary-700' : ''}>{num(r.excessShort)}</span>,
  },
  // Manually entered adjustments, by name (rule 2026-12-18; the server reads a DSR saved before the four fields from its signed values): shown beside the
  // totals, never part of them.
  ...ADJUSTMENT_BOX.fields.filter((f) => f.kind === 'manual').map((f) => ({ header: f.label, align: 'right', cell: (r) => num(r[f.id] || 0) })),
];
const statusCols = [
  { header: 'Saved', align: 'right', savedOnly: true, cell: (r) => r.savedCount },
  { header: 'Submitted', align: 'right', cell: (r) => r.submittedCount },
  { header: 'Sent Back', align: 'right', savedOnly: true, cell: (r) => r.sentBackCount },
  { header: 'Posted', align: 'right', cell: (r) => r.postedCount },
];
// Shown only while a Revenue Head filter is applied: the amount of the selected head.
const selectedCol = { header: 'Selected Head Amount', align: 'right', onlyFiltered: true, cell: (r) => num(r.filteredAmount) };
const areaCol = { header: 'Business Area', cell: (r, view) => view.area(r.businessAreaCode) };

const REASON_SHORT = { NO_DSR: 'no DSR', SAVED_NOT_SUBMITTED: 'saved only', SENT_BACK: 'sent back' };
const REASON_TEXT = {
  NO_DSR: 'No DSR exists for this date',
  SAVED_NOT_SUBMITTED: 'A DSR exists but is only SAVED (not submitted)',
  SENT_BACK: 'The DSR was sent back and has not been resubmitted',
};
const dsrLink = (code, from, to) => `/outlet/dsr?search=${encodeURIComponent(code)}&fromDate=${from}&toDate=${to}`;

// Aging report of one workflow stage. Day 0 = the same business day (India time).
const workflowReport = (label, description) => ({
  label,
  description,
  noun: ['DSR', 'DSRs'],
  note: 'From / To filter the Business Date of the DSR. Day 0 = the same business day (IST).',
  columns: [
    { header: 'Outlet', wrap: true, cell: (r, view) => <Outlet o={{ ...r, retired: r.outletRetired }} view={view} /> },
    { header: 'Business Date', cell: (r) => fmtDate(r.businessDate) },
    { header: 'Waiting Since', cell: (r) => fmtDateTime(r.stageStartedAt) },
    { header: 'Calendar Days', align: 'right', strong: true, cell: (r) => r.calendarDays },
    { header: 'Hours', align: 'right', cell: (r) => r.elapsedHours },
    { header: 'Cycle', align: 'right', cell: (r) => (r.cycle > 1 ? `${r.cycle} (resubmitted ${r.resubmitCount}×)` : '1') },
    { header: 'DSR', cell: (r) => <Link className="font-semibold text-primary-700 hover:underline" to={dsrLink(r.outletCode, r.businessDate, r.businessDate)}>Open</Link> },
  ],
  rowKey: (r) => r.dsrId,
  hide: ['status', 'revenueCode'],
  summary: 'workflow',
});

// Day-wise amount columns the server can sort by (reportController DAY_SORTS).
const DAY_AMOUNT_SORTS = { 'Gross Revenue': 'grossRevenue', Collection: 'totalCollection', 'Excess / Short': 'excessShort' };
const DAY_DEFAULT_SORT = '-businessDate'; // newest business date first (the server's default too)

const REPORTS = {
  day: {
    label: 'Day-wise',
    description: 'Every DSR by business date, drafts included, every No DSR declaration, and every outlet day with nothing (Missing). Only submitted and posted DSRs count toward financial totals.',
    noun: ['DSR', 'DSRs'],
    paged: true,
    columns: [
      { header: 'Business Date', sortKey: 'businessDate', cell: (r) => fmtDate(r.businessDate) },
      { header: 'Outlet', sortKey: 'outletCode', sortLabel: 'outlet code', wrap: true, cell: (r, view) => <Outlet o={r} view={view} /> },
      areaCol,
      {
        header: 'Status',
        sortKey: 'status',
        cell: (r) => (
          <span className="inline-flex flex-col items-start gap-1">
            {isNoDsr(r) && <NoDsrTag />}
            <StatusBadge status={r.status} />
            {!r.inFinancialTotals && !notDsr(r) && <span className="text-caption text-slate-500" title="Not part of the financial (reported) totals">not in totals</span>}
          </span>
        ),
      },
      { header: 'Collection No', cell: (r) => (notDsr(r) ? '' : r.collectionNumber || '—') },
      { header: 'Revenue Doc Ref', cell: (r) => (notDsr(r) ? '' : revenueDocumentReferences(r).join(', ') || '—') },
      // Amounts of rows outside the financial totals are muted so a draft can never be read as reported sales. Missing and No DSR rows have none (blank).
      ...amountCols.map((c) => ({ ...c, sortKey: DAY_AMOUNT_SORTS[c.header], cell: (r) => (notDsr(r) ? '' : r.inFinancialTotals ? c.cell(r) : <span className="text-slate-400" title="Not part of the financial (reported) totals">{c.cell(r)}</span>) })),
      selectedCol,
      // A DSR's Final Remarks and a No DSR declaration's reason, in separate columns (the API blanks each on the other kinds of row).
      ...[['Final Remarks', 'finalRemarks'], ['No DSR Reason', 'noDsrReason']].map(([header, key]) => ({ header, wrap: true, cell: (r) => (r[key] ? <span className="block max-w-[24rem] whitespace-pre-line break-words text-slate-700">{r[key]}</span> : '') })),
    ],
    // A Missing row has no _id: the outlet and day identify it.
    rowKey: (r) => r._id || `${r.outletId}|${r.businessDate}`,
    summary: 'day',
    // "DSRs only" sends the four DSR statuses, which the register keeps (elsewhere an empty Status already means them all).
    keepsAllStatuses: true,
    note: 'Operational register: every DSR is listed, drafts included; every No DSR declaration (the outlet said why no DSR was filled), with its approval state and reason; and one "Missing" row for each outlet and business day (up to today, from the outlet\'s opening date, outside deactivated periods) that has neither. Only SUBMITTED, LOCKED, PARTIALLY_POSTED and POSTED DSRs belong to the financial (reported) totals; SAVED drafts and SENT_BACK DSRs are marked "not in totals" and shown muted. No DSR and Missing rows have no amounts and never count toward any total. The register has no total of its own.',
  },
  month: {
    label: 'Month-wise',
    description: 'Revenue, tax and collection totals per month.',
    noun: ['month', 'months'],
    financial: true,
    columns: [{ header: 'Month', cell: (r) => r.month }, ...statusCols, ...amountCols, selectedCol],
    rowKey: (r) => r.month,
  },
  outlet: {
    label: 'Outlet-wise',
    description: 'Revenue, tax and collection totals per outlet.',
    noun: ['outlet', 'outlets'],
    financial: true,
    columns: [
      { header: 'Outlet', wrap: true, cell: (r, view) => <Outlet o={r} view={view} inactive={r.outletStatus === 'INACTIVE'} /> },
      areaCol,
      ...statusCols, ...amountCols, selectedCol,
    ],
    rowKey: (r) => r.outletId,
  },
  'revenue-head': {
    label: 'Revenue heads',
    description: 'Amount and tax per revenue head.',
    noun: ['revenue head', 'revenue heads'],
    financial: true,
    columns: [
      { header: 'Revenue Head', cell: (r) => <span className="font-medium text-slate-900" title={r.revenueCode}>{r.revenueHead || r.revenueCode}</span> },
      { header: 'GL Account', cell: (r) => r.glCode || '—' },
      { header: 'DSRs', align: 'right', cell: (r) => r.dsrCount },
      { header: 'Amount', align: 'right', cell: (r) => num(r.totalAmount) },
      { header: 'Tax', align: 'right', strong: true, cell: (r) => num(r.totalTax) },
    ],
    rowKey: (r) => r.revenueCode,
  },
  collection: {
    label: 'Collections',
    description: 'Collected amount per collection mode.',
    noun: ['collection mode', 'collection modes'],
    financial: true,
    columns: [
      { header: 'Collection Mode', cell: (r) => <span className="font-medium text-slate-900">{r.modeLabel}</span> },
      { header: 'DSRs', align: 'right', cell: (r) => r.dsrCount },
      { header: 'Amount', align: 'right', strong: true, cell: (r) => num(r.totalAmount) },
    ],
    rowKey: (r) => r.modeKey,
    // A Revenue Head filter would only keep the DSRs that contain that head and still sum ALL of their collections, which reads as
    // "collection of that head" but is not; collections are not split by revenue head, so the filter does not apply here.
    hide: ['revenueCode'],
  },
  // ---- Four SEPARATE operational metrics (definitions come from the server) ----
  missing: {
    label: 'Missing DSRs',
    description: 'Expected business dates with no submitted or posted DSR, per outlet.',
    noun: ['outlet', 'outlets'],
    note: 'From / To limit the dates checked (the current day and future dates are never counted; default: the last 30 days).',
    columns: [
      { header: 'Outlet', wrap: true, cell: (r, view) => <Outlet o={r} view={view} /> },
      areaCol,
      { header: 'Missing Days', align: 'right', strong: true, cell: (r) => r.missingCount },
      {
        header: 'Dates', wrap: true,
        // The full date list is one click away instead of making every row dozens of lines tall.
        cell: (r) => (
          <details className="max-w-[30rem]">
            <summary className="cursor-pointer select-none text-slate-700 hover:text-primary-800">
              {reasonSummary(r.details)}<span className="text-slate-400"> · {fmtDate(r.missingDates[0])}{r.missingDates.length > 1 ? ` – ${fmtDate(r.missingDates[r.missingDates.length - 1])}` : ''}</span>
            </summary>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {r.details.map((d) => (
                <span key={d.date} className="badge bg-slate-100 font-medium text-slate-700" title={REASON_TEXT[d.reason]}>{fmtDate(d.date)} · {REASON_SHORT[d.reason]}</span>
              ))}
            </span>
          </details>
        ),
      },
      { header: 'DSRs', cell: (r) => <Link className="font-semibold text-primary-700 hover:underline" to={dsrLink(r.outletCode, r.missingDates[0], r.missingDates[r.missingDates.length - 1])}>Open</Link> },
    ],
    rowKey: (r) => r.outletId,
    hide: ['status', 'revenueCode'],
    summary: 'missing',
  },
  'checker-review': workflowReport('Checker review', 'Submitted DSRs waiting for the checker to verify, oldest first.'),
  'maker-correction': workflowReport('Maker correction', 'Sent-back DSRs waiting for the outlet to correct and resubmit.'),
  'pending-posting': workflowReport('Pending posting', 'Verified DSRs that are not yet posted.'),
};

// Financial tabs total SUBMITTED, LOCKED, PARTIALLY_POSTED and POSTED DSRs unless a Status is chosen (server default: reported sales; SAVED drafts and SENT_BACK excluded).
const FINANCIAL_STATUS_OPTIONS = [
  { value: '', label: 'Reported (submitted, locked, partially posted, posted)' },
  { value: 'POSTED', label: 'Posted only (finalized)' },
  { value: 'SUBMITTED', label: 'Submitted only' },
  { value: 'LOCKED,PARTIALLY_POSTED', label: 'Locked or partially posted (being posted to SAP)' },
  { value: 'SENT_BACK', label: 'Sent back only' },
  { value: 'SAVED', label: 'Saved drafts only' },
  { value: ALL_STATUSES, label: 'All statuses incl. drafts' },
];
const REGISTER_STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'SAVED', label: 'Saved (draft)' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'LOCKED', label: 'Locked' },
  { value: 'PARTIALLY_POSTED', label: 'Partially posted' },
  { value: 'SENT_BACK', label: 'Sent back' },
  { value: 'POSTED', label: 'Posted' },
  { value: 'NO_DSR', label: 'No DSR (declared)' },
  { value: 'MISSING', label: 'Missing (nothing entered)' },
  { value: ALL_STATUSES, label: 'DSRs only (hide No DSR and Missing)' },
];

const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;

// One line above the table, built only from figures the server returns (pagination total, meta.totals); nothing is computed here.
const resultSummary = (report, { rows, pagination, meta }) => {
  const t = meta?.totals;
  if (report.summary === 'missing' && t && meta.window) {
    return {
      main: `${plural(t.missingDays, ['missing day', 'missing days'])} across ${plural(t.outletsAffected, ['outlet', 'outlets'])}`,
      sub: `${fmtDate(meta.window.from)} – ${fmtDate(meta.window.to)} · ${t.noDsr} no DSR, ${t.saved} saved only, ${t.sentBack} sent back`,
    };
  }
  if (report.summary === 'workflow' && t && t.count !== undefined) {
    return {
      main: `${plural(t.count, ['DSR', 'DSRs'])} waiting`,
      sub: [t.count > 0 ? `oldest ${plural(t.oldestCalendarDays, ['day', 'days'])}` : '', t.shown < t.count ? `${t.shown} listed` : ''].filter(Boolean).join(' · '),
    };
  }
  if (report.summary === 'day' && pagination && t && t.dsrRows !== undefined) {
    return {
      main: [plural(t.dsrRows, report.noun), t.noDsrRows ? `${t.noDsrRows} No DSR` : '', t.missingRows ? `${t.missingRows} Missing` : ''].filter(Boolean).join(' · '),
      sub: meta.missingNote || '',
    };
  }
  if (report.paged && pagination) return { main: plural(pagination.total, report.noun), sub: '' };
  return { main: plural(rows.length, report.noun), sub: '' };
};

// One horizontal tab bar. When it is wider than the card (tablets, phones) it scrolls sideways: the scrollbar is hidden and a soft edge
// fade shows that more reports are off-screen; the selected tab is always scrolled into view.
const ReportTabs = ({ tab, hrefFor }) => {
  const navRef = useRef(null);
  const active = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = () => {
    const n = navRef.current;
    if (n) setEdges({ left: n.scrollLeft > 2, right: n.scrollLeft + n.clientWidth < n.scrollWidth - 2 });
  };
  useEffect(() => {
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(navRef.current);
    return () => ro?.disconnect();
  }, []);
  useEffect(() => { active.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); measure(); }, [tab]);
  return (
    <div className="relative border-b border-slate-200">
      <nav ref={navRef} onScroll={measure} aria-label="Report type" className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ul className="flex min-w-max items-stretch px-2">
          {REPORT_GROUPS.map((g, gi) => (
            <React.Fragment key={g.key}>
              {gi > 0 && <li aria-hidden="true" className="mx-1 my-3 w-px bg-slate-200" />}
              {g.tabs.map((k) => {
                const current = k === tab;
                return (
                  <li key={k}>
                    <Link
                      ref={current ? active : undefined}
                      to={hrefFor(k)}
                      aria-current={current ? 'page' : undefined}
                      className={`relative block whitespace-nowrap px-2 py-3.5 text-helper 2xl:px-2.5 transition-colors ${
                        current ? 'font-semibold text-primary-800' : 'font-medium text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {REPORTS[k].label}
                      {current && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary-700" />}
                    </Link>
                  </li>
                );
              })}
            </React.Fragment>
          ))}
        </ul>
      </nav>
      {edges.left && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-white to-transparent" />}
      {edges.right && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent" />}
    </div>
  );
};

const ReportsPage = () => {
  const notify = useNotify();
  const { user, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();

  // Selected report + APPLIED filters come from the URL; the form edits a draft until Apply.
  const { tab, filters: applied } = useMemo(() => parseReportQuery(searchParams, REPORTS), [searchKey]);
  const report = REPORTS[tab];
  const hidden = report.hide || [];
  const activeFilters = useMemo(() => activeFiltersFor(applied, hidden), [searchKey]);
  const activeKey = JSON.stringify(activeFilters);

  const [draft, setDraft] = useState(applied);
  const [moreOpen, setMoreOpen] = useState(() => secondaryCount(applied, hidden) > 0);
  // Phones only: the filter row is always shown from the md breakpoint up (open while a required date is missing).
  const [filtersOpen, setFiltersOpen] = useState(() => needsDate(tab, applied));
  const [aboutOpen, setAboutOpen] = useState(false);
  useEffect(() => {
    setDraft(applied);
    if (secondaryCount(applied, hidden) > 0) setMoreOpen(true);
  }, [searchKey]);
  useEffect(() => setAboutOpen(false), [tab]);

  // The page number belongs to one report + filter combination; any URL change starts again at page 1 (no extra request).
  const [pageState, setPageState] = useState({ key: searchKey, page: 1 });
  const page = pageState.key === searchKey ? pageState.page : 1;
  const setPage = (p) => setPageState({ key: searchKey, page: p });
  // Column sort of the paged (Day-wise) report, done on the server across every page; changing it starts again at page 1.
  const [sort, setSortState] = useState(DAY_DEFAULT_SORT);
  const setSort = (v) => { setSortState(v); setPage(1); };

  const [info, setInfo] = useState({ definition: '', meta: null, statusBasis: '' });
  const [lookups, setLookups] = useState({ outlets: [], revenueHeads: [], areas: {} });
  const [result, setResult] = useState({ tab: '', rows: [] });
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [pagination, setPagination] = useState(null);
  const [filtered, setFiltered] = useState(false);
  const [draftsExcluded, setDraftsExcluded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');

  const rows = result.tab === tab ? result.rows : [];
  const rangeError = dateRangeError(applied.fromDate, applied.toDate);
  // Sales reports load nothing until a business date is chosen; no request is sent meanwhile.
  const dateMissing = needsDate(tab, applied);
  const draftRangeError = dateRangeError(draft.fromDate, draft.toDate);
  const dirty = !sameFilters(draft, applied);
  const appliedCount = Object.keys(activeFilters).length;
  const anyFilterValue = appliedCount > 0 || Object.values(draft).some(Boolean);
  const set = (k) => (e) => setDraft((f) => ({ ...f, [k]: e.target.value }));
  // On this tab the four-status value is kept in the URL where the report gives it a meaning of its own (Day-wise: hide No DSR rows).
  const keepStatus = { financial: report.financial || report.keepsAllStatuses === true };
  // Choosing, changing or clearing a date applies at once (with the rest of the form), so a previous date's rows never stay on screen.
  const setDate = (k) => (e) => {
    const next = { ...draft, [k]: e.target.value };
    setDraft(next);
    if (!dateRangeError(next.fromDate, next.toDate) && !sameFilters(next, applied)) setSearchParams(reportSearch(tab, next, keepStatus));
  };
  const setMulti = (k) => (v) => setDraft((f) => ({ ...f, [k]: v }));
  const hrefFor = (key) => `/reports?${reportSearch(key, applied, { financial: REPORTS[key].financial })}`;

  // Display names: outlet name first (code only when two outlets share a name), business-area name when the master is readable.
  const view = useMemo(() => {
    const dupes = duplicateNames(lookups.outlets);
    return {
      outlet: (o) => outletDisplay(o, dupes),
      area: (code) => (code ? lookups.areas[code] || code : '—'),
    };
  }, [lookups]);
  const areaCodes = useMemo(() => [...new Set(lookups.outlets.map((o) => o.businessAreaCode).filter(Boolean))]
    .sort((a, b) => view.area(a).localeCompare(view.area(b))), [lookups, view]);
  const outletOptions = useMemo(() => lookups.outlets.map((o) => ({ id: o._id, name: view.outlet(o).name }))
    .sort((a, b) => a.name.localeCompare(b.name)), [lookups, view]);

  useEffect(() => {
    const load = async () => {
      // The Business Area master is read only by roles that hold BUSINESS_AREA_READ; everyone else sees the area code.
      const [o, r, a] = await Promise.allSettled([
        API.get('/outlets', { params: { limit: 200 } }),
        API.get('/revenue-heads', { params: { limit: 200 } }),
        hasPermission('BUSINESS_AREA_READ') ? API.get('/business-areas', { params: { limit: 200 } }) : Promise.reject(new Error('no access')),
      ]);
      const recs = (x) => (x.status === 'fulfilled' ? x.value.data.data.records : []);
      setLookups({
        // Only outlets the user may query: the server refuses (403) a report for any other outlet.
        outlets: outletsInScope(user, recs(o)),
        revenueHeads: recs(r),
        areas: Object.fromEntries(recs(a).filter((x) => x.businessAreaName).map((x) => [x.businessAreaCode, x.businessAreaName])),
      });
    };
    load();
  }, [user?._id]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (rangeError) { setResult({ tab, rows: [] }); setLoadError(rangeError); setLoading(false); return; }
      if (dateMissing) { setResult({ tab, rows: [] }); setPagination(null); setLoadError(''); setLoading(false); return; }
      try {
        setLoading(true);
        setLoadError('');
        const params = { ...activeFilters };
        if (report.paged) { params.page = page; params.limit = 25; params.sort = sort; }
        const res = await API.get(`/reports/${tab}`, { params });
        if (cancelled) return;
        setResult({ tab, rows: res.data.data.records });
        setPagination(report.paged ? res.data.data.pagination : null);
        setFiltered(res.data.data.filtered);
        setDraftsExcluded(res.data.data.draftsExcluded === true);
        setInfo({ definition: res.data.data.definition || '', meta: res.data.data.meta || null, statusBasis: res.data.data.statusBasis || '' });
      } catch (err) {
        if (!cancelled) { setResult({ tab, rows: [] }); setLoadError(errMsg(err, 'Failed to load the report')); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [tab, activeKey, page, attempt, rangeError, dateMissing, sort]);

  const apply = (e) => {
    e?.preventDefault();
    if (draftRangeError || !dirty) return;
    setSearchParams(reportSearch(tab, draft, keepStatus));
  };
  // Enter in a date or select filter applies at once (the Apply button stays). Keys from a MultiSelect panel (rendered in a portal, but
  // React still bubbles them here) are skipped: there Enter ticks an option. A closed MultiSelect applies through its onEnter.
  const applyOnEnter = (e) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (!e.target.matches?.('input, select') || !e.currentTarget.contains(e.target)) return;
    apply(e);
  };
  const reset = () => {
    setDraft(EMPTY_FILTERS);
    setSearchParams(reportSearch(tab, EMPTY_FILTERS));
  };
  const removeShortcut = (k) => setSearchParams(reportSearch(tab, { ...applied, [k]: '' }, keepStatus));

  // Export uses exactly the filters currently applied (never the page number, never unapplied edits).
  const exportAs = async (format) => {
    setExporting(format);
    try {
      await downloadFile(`/reports/${tab}/export`, { ...activeFilters, ...(report.paged ? { sort } : {}), format }, `dsr-${tab}.${format}`);
      notify.success(`${report.label} report exported.`);
    } catch (err) {
      notify.error(errMsg(err, 'Export failed'));
    } finally {
      setExporting('');
    }
  };

  const columns = report.columns.filter((c) => (!c.onlyFiltered || filtered) && !(c.savedOnly && draftsExcluded));
  const current = result.tab === tab && !loading && !loadError && !dateMissing;
  const summary = current ? resultSummary(report, { rows, pagination, meta: info.meta }) : null;
  const exportDisabled = Boolean(exporting) || !current || rows.length === 0;
  const showStatus = !hidden.includes('status');
  const showRevenue = !hidden.includes('revenueCode');
  const moreCount = secondaryCount(draft, hidden);
  const shortcuts = SHORTCUT_FILTERS.filter((k) => applied[k]);
  const dq = current ? info.meta?.dataQuality : null;
  const firstRow = pagination ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const lastRow = pagination ? Math.min(pagination.page * pagination.limit, pagination.total) : 0;
  const hasAbout = Boolean(info.definition || info.statusBasis || report.note);

  return (
    <div className="space-y-4">
      <h1 className="text-page text-slate-900">Reports</h1>

      <section className="card overflow-hidden" aria-labelledby="report-title">
        <ReportTabs tab={tab} hrefFor={hrefFor} />

        {/* Report context + filters */}
        <div className="space-y-3 border-b border-slate-200 px-4 py-4 sm:px-5">
          <h2 id="report-title" className="sr-only">{report.label} report</h2>
          <p className="text-helper text-slate-500">
            {report.description}{' '}
            {hasAbout && result.tab === tab && (
              <button type="button" className="inline-flex items-center gap-1 font-semibold text-primary-800 hover:underline" aria-expanded={aboutOpen} aria-controls="report-about" onClick={() => setAboutOpen((o) => !o)}>
                <Info className="h-3.5 w-3.5" aria-hidden="true" /> {aboutOpen ? 'Hide details' : 'How it is counted'}
              </button>
            )}
          </p>
          {aboutOpen && (
            <div id="report-about" className="space-y-1.5 rounded-control bg-slate-50 px-3 py-2.5 text-helper text-slate-600">
              {info.definition && <p><span className="font-semibold text-slate-800">Definition:</span> {info.definition}</p>}
              {report.financial && info.statusBasis && <p><span className="font-semibold text-slate-800">Status basis:</span> {info.statusBasis}</p>}
              {report.note && <p>{report.note}</p>}
              <p>Amounts are shown without a currency symbol.</p>
            </div>
          )}

          <form onSubmit={apply} onKeyDown={applyOnEnter} aria-label={`${report.label} filters`} noValidate>
            <button
              type="button"
              className="btn-secondary w-full justify-between md:hidden"
              aria-expanded={filtersOpen}
              aria-controls="report-filters"
              onClick={() => setFiltersOpen((o) => !o)}
            >
              <span className="inline-flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Filters{appliedCount ? ` · ${appliedCount} applied` : ''}</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>

            <div id="report-filters" className={`${filtersOpen ? 'mt-3 flex' : 'hidden'} flex-col gap-3 md:mt-0 md:flex`}>
              <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
                <div className="min-w-0" role="group" aria-labelledby="f-date-label">
                  <span id="f-date-label" className="label">Business date</span>
                  <div className="flex items-center gap-2">
                    <input aria-label="From date" type="date" className="input min-w-0 py-2 md:w-[9.75rem]" value={draft.fromDate} onChange={setDate('fromDate')} aria-invalid={Boolean(draftRangeError) || dateMissing} aria-describedby={draftRangeError ? 'f-range-error' : undefined} id="f-from" />
                    <span className="text-slate-400" aria-hidden="true">–</span>
                    <input aria-label="To date" type="date" className="input min-w-0 py-2 md:w-[9.75rem]" value={draft.toDate} onChange={setDate('toDate')} aria-invalid={Boolean(draftRangeError) || dateMissing} aria-describedby={draftRangeError ? 'f-range-error' : undefined} id="f-to" />
                  </div>
                </div>
                <MultiSelect
                  id="f-outlet"
                  className="md:w-56"
                  label="Outlet"
                  allLabel="All outlets"
                  options={outletOptions.map((o) => ({ value: o.id, label: o.name }))}
                  value={draft.outletId}
                  onChange={setMulti('outletId')}
                  onEnter={apply}
                />
                {showStatus && (
                  <div className={`min-w-0 ${report.financial ? 'md:w-[19.5rem]' : 'md:w-48'}`}>
                    <label className="label" htmlFor="f-status">{report.financial ? 'Totals basis' : 'Status'}</label>
                    <select id="f-status" className="select py-2" value={draft.status} onChange={set('status')}>
                      {(report.financial ? FINANCIAL_STATUS_OPTIONS : REGISTER_STATUS_OPTIONS).map((o) => <option key={o.value || 'default'} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                )}
                {moreOpen && (
                  <>
                    <MultiSelect
                      id="f-area"
                      className="md:w-56"
                      label="Business area"
                      allLabel="All business areas"
                      options={areaCodes.map((a) => ({ value: a, label: view.area(a) }))}
                      value={draft.businessAreaCode}
                      onChange={setMulti('businessAreaCode')}
                      onEnter={apply}
                    />
                    {showRevenue && (
                      <MultiSelect
                        id="f-rev"
                        className="md:w-56"
                        label="Revenue head"
                        allLabel="All revenue heads"
                        options={lookups.revenueHeads.map((r) => ({ value: r.revenueCode, label: r.revenueHead || r.revenueCode }))}
                        value={draft.revenueCode}
                        onChange={setMulti('revenueCode')}
                        onEnter={apply}
                      />
                    )}
                  </>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:ml-auto md:pb-0.5">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-helper font-semibold text-slate-600 hover:text-slate-900"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((o) => !o)}
                  >
                    {moreOpen ? 'Less filters' : `More filters${moreCount ? ` (${moreCount})` : ''}`}
                  </button>
                  <button type="button" className="text-helper font-semibold text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-300" disabled={!anyFilterValue} onClick={reset}>Reset</button>
                  <button type="submit" className="btn-primary px-4 py-2" disabled={!dirty || Boolean(draftRangeError)}>Apply</button>
                </div>
              </div>
              {draftRangeError && <p id="f-range-error" role="alert" className="text-helper font-medium text-rose-700">{draftRangeError}</p>}
              {dateMissing && !draftRangeError && <p className="text-helper font-medium text-rose-700">{DATE_REQUIRED_MESSAGE}</p>}
              {shortcuts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {shortcuts.map((k) => (
                    <span key={k} className="badge bg-primary-50 text-primary-800">
                      {k === 'month' ? `Month: ${applied.month}` : `Day: ${fmtDate(applied.day)}`}
                      <button type="button" className="-mr-1 rounded-full p-0.5 hover:bg-primary-100" aria-label={`Remove ${k} filter`} onClick={() => removeShortcut(k)}><X className="h-3 w-3" aria-hidden="true" /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Result line: what the table holds + export */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5" aria-live="polite">
          <div className="min-w-0 text-helper">
            {loading ? <span className="text-slate-500">Loading…</span> : summary && (
              <>
                <span className="font-semibold text-slate-900">{summary.main}</span>
                {summary.sub && <span className="text-slate-500"> · {summary.sub}</span>}
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            <span className="mr-1 hidden text-helper text-slate-500 sm:inline">Export</span>
            {[['csv', 'CSV'], ['xlsx', 'Excel']].map(([fmt, label]) => (
              <button
                key={fmt}
                type="button"
                className="inline-flex items-center gap-1.5 rounded-control border border-slate-200 bg-white px-3 py-1.5 text-helper font-semibold text-slate-700 transition-colors hover:border-primary-300 hover:text-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={exportDisabled}
                onClick={() => exportAs(fmt)}
                aria-label={`Export ${label}`}
                title={current && rows.length === 0 ? 'No rows to export' : `Export ${report.label} as ${label}`}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> {exporting === fmt ? 'Exporting…' : label}
              </button>
            ))}
          </div>
        </div>

        {(dq?.outletsWithoutOpeningDate > 0 || dq?.outletsInactiveWithoutRecord > 0) && (
          <div role="note" className="flex items-start gap-2 border-t border-amber-100 bg-amber-50/70 px-4 py-2 text-helper text-amber-900 sm:px-5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {dq.outletsWithoutOpeningDate > 0 && `${dq.outletsWithoutOpeningDate} outlet(s) have no opening date, so every date in the period is expected for them; set it in the Outlet Master for accurate figures. `}
              {dq.outletsInactiveWithoutRecord > 0 && `${dq.outletsInactiveWithoutRecord} inactive outlet(s) have no recorded deactivation date and are excluded.`}
            </span>
          </div>
        )}

        <div className="relative max-h-[70vh] overflow-auto border-t border-slate-200">
          {dateMissing ? (
            <DatePrompt onPick={(fromDate, toDate) => setSearchParams(reportSearch(tab, { ...draft, fromDate, toDate }, keepStatus))} />
          ) : loadError ? (
            <ErrorState className="py-14" message={loadError} onRetry={rangeError ? undefined : () => setAttempt((n) => n + 1)} />
          ) : loading ? (
            <LoadingState text="Loading report…" className="py-14" />
          ) : rows.length === 0 ? (
            <EmptyState
              className="py-14"
              title={report.financial || tab === 'day' ? NO_RECORDS_FOR_DATE : appliedCount ? 'No rows match the applied filters' : 'No data for this report'}
              text={appliedCount ? 'Try a wider date range or reset the filters.' : 'Rows appear here once there is matching DSR data for the outlets you can access.'}
            />
          ) : (
            <table className="w-full text-left">
              <caption className="sr-only">{report.label}{summary ? `: ${summary.main}` : ''}</caption>
              <thead>
                <tr className="sticky top-0 z-10 bg-slate-50 shadow-[inset_0_-1px_0_theme(colors.slate.200)]">
                  {columns.map((c) => {
                    const sortable = report.paged && c.sortKey;
                    return (
                      <th key={c.header} scope="col" className={`th whitespace-nowrap py-2.5 ${c.align === 'right' ? 'text-right' : ''}`} aria-sort={sortable ? ariaSort(sort, c.sortKey) : undefined}>
                        {sortable ? <SortHeader label={c.header} sortKey={c.sortKey} sort={sort} onSort={setSort} sortLabel={c.sortLabel} align={c.align} /> : c.header}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={report.rowKey(r)} className="hover:bg-slate-50/80">
                    {columns.map((c) => (
                      <td key={c.header} className={`td py-2.5 align-top ${c.wrap ? 'min-w-[12rem]' : 'whitespace-nowrap'} ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.strong ? 'font-semibold text-slate-900' : ''}`}>{c.cell(r, view)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {pagination && report.paged && current && pagination.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-helper text-slate-500 sm:px-5">
            <span>{firstRow}–{lastRow} of {pagination.total}</span>
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline">Page {pagination.page} of {pagination.totalPages}</span>
              <button type="button" className="btn-icon" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" className="btn-icon" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default ReportsPage;
