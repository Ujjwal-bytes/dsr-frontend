import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Eye } from 'lucide-react';
import API from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { PillLink } from '../../components/ui';
import {
  Card, Note, Loading, Failed, Unavailable, RowChevron, ROW_LINK, DashboardHeader, StatusDistribution, ReportLinkList, RevenueCard, RecentDsrList,
} from '../../components/DashboardKit';
import { fmtDate, errMsg } from '../../lib/format';
import { dsrOutlet } from '../../lib/labels';
import { outletDisplay } from '../../lib/reportsView';
import { actionTiles, statusRows, totalDsrs, dsrRecordLink, withShares } from '../../lib/adminDashboard';
import { allReportLinks } from '../../lib/roleDashboard';

// Viewer dashboard: read-only. No action cards and no buttons for workflows the role cannot perform; the workflow figures are shown as
// information that opens the matching report.
//   left:  Revenue overview, Recent DSRs.
//   right: DSRs by status, Workflow at a glance, Reports.

const WorkflowList = ({ tiles }) => (
  <ul className="divide-y divide-slate-100 border-t border-slate-100 pb-2">
    {tiles.map((t) => {
      const inner = (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-table text-slate-700">{t.title}</span>
            <span className="block truncate text-helper text-slate-500">{t.detail}</span>
          </span>
          <span className="text-table font-semibold text-slate-900">{typeof t.value === 'number' ? t.value : '–'}</span>
          {t.to ? <RowChevron /> : <span className="w-4" />}
        </>
      );
      const row = 'flex items-center gap-3 px-5 py-2.5';
      return (
        <li key={t.key}>
          {t.to ? <Link to={t.to} className={`${row} ${ROW_LINK}`} aria-label={`${t.title}: ${t.value}. ${t.detail}. Open report`}>{inner}</Link> : <div className={row}>{inner}</div>}
        </li>
      );
    })}
  </ul>
);

const ViewerDashboard = () => {
  const { hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((a) => a + 1);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setData(null);
      const [stats, recent] = await Promise.allSettled([
        API.get('/reports/dashboard'),
        API.get('/dsr', { params: { limit: 6, sort: '-createdAt' } }),
      ]);
      if (cancelled) return;
      const part = (x, fallback) => (x.status === 'fulfilled'
        ? { value: x.value.data.data, error: '' }
        : { value: null, error: errMsg(x.reason, fallback) });
      setData({ stats: part(stats, 'Failed to load the dashboard'), recent: part(recent, 'Failed to load recent DSRs') });
    };
    load();
    return () => { cancelled = true; };
  }, [attempt]);

  const loading = !data;
  const stats = data?.stats.value;
  const kpi = stats?.kpi;
  const statuses = withShares(statusRows(kpi, hasPermission));
  const workflow = actionTiles(kpi, hasPermission).map((t) => ({ ...t, detail: typeof t.value === 'number' ? t.detail : 'Not available' }));
  const reports = allReportLinks(hasPermission);
  const canList = hasPermission('DSR_READ');
  const recent = data?.recent.value?.records || [];
  const today = stats?.missingWindow?.today;
  const outletOf = (r) => outletDisplay(dsrOutlet(r));

  return (
    <div className="space-y-5">
      <DashboardHeader
        title="Dashboard"
        subtitle={<>DSRs and reports in your scope{today ? ` · Business date ${fmtDate(today)}` : ''}</>}
        actions={
          <>
            {canList && <Link to="/outlet/dsr" className="btn-secondary">DSR List</Link>}
            {hasPermission('REPORT_READ') && <Link to="/reports" className="btn-primary"><BarChart3 className="h-4 w-4" aria-hidden="true" /> Reports</Link>}
          </>
        }
      />
      <p className="-mt-2 inline-flex items-center gap-1.5 text-helper text-slate-500">
        <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View-only access: you can open DSRs and reports, but not change them.
      </p>

      {data?.stats.error && <div className="card"><Failed message={data.stats.error} onRetry={retry} /></div>}

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-12">
        <div className="contents xl:col-span-8 xl:col-start-1 xl:row-start-1 xl:flex xl:flex-col xl:gap-5">
          <RevenueCard className="md:col-span-2" stats={stats} loading={loading} />

          <Card
            id="recent-dsrs"
            className="md:col-span-2"
            title="Recent DSRs"
            subtitle="Latest created"
            action={canList && <PillLink to="/outlet/dsr">View all</PillLink>}
          >
            {loading ? <Loading /> : data.recent.error ? <Failed message={data.recent.error} onRetry={retry} /> : recent.length === 0 ? (
              <Note>No DSR records yet.</Note>
            ) : (
              <RecentDsrList records={recent} outletOf={outletOf} linkOf={dsrRecordLink} />
            )}
          </Card>
        </div>

        <div className="contents xl:col-span-4 xl:col-start-9 xl:row-start-1 xl:flex xl:flex-col xl:gap-5">
          <Card id="dsr-status" title="DSRs by status" subtitle={kpi ? `All time · ${totalDsrs(kpi)} DSRs` : 'All time'}>
            {loading ? <Loading /> : !kpi ? <Unavailable /> : <StatusDistribution rows={statuses} />}
          </Card>

          <Card id="workflow" title="Workflow at a glance" subtitle="DSRs waiting at each stage">
            {loading ? <Loading /> : !kpi ? <Unavailable /> : <WorkflowList tiles={workflow} />}
          </Card>

          {reports.length > 0 && (
            <Card id="reports" className="md:col-span-2 xl:col-span-1" title="Reports" subtitle="Sales and workflow reports">
              <ReportLinkList reports={reports} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default ViewerDashboard;
