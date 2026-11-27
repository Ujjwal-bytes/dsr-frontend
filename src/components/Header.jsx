import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Bell, Menu, Store } from 'lucide-react';
import API from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { canUseVerificationQueue } from '../lib/access';
import { duplicateNames, outletDisplay } from '../lib/reportsView';

const POLL_MS = 60000;

// Rounded header bar: menu button (mobile), global search, outlet switcher, attention bell, user.
const Header = ({ onMenu }) => {
  const { user, selectedOutlet, switchOutlet, hasPermission } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [attention, setAttention] = useState(0);
  const searchRef = useRef(null);

  const assignedOutlets = user?.outletAccess || [];
  // Outlets by name; the code is added only where two assigned outlets share a name (and is always in the tooltip).
  const sameName = duplicateNames(assignedOutlets);
  const outletName = (o) => `${outletDisplay(o, sameName).name}${o.provisionalLocation === true ? ' · provisional location' : ''}`;
  const canSearchDsrs = hasPermission('DSR_READ'); // the same permission that guards /outlet/dsr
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

  // "/" focuses the search box unless the user is typing in a field.
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (e.key === '/' && searchRef.current && !['input', 'textarea', 'select'].includes(tag) && !e.target.isContentEditable) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = (e) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/outlet/dsr?search=${encodeURIComponent(q)}` : '/outlet/dsr');
  };

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:px-6 lg:px-8">
      <button onClick={onMenu} aria-label="Open menu" title="Open menu" className="btn-icon lg:hidden"><Menu className="h-4 w-4" /></button>

      {/* The search opens the DSR List, so it is offered only to users who may open it (otherwise an empty spacer keeps the layout). */}
      {!canSearchDsrs ? <div className="min-w-0 flex-1" /> : (
      <form onSubmit={submit} role="search" className="relative min-w-0 flex-1 sm:max-w-md">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search DSRs by outlet or collection no."
          aria-label="Search DSRs"
          className="w-full rounded-full border border-slate-200 bg-slate-50 py-2.5 pl-11 pr-12 text-body text-slate-800 placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20"
        />
        <kbd className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-caption font-semibold text-slate-500 sm:block">/</kbd>
      </form>
      )}

      <div className="ml-auto flex items-center gap-2.5 sm:gap-3">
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
              className="max-w-[210px] cursor-pointer truncate bg-transparent text-helper font-semibold text-slate-800 focus:outline-none"
              title={selectedOutlet ? outletDisplay(selectedOutlet).code : undefined}
            >
              {assignedOutlets.map((o) => (
                <option key={o._id} value={o._id}>{outletName(o)}</option>
              ))}
            </select>
          </label>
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

        <div className="flex items-center gap-3 pl-1">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-100 text-body font-bold text-primary-800" aria-hidden="true">
            {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
          </span>
          <div className="hidden min-w-0 leading-tight sm:block">
            <div className="truncate text-body font-semibold text-slate-900">{user?.name}</div>
            <div className="truncate text-helper text-slate-500">{user?.email}</div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
