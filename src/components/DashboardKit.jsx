import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronRight, AlertCircle, CalendarDays, Store, Layers, Wallet, Clock, Undo2, FileWarning, CheckCircle2 } from 'lucide-react';
import { num, fmtDate, STATUS_LABELS } from '../lib/format';
import { tileState } from '../lib/adminDashboard';
import RevenueChart from './RevenueChart';

// Building blocks shared by every dashboard (Admin, Outlet Maker, Corporate Checker, Viewer), so they read as one system:
// neutral cards, one green accent, muted amber only for work that is waiting, and rows that are whole links.
// Every figure comes from the existing APIs unchanged; a failed request shows an error with retry, never a zero or an all-clear.

export const ROW_LINK = 'group transition-colors hover:bg-slate-50 active:bg-slate-100 focus-visible:ring-inset focus-visible:ring-offset-0';

// Small bordered chips (status / stage), muted.
export const CHIP = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-caption font-medium';
const STATUS_CHIP = {
  SAVED: 'border-slate-200 text-slate-500',
  SUBMITTED: 'border-slate-200 text-slate-700',
  LOCKED: 'border-primary-200 text-primary-800',
  PARTIALLY_POSTED: 'border-primary-300 bg-primary-50 text-primary-800',
  SENT_BACK: 'border-amber-200 bg-amber-50 text-amber-800',
  POSTED: 'border-primary-200 bg-primary-50 text-primary-800',
};
export const StatusChip = ({ status }) => <span className={`${CHIP} ${STATUS_CHIP[status] || 'border-slate-200 text-slate-600'}`}>{STATUS_LABELS[status] || status}</span>;
export const StageChip = ({ tag }) => (tag ? (
  <span className={`${CHIP} ${tag.stage === 'PENDING_POSTING' ? 'border-primary-200 bg-primary-50 text-primary-800' : 'border-slate-200 text-slate-700'}`}>{tag.label}</span>
) : null);

// Distribution colours (bar segments and row markers). Drafts are hatched, as in the revenue chart's "no DSR" days.
export const STATUS_FILL = { SAVED: 'hatch bg-slate-100', SUBMITTED: 'bg-primary-300', LOCKED: 'bg-primary-400', PARTIALLY_POSTED: 'bg-primary-500', SENT_BACK: 'bg-amber-400', POSTED: 'bg-primary-700' };

export const Card = ({ id, title, subtitle, action, children, className = '' }) => (
  <section aria-labelledby={id} className={`card flex flex-col overflow-hidden ${className}`}>
    <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
      <div className="min-w-0">
        <h2 id={id} className="text-card font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-helper text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

export const Note = ({ children, role }) => <p role={role} className="px-5 pb-5 pt-1 text-table text-slate-500">{children}</p>;
export const Loading = () => <Note role="status">Loading…</Note>;
export const Failed = ({ message, onRetry }) => (
  <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 text-table text-slate-700">
    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
    <span>Could not load: {message}</span>
    {onRetry && <button type="button" onClick={onRetry} className="font-semibold text-slate-900 underline underline-offset-2 hover:text-primary-800">Try again</button>}
  </div>
);
export const Unavailable = () => <Note>Unavailable while the dashboard figures cannot be loaded.</Note>;

export const RowChevron = () => <ChevronRight className="h-4 w-4 shrink-0 justify-self-end text-slate-300 transition-colors group-hover:text-slate-600" aria-hidden="true" />;

// Page title row shared by the dashboards: title, muted context line, actions on the right.
export const DashboardHeader = ({ title, subtitle, actions }) => (
  <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
    <div className="min-w-0">
      <h1 className="text-page text-slate-900">{title}</h1>
      {subtitle && <p className="mt-1 break-words text-body text-slate-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
  </header>
);

// KPI card. The whole card is the link; the round arrow is only its visual affordance.
// A tile with `attention: false` is information (no amber "waiting" marker even when its count is above zero).
export const KpiCard = ({ tile, loading, hero }) => {
  const state = loading ? 'loading' : tileState(tile.value);
  const pending = state === 'pending' && tile.attention !== false;
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <h3 className={`text-table font-semibold sm:text-body ${hero ? 'text-white' : 'text-slate-800'}`}>{tile.title}</h3>
        {tile.to && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${hero ? 'bg-white text-primary-800' : 'border border-slate-300 text-slate-600 group-hover:border-primary-400 group-hover:text-primary-800'}`}
            aria-hidden="true"
          >
            <ArrowUpRight className="h-4 w-4" />
          </span>
        )}
      </div>
      <div>
        <div className={`text-[2.25rem] font-semibold leading-none tracking-tight ${hero ? 'text-white' : 'text-slate-900'}`}>
          {state === 'loading' || state === 'unknown' ? <span className={hero ? 'text-white/50' : 'text-slate-300'}>–</span> : tile.value}
        </div>
        <div className="mt-3 min-h-[1.375rem]">
          {pending ? (
            <span className={`${CHIP} whitespace-normal ${hero ? 'border-white/25 text-white' : 'border-slate-200 text-slate-700'}`}>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${hero ? 'bg-amber-300' : 'bg-amber-500'}`} aria-hidden="true" />{tile.detail}
            </span>
          ) : (
            <span className={`text-helper ${hero ? 'text-primary-100' : 'text-slate-500'}`}>
              {state === 'loading' ? 'Loading…' : state === 'unknown' ? 'Not available' : tile.detail}
            </span>
          )}
        </div>
      </div>
    </>
  );
  const base = `${hero ? 'kpi-card-hero' : 'kpi-card'} min-h-[120px] w-full gap-4 sm:min-h-[136px]`;
  if (!tile.to) return <div className={base}>{content}</div>;
  return (
    <Link
      to={tile.to}
      className={`group ${base} transition-colors ${hero ? 'hover:brightness-110' : 'hover:border-primary-300'}`}
      aria-label={state === 'loading' ? `${tile.title}. ${tile.cta}` : `${tile.title}: ${tile.value}. ${tile.detail}. ${tile.cta}`}
    >
      {content}
    </Link>
  );
};

