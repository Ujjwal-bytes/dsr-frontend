import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Store } from 'lucide-react';
import API from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { PillLink } from '../../components/ui';
import {
  Card, Note, Loading, Failed, RowChevron, ROW_LINK, CHIP, DashboardHeader, KpiRow, ReportLinkList, RevenueCard, RecentDsrList,
} from '../../components/DashboardKit';
import { num, fmtDate, errMsg } from '../../lib/format';
import { dsrOutlet } from '../../lib/labels';
import { outletDisplay } from '../../lib/reportsView';
import { reportLinks } from '../../lib/adminDashboard';
import { makerTiles, missingSummary, makerRecordLink, reasonPreview } from '../../lib/roleDashboard';

// Outlet Maker dashboard: the maker's own DSRs for the outlet chosen in the header.
//   Row 1  their DSRs by status (sent back and drafts are the work; submitted and posted are information).
//   Grid   right: "Your work" (sent back first, then drafts, each row opens the edit page), Reports.
//          left:  Revenue overview, Recent DSRs.
// Same requests the maker dashboard always made (dashboard stats, recent DSRs, the sent-back list), plus the drafts list.

const WorkRow = ({ r, to, outlet, children, label }) => (
  <li>
    <Link to={to} className={`flex items-center gap-3 px-5 py-3 ${ROW_LINK}`} aria-label={label}>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <span className="min-w-0 text-table font-semibold text-slate-900">{fmtDate(r.businessDate)}</span>
          <span className="shrink-0 text-table font-semibold text-slate-900">{num(r.grossRevenue)}</span>
        </div>
        {outlet && <div className="mt-0.5 truncate text-helper text-slate-500">{outlet}</div>}
        {children}
      </div>
      <RowChevron />
    </Link>
  </li>
);

const GroupHeading = ({ children, count, to }) => (
  <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-2">
    <h3 className="text-helper font-semibold text-slate-600">{children}{typeof count === 'number' ? <span className="ml-1.5 font-normal text-slate-500">({count})</span> : null}</h3>
    {to && <Link to={to} className="text-helper font-semibold text-slate-600 underline-offset-2 hover:text-primary-800 hover:underline">View all</Link>}
  </div>
);

