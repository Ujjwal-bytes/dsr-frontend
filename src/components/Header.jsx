import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Menu, Store, CalendarDays, ChevronRight, Plus, ClipboardCheck } from 'lucide-react';
import API from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { canUseVerificationQueue } from '../lib/access';
import { duplicateNames, outletDisplay } from '../lib/reportsView';
import { breadcrumbFor } from '../config/routeTitles';
import { headerDate, quickAction, queueBadge, profileRole } from '../lib/headerNav';

const POLL_MS = 60000;

// Header bar. Left: menu button (mobile), breadcrumb (config/routeTitles.js) and today's date in India.
// Right: outlet switcher, the role's quick action (lib/headerNav.js), attention bell, user with their role.
const Header = ({ onMenu }) => {
  const { user, selectedOutlet, switchOutlet, hasPermission } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [attention, setAttention] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const assignedOutlets = user?.outletAccess || [];
  // Outlets by name; the code is added only where two assigned outlets share a name (and is always in the tooltip).
  const sameName = duplicateNames(assignedOutlets);
  const outletName = (o) => `${outletDisplay(o, sameName).name}${o.provisionalLocation === true ? ' · provisional location' : ''}`;
  const isChecker = canUseVerificationQueue(hasPermission); // the checker bell opens the Verification Queue
  // The maker bell opens the DSR List and counts from /reports/dashboard, both of which need DSR_READ.
  const isMaker = !isChecker && hasPermission('DSR_UPDATE') && hasPermission('DSR_READ');
  const bellTarget = isChecker ? '/checker/verification' : '/outlet/dsr?status=SENT_BACK';
  const bellLabel = isChecker ? 'submitted DSRs in the verification queue' : 'DSRs sent back for correction';

  // The bell counts what needs this user's action: submitted DSRs (checker) or sent-back DSRs (maker).
  useEffect(() => {
    if (!isChecker && !isMaker) return undefined;
    let stop = false;
    const load = async () => {
      try {
        const res = await API.get('/reports/dashboard');
        if (!stop) setAttention(isChecker ? res.data.data.kpi.submitted : res.data.data.kpi.sentBack);
      } catch {
        /* the bell is informational; a failed refresh must not disturb the page */
      }
    };
    load();
    const t = setInterval(load, POLL_MS);
    return () => { stop = true; clearInterval(t); };
  }, [isChecker, isMaker]);

  // The date rolls over at midnight in India even if the tab stays open.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const trail = breadcrumbFor(pathname);
  const action = quickAction(user, hasPermission, pathname);
  // "Open queue" reuses the bell's count: for a checker that is the number of SUBMITTED DSRs (no extra request).
  const badge = action?.key === 'queue' ? queueBadge(attention) : null;
  const ActionIcon = action?.key === 'queue' ? ClipboardCheck : Plus;
  const actionTitle = action ? `${action.label}${badge ? ` (${attention} submitted DSR${attention === 1 ? '' : 's'} waiting)` : ''}` : '';
  const role = profileRole(user);

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:px-6 lg:px-8">
      <button onClick={onMenu} aria-label="Open menu" title="Open menu" className="btn-icon lg:hidden"><Menu className="h-4 w-4" /></button>

      {/* Where the user is (small: every page has its own large heading) and today's date. Phones show only the last part of the
          breadcrumb; the date is hidden on phones and between 1024 and 1279px, where the sidebar leaves the least room. */}
      {/* h-11 = the 44px of the search box this replaced, so the header keeps its height (69px). */}
      <div className="flex h-11 min-w-0 flex-1 items-center gap-3">
        {trail.length > 0 && (
          <nav aria-label="Breadcrumb" className="min-w-[4rem]">
            <ol className="flex min-w-0 items-center gap-1.5 text-table">
              {trail.map((label, i) => (i === trail.length - 1 ? (
                <li key={label} aria-current="page" className="min-w-0 truncate font-semibold text-slate-800">{label}</li>
              ) : (
                <li key={label} className="hidden shrink-0 items-center gap-1.5 text-slate-500 sm:flex">
                  {label}
                  <ChevronRight className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                </li>
              )))}
            </ol>
          </nav>
        )}
        <span className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap border-l border-slate-200 pl-3 text-helper text-slate-400 md:flex lg:hidden xl:flex" title="Today (India time)">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{headerDate(now)}</span>
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
        {assignedOutlets.length > 0 && (
          <label className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-3 pr-2 md:flex">
            <Store className="h-4 w-4 text-primary-700" />
            <span className="sr-only">Active outlet</span>
            <select
              value={selectedOutlet ? selectedOutlet._id : ''}
              onChange={(e) => {
                const target = assignedOutlets.find((o) => o._id === e.target.value);
                if (target) switchOutlet(target);
              }}
              className="max-w-[150px] cursor-pointer truncate xl:max-w-[210px] bg-transparent text-helper font-semibold text-slate-800 focus:outline-none"
              title={selectedOutlet ? outletDisplay(selectedOutlet).code : undefined}
            >
              {assignedOutlets.map((o) => (
                <option key={o._id} value={o._id}>{outletName(o)}</option>
              ))}
            </select>
          </label>
        )}

        {action && (
          <Link
            to={action.to}
            className="btn-primary relative h-10 w-10 shrink-0 px-0 sm:w-auto sm:px-4"
            aria-label={actionTitle}
            title={actionTitle}
          >
            <ActionIcon className="h-4 w-4" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">{action.label}</span>
            {badge && (
              <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold text-primary-800 ring-2 ring-primary-700 sm:static sm:ring-0" aria-hidden="true">
                {badge}
              </span>
            )}
          </Link>
        )}

        {(isChecker || isMaker) && (
          <button
            onClick={() => navigate(bellTarget)}
            className="btn-icon relative h-10 w-10"
            aria-label={`${attention} ${bellLabel}`}
            title={`${attention} ${bellLabel}`}
          >
            <Bell className="h-[18px] w-[18px]" />
            {attention > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary-700 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                {attention > 99 ? '99+' : attention}
              </span>
            )}
          </button>
        )}

        {/* The role under the name; the email is only in the tooltip. */}
        <div className="flex min-w-0 items-center gap-3 pl-1" title={[user?.name, role, user?.email].filter(Boolean).join(' · ')}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-100 text-body font-bold text-primary-800" aria-hidden="true">
            {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
          </span>
          <div className="hidden min-w-0 max-w-[160px] leading-tight xl:block">
            <div className="truncate text-body font-semibold text-slate-900">{user?.name}</div>
            <div className="truncate text-helper text-slate-500" data-testid="header-role">{role}</div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