// The row of KPI cards, or one error card with retry when the figures could not be loaded. The caller supplies the heading.
export const KpiRow = ({ tiles, loading, error, onRetry, heroFirst = false }) => (
  <div>
    {error ? (
      <div className="card"><Failed message={error} onRetry={onRetry} /></div>
    ) : (
      <ul className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t, i) => <li key={t.key} className="flex"><KpiCard tile={t} loading={loading} hero={heroFirst && i === 0} /></li>)}
      </ul>
    )}
  </div>
);

// All-time DSR counts by status: a distribution bar and one row per status (each row opens the DSR List filtered to it).
export const StatusDistribution = ({ rows }) => (
  <div className="pb-2">
    <div className="mx-5 mb-3 flex h-2.5 gap-1" aria-hidden="true">
      {rows.filter((s) => s.fraction > 0).map((s) => (
        <span key={s.key} className={`h-full rounded-full ${STATUS_FILL[s.key]}`} style={{ width: `${s.fraction * 100}%` }} />
      ))}
    </div>
    <ul className="divide-y divide-slate-100 border-t border-slate-100">
      {rows.map((s) => {
        const inner = (
          <>
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_FILL[s.key]}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-table text-slate-700">{s.label}</span>
            <span className="w-10 text-right text-table font-semibold text-slate-900">{s.value}</span>
            <span className="w-10 text-right text-helper text-slate-500">{s.percent}%</span>
            {s.to ? <RowChevron /> : <span className="w-4" />}
          </>
        );
        const row = 'flex items-center gap-3 px-5 py-2.5';
        return (
          <li key={s.key}>
            {s.to ? (
              <Link to={s.to} className={`${row} ${ROW_LINK}`} aria-label={`${s.label}: ${s.value} (${s.percent}%). Open DSR List filtered to this status`}>{inner}</Link>
            ) : <div className={row}>{inner}</div>}
          </li>
        );
      })}
    </ul>
  </div>
);

const REPORT_ICONS = {
  day: CalendarDays, outlet: Store, 'revenue-head': Layers, collection: Wallet,
  missing: FileWarning, 'checker-review': Clock, 'maker-correction': Undo2, 'pending-posting': CheckCircle2,
};

