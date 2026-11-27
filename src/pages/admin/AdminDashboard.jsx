import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import API from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { PillLink } from '../../components/ui';
import {
  Card, Note, Loading, Failed, Unavailable, RowChevron, ROW_LINK, StageChip, KpiRow, StatusDistribution, ReportLinkList, RevenueCard, RecentDsrList,
} from '../../components/DashboardKit';
import { num, fmtDate, errMsg } from '../../lib/format';
import { dsrOutlet } from '../../lib/labels';
import { outletDisplay } from '../../lib/reportsView';
import {
  actionTiles, statusRows, totalDsrs, dsrRecordLink, reportLinks, withShares, waitingLabel, stageTag, compactRange, openingDateNotice,
} from '../../lib/adminDashboard';
import { queueRecordLink } from '../../lib/roleDashboard';
import { canUseVerificationQueue } from '../../lib/access';

// Workflow dashboard: a SaaS-style card grid used by the Admin and (variant="checker") the Corporate Checker. Both oversee the same
// review workflow; the checker variant titles the page for review work, puts the queue in the header and opens each waiting DSR
// directly in the queue (filtered to it). Admin-only links (Outlet master) never render for the checker.
//   Row 1  four workflow KPI cards (the first one carries the single accent).
//   Grid   left (wide):  Revenue overview, Recent DSR activity.
//          right:        Awaiting review, DSRs by status, Detailed reports.
//   Below `xl` the two columns dissolve (display: contents) and the cards stack in source order: Awaiting review, DSRs by status,
//   Detailed reports, Revenue overview, Recent DSR activity (no CSS reordering, so keyboard focus follows the visual order).
// Colour is restrained: neutral cards, the primary green for the accent card, the chart and "posted", muted amber for waiting work.
// Every figure comes from the existing APIs unchanged; a failed request shows an error with retry, never a zero or an all-clear.