const MakerDashboard = () => {
  const { user, selectedOutlet, hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((a) => a + 1);
  const outletId = selectedOutlet?._id;
  const assigned = (user?.outletAccess || []).length > 0;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setData(null);
      const scope = outletId ? { outletId } : {};
      const [stats, sentBack, saved, recent] = await Promise.allSettled([
        API.get('/reports/dashboard', { params: scope }),
        API.get('/dsr', { params: { ...scope, limit: 4, status: 'SENT_BACK', sort: 'businessDate' } }),
        API.get('/dsr', { params: { ...scope, limit: 4, status: 'SAVED', sort: 'businessDate' } }),
        API.get('/dsr', { params: { ...scope, limit: 6, sort: '-createdAt' } }),
      ]);
      if (cancelled) return;
      const part = (x, fallback) => (x.status === 'fulfilled'
        ? { value: x.value.data.data, error: '' }
        : { value: null, error: errMsg(x.reason, fallback) });
      setData({
        stats: part(stats, 'Failed to load the dashboard'),
        sentBack: part(sentBack, 'Failed to load sent back DSRs'),
        saved: part(saved, 'Failed to load saved drafts'),
        recent: part(recent, 'Failed to load recent DSRs'),
      });
    };
    load();
    return () => { cancelled = true; };
  }, [outletId, attempt]);

  const loading = !data;
  const stats = data?.stats.value;
  const kpi = stats?.kpi;
  const tiles = makerTiles(kpi, hasPermission);
  const missing = missingSummary(kpi);
  const missingWindow = stats?.missingWindow;
  const reports = reportLinks(hasPermission);
  const canCreate = hasPermission('DSR_CREATE') && Boolean(selectedOutlet);
  const outletName = selectedOutlet ? outletDisplay(selectedOutlet).name : '';
  const multiOutlet = (user?.outletAccess || []).length > 1;
  const outletOf = (r) => outletDisplay(dsrOutlet(r));
  const link = (r) => makerRecordLink(r, hasPermission);

  const sentBack = data?.sentBack.value?.records || [];
  const sentBackTotal = data?.sentBack.value?.pagination?.total ?? sentBack.length;
  const drafts = data?.saved.value?.records || [];
  const draftsTotal = data?.saved.value?.pagination?.total ?? drafts.length;
  const recent = data?.recent.value?.records || [];
  const workError = data?.sentBack.error || data?.saved.error;

  return (
    <div className="space-y-5">
      <DashboardHeader
        title="Dashboard"
        subtitle={
          <>
            {outletName ? <span className="inline-flex max-w-full items-center gap-1.5 align-bottom font-medium text-slate-700"><Store className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /><span className="truncate">{outletName}</span></span> : 'Your daily sales reports'}
            {missingWindow?.today ? ` · Business date ${fmtDate(missingWindow.today)}` : ''}
          </>
        }
        actions={canCreate && <Link to="/outlet/dsr/new" className="btn-primary"><Plus className="h-4 w-4" aria-hidden="true" /> New DSR</Link>}
      />

      {!assigned && (
        <div role="note" className="card px-5 py-4 text-body text-slate-700">
          No outlet is assigned to your account yet, so there are no DSRs to show. Ask an administrator to assign your outlet.
        </div>
      )}

      <section aria-labelledby="my-dsrs">
        <h2 id="my-dsrs" className="sr-only">{outletName ? `DSRs of ${outletName}` : 'Your DSRs'} by status</h2>
        <KpiRow tiles={tiles} loading={loading} error={data?.stats.error} onRetry={retry} />
        {missing && (
          <p className="mt-3 flex items-start gap-2 px-1 text-helper text-slate-600">
            <span className={`mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full ${missing.tone === 'attention' ? 'bg-amber-500' : 'bg-primary-600'}`} aria-hidden="true" />
            <span>
              {missing.text}
              {missingWindow && <span className="text-slate-500"> Checked {fmtDate(missingWindow.from)} – {fmtDate(missingWindow.to)}.</span>}
              {missing.tone === 'attention' && hasPermission('REPORT_READ') && (
                <> <Link to="/reports?tab=missing" className="whitespace-nowrap font-semibold text-slate-800 underline underline-offset-2 hover:text-primary-800">See the dates</Link></>
              )}
            </span>
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-12">
        {/* Right column at xl, first in source order so the work comes first when the columns stack */}
        <div className="contents xl:col-span-4 xl:col-start-9 xl:row-start-1 xl:flex xl:flex-col xl:gap-5">
          <Card
            id="your-work"
            className="md:col-span-2"
            title="Your work"
            subtitle={multiOutlet ? 'For the outlet selected in the header, oldest first' : 'Oldest business date first'}
          >
            {loading ? <Loading /> : workError ? <Failed message={workError} onRetry={retry} /> : sentBack.length === 0 && drafts.length === 0 ? (
              <Note>All caught up — nothing is sent back and no draft is waiting.</Note>
            ) : (
              <div className="pb-2">
                {sentBack.length > 0 && (
                  <>
                    <GroupHeading count={sentBackTotal} to={sentBackTotal > sentBack.length ? '/outlet/dsr?status=SENT_BACK' : null}>Sent back · correct and resubmit</GroupHeading>
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                      {sentBack.map((r) => (
                        <WorkRow
                          key={r._id}
                          r={r}
                          to={link(r)}
                          outlet={multiOutlet ? outletOf(r).name : ''}
                          label={`Sent back DSR for ${fmtDate(r.businessDate)}${r.sendBackReason ? `. Reason: ${reasonPreview(r.sendBackReason, 140)}` : ''}. Open to correct and resubmit`}
                        >
                          <div className="mt-1.5 flex items-start gap-2">
                            <span className={`${CHIP} shrink-0 border-amber-200 bg-amber-50 text-amber-800`}>Sent back</span>
                            {r.sendBackReason && <span className="line-clamp-2 min-w-0 text-helper text-slate-600" title={r.sendBackReason}>{reasonPreview(r.sendBackReason, 140)}</span>}
                          </div>
                        </WorkRow>
                      ))}
                    </ul>
                  </>
                )}
                {drafts.length > 0 && (
                  <>
                    <GroupHeading count={draftsTotal} to={draftsTotal > drafts.length ? '/outlet/dsr?status=SAVED' : null}>Saved drafts · continue and submit</GroupHeading>
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                      {drafts.map((r) => (
                        <WorkRow key={r._id} r={r} to={link(r)} outlet={multiOutlet ? outletOf(r).name : ''} label={`Saved draft for ${fmtDate(r.businessDate)}. Open to continue`}>
                          <div className="mt-1.5"><span className={`${CHIP} border-slate-200 text-slate-500`}>Draft</span></div>
                        </WorkRow>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </Card>

          {reports.length > 0 && (
            <Card id="reports" title="Reports" subtitle="Revenue and collection breakdowns">
              <ReportLinkList reports={reports} />
            </Card>
          )}
        </div>

        <div className="contents xl:col-span-8 xl:col-start-1 xl:row-start-1 xl:flex xl:flex-col xl:gap-5">
          <RevenueCard className="md:col-span-2" stats={stats} loading={loading} />

          <Card
            id="recent-dsrs"
            className="md:col-span-2"
            title="Recent DSRs"
            subtitle="Latest created"
            action={hasPermission('DSR_READ') && <PillLink to="/outlet/dsr">View all</PillLink>}
          >
            {loading ? <Loading /> : data.recent.error ? <Failed message={data.recent.error} onRetry={retry} /> : recent.length === 0 ? (
              <div className="px-5 pb-5 pt-1">
                <p className="text-table text-slate-500">No DSR has been recorded{outletName ? ` for ${outletName}` : ''} yet.</p>
                {canCreate && <Link to="/outlet/dsr/new" className="btn-secondary mt-3"><Plus className="h-4 w-4" aria-hidden="true" /> Create the first DSR</Link>}
              </div>
            ) : (
              <RecentDsrList records={recent} outletOf={outletOf} linkOf={link} actionText="Open" />
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default MakerDashboard;