// Links to the Reports page, one row each (icon, label, one-line hint).
export const ReportLinkList = ({ reports }) => (
  <ul className="pb-2">
    {reports.map((r) => {
      const Icon = REPORT_ICONS[r.tab] || CalendarDays;
      return (
        <li key={r.tab}>
          <Link to={r.to} className={`flex items-center gap-3 px-5 py-2.5 ${ROW_LINK}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-colors group-hover:bg-primary-50 group-hover:text-primary-800" aria-hidden="true">
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-table font-semibold text-slate-900">{r.label}</span>
              {r.hint && <span className="block truncate text-helper text-slate-500">{r.hint}</span>}
            </span>
            <RowChevron />
          </Link>
        </li>
      );
    })}
  </ul>
);

// Seven-day revenue card body: the two totals and the pill chart (same basis as the reports: submitted + posted).
export const weekTotalsOf = (daily = []) => ({
  gross: daily.reduce((s, d) => s + d.grossRevenue, 0),
  collection: daily.reduce((s, d) => s + d.totalCollection, 0),
});
export const WeekTotals = ({ daily }) => {
  const t = weekTotalsOf(daily);
  return (
    <>
      <div><dt className="text-helper text-slate-500">Gross revenue</dt><dd className="text-card font-semibold text-slate-900">{num(t.gross)}</dd></div>
      <div><dt className="text-helper text-slate-500">Collection</dt><dd className="text-card font-semibold text-slate-900">{num(t.collection)}</dd></div>
    </>
  );
};
export const RevenueCard = ({ id = 'revenue-overview', stats, loading, className = '', subtitleSuffix = 'submitted + posted DSRs' }) => {
  const daily = stats?.daily || [];
  return (
    <Card
      id={id}
      className={className}
      title="Revenue overview"
      subtitle={daily.length ? `Last 7 days to ${fmtDate(daily[daily.length - 1].date)} · ${subtitleSuffix}` : `Last 7 days · ${subtitleSuffix}`}
      action={stats && <dl className="hidden shrink-0 gap-6 text-right sm:flex"><WeekTotals daily={daily} /></dl>}
    >
      {loading ? <Loading /> : !stats ? <Unavailable /> : (
        <div className="px-5 pb-5">
          <dl className="mb-4 flex gap-6 sm:hidden"><WeekTotals daily={daily} /></dl>
          <RevenueChart daily={daily} heightClass="h-44" />
        </div>
      )}
    </Card>
  );
};

// Recent DSRs as linked rows: outlet, business date, status chip, gross revenue. `linkOf(r)` decides where a row goes.
const RECENT_COLS = 'sm:grid sm:grid-cols-[minmax(0,1fr)_6.75rem_6.5rem_7rem_1rem] sm:items-center sm:gap-3';
export const RecentDsrList = ({ records, outletOf, linkOf, actionText = 'Open in DSR List' }) => (
  <div className="pb-2">
    <div className={`hidden border-y border-slate-100 bg-slate-50/70 px-5 py-2 text-helper font-medium text-slate-500 ${RECENT_COLS}`} aria-hidden="true">
      <span>Outlet</span><span>Business date</span><span>Status</span><span className="text-right">Gross revenue</span><span />
    </div>
    <ul className="divide-y divide-slate-100 max-sm:border-t max-sm:border-slate-100">
      {records.map((r) => {
        const { name: outlet, code } = outletOf(r);
        return (
          <li key={r._id}>
            <Link
              to={linkOf(r)}
              className={`flex items-center gap-3 px-5 py-3 ${RECENT_COLS} ${ROW_LINK}`}
              aria-label={`${outlet}, ${fmtDate(r.businessDate)}, ${STATUS_LABELS[r.status] || r.status}, gross revenue ${num(r.grossRevenue)}. ${actionText}`}
            >
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 break-words text-table font-semibold text-slate-900" title={code ? `${outlet} · ${code}` : outlet}>{outlet}</div>
                <div className="mt-0.5 text-helper text-slate-500 sm:hidden">{fmtDate(r.businessDate)}</div>
              </div>
              <span className="hidden whitespace-nowrap text-table text-slate-600 sm:block">{fmtDate(r.businessDate)}</span>
              <span className="hidden sm:block"><StatusChip status={r.status} /></span>
              <div className="flex shrink-0 flex-col items-end gap-1 sm:block sm:text-right">
                <span className="text-table font-semibold text-slate-900">{num(r.grossRevenue)}</span>
                <span className="sm:hidden"><StatusChip status={r.status} /></span>
              </div>
              <RowChevron />
            </Link>
          </li>
        );
      })}
    </ul>
  </div>
);