const AdminDashboard = ({ variant = 'admin' }) => {
  const { hasPermission } = useAuth();
  const checker = variant === 'checker';
  const [data, setData] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((a) => a + 1);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setData(null);
      // Same three requests (and parameters) the dashboard has always made for the review list and recent activity.
      const [stats, recent, attention] = await Promise.allSettled([
        API.get('/reports/dashboard'),
        API.get('/dsr', { params: { limit: 6, sort: '-createdAt' } }),
        API.get('/dsr', { params: { limit: 5, status: 'SUBMITTED', sort: 'businessDate' } }),
      ]);
      if (cancelled) return;
      const part = (x, fallback) => (x.status === 'fulfilled'
        ? { value: x.value.data.data, error: '' }
        : { value: null, error: errMsg(x.reason, fallback) });
      setData({
        stats: part(stats, 'Failed to load the dashboard'),
        recent: part(recent, 'Failed to load recent DSRs'),
        attention: part(attention, 'Failed to load the review list'),
      });
    };
    load();
    return () => { cancelled = true; };
  }, [attempt]);

  const loading = !data;
  const stats = data?.stats.value;
  const kpi = stats?.kpi;
  const tiles = actionTiles(kpi, hasPermission);
  const statuses = withShares(statusRows(kpi, hasPermission));
  const reports = reportLinks(hasPermission);
  const canVerify = canUseVerificationQueue(hasPermission); // links to the Verification Queue
  const canList = hasPermission('DSR_READ');
  const queueRecords = data?.attention.value?.records || [];
  const queueTotal = data?.attention.value?.pagination?.total;
  const recentRecords = data?.recent.value?.records || [];
  const missingWindow = stats?.missingWindow;
  const openingNotice = openingDateNotice(stats?.dataQuality?.outletsWithoutOpeningDate || 0);
  const canOpenOutlets = !checker && hasPermission('OUTLET_READ'); // the Outlet master link is admin-only, as before
  const reviewLink = (r) => (canVerify ? (checker ? queueRecordLink(r) : '/checker/verification') : dsrRecordLink(r));
  const outletOf = (r) => outletDisplay(dsrOutlet(r));

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <h1 className="text-page text-slate-900">{checker ? 'Dashboard' : 'Admin Dashboard'}</h1>
          <p className="mt-1 text-body text-slate-500">
            {checker ? 'Review work, DSR activity and revenue across your outlets' : 'Pending work, DSR activity and revenue across all outlets'}
            {missingWindow?.today ? ` · Business date ${fmtDate(missingWindow.today)}` : ''}
          </p>
        </div>
        {checker && canVerify && (
          <Link to="/checker/verification" className="btn-primary self-start sm:self-auto"><ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Open verification queue</Link>
        )}
      </header>

      {/* KPI row */}
      <section aria-labelledby="needs-attention">
        <h2 id="needs-attention" className="sr-only">Needs attention</h2>
        <KpiRow tiles={tiles} loading={loading} error={data?.stats.error} onRetry={retry} heroFirst />
        {(missingWindow || openingNotice) && (
          <div className="mt-3 space-y-1.5 px-1 text-helper text-slate-500">
            {/* One line: the checked range, then (only when needed) the short opening-date notice. Wraps on small screens. */}
            {(missingWindow || openingNotice) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {missingWindow && (
                  <p className="min-w-0">
                    <span className="font-medium text-slate-700">Missing DSR Days</span>
                    <span className="whitespace-nowrap"> · {compactRange(missingWindow.from, missingWindow.to)}</span>
                  </p>
                )}
                {openingNotice && (
                  <p role="note" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                    <span className="font-medium text-slate-700">{openingNotice.title}</span>
                    <span>{openingNotice.note}</span>
                    {canOpenOutlets && <Link to="/admin/outlets" className="whitespace-nowrap font-semibold text-primary-700 underline-offset-2 hover:text-primary-800 hover:underline">View outlets</Link>}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-12">
        {/* Right column at xl, first in source order: on smaller screens the cards stack in this order, so focus order follows the visual order */}
        <div className="contents xl:col-span-4 xl:col-start-9 xl:row-start-1 xl:flex xl:flex-col xl:gap-5">
          <Card
            id="awaiting-review"
            className="md:col-span-2"
            title="Awaiting review"
            subtitle={`Submitted, oldest business date first${queueTotal > queueRecords.length ? ` · ${queueRecords.length} of ${queueTotal}` : ''}`}
            action={canVerify && <PillLink to="/checker/verification">Open queue</PillLink>}
          >
            {loading ? <Loading /> : data.attention.error ? <Failed message={data.attention.error} onRetry={retry} /> : queueRecords.length === 0 ? (
              <Note>All clear — no submitted DSR is waiting.</Note>
            ) : (
              <ul className="divide-y divide-slate-100 border-t border-slate-100 pb-2">
                {queueRecords.map((r) => {
                  const { name: outlet, code } = outletOf(r);
                  const waiting = waitingLabel(r.workflow);
                  const tag = stageTag(r.workflow);
                  return (
                    <li key={r._id}>
                      <Link
                        to={reviewLink(r)}
                        className={`flex items-center gap-3 px-5 py-3 ${ROW_LINK}`}
                        aria-label={`${outlet}, ${fmtDate(r.businessDate)}${tag ? `, ${tag.label}` : ''}${waiting ? `, waiting ${waiting}` : ''}, gross revenue ${num(r.grossRevenue)}. ${canVerify ? 'Review in the verification queue' : 'Open in DSR List'}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <span className="line-clamp-2 min-w-0 break-words text-table font-semibold text-slate-900" title={code ? `${outlet} · ${code}` : outlet}>{outlet}</span>
                            <span className="shrink-0 text-table font-semibold text-slate-900">{num(r.grossRevenue)}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <span className="text-helper text-slate-500">{fmtDate(r.businessDate)}{waiting && ` · ${waiting}`}</span>
                            <StageChip tag={tag} />
                          </div>
                        </div>
                        <RowChevron />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card
            id="dsr-status"
            title="DSRs by status"
            subtitle={kpi ? `All time · ${totalDsrs(kpi)} DSRs` : 'All time'}
            action={canList && <PillLink to="/outlet/dsr">View all</PillLink>}
          >
            {loading ? <Loading /> : !kpi ? <Unavailable /> : <StatusDistribution rows={statuses} />}
          </Card>

          {reports.length > 0 && (
            <Card id="detailed-reports" title="Detailed reports" subtitle="Full breakdowns on the Reports page">
              <ReportLinkList reports={reports} />
            </Card>
          )}
        </div>
        {/* Left column at xl: revenue + recent activity */}
        <div className="contents xl:col-span-8 xl:col-start-1 xl:row-start-1 xl:flex xl:flex-col xl:gap-5">
          <RevenueCard className="md:col-span-2" stats={stats} loading={loading} />

          <Card
            id="recent-activity"
            className="md:col-span-2"
            title="Recent DSR activity"
            subtitle="Latest created DSRs"
            action={canList && <PillLink to="/outlet/dsr">View all</PillLink>}
          >
            {loading ? <Loading /> : data.recent.error ? <Failed message={data.recent.error} onRetry={retry} /> : recentRecords.length === 0 ? (
              <Note>No DSR records yet.</Note>
            ) : (
              <RecentDsrList records={recentRecords} outletOf={outletOf} linkOf={dsrRecordLink} />
            )}
          </Card>
        </div>

      </div>
    </div>
  );
};

export default AdminDashboard;
