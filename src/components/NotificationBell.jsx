import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronRight, X } from 'lucide-react';
import API from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { fmtDate } from '../lib/format';
import { ageText, bellBadge, bellLabel, itemStatus, itemTarget, panelPlacement, viewAllTarget } from '../lib/bellNotifications';

const POLL_MS = 60000;

// The bell's data: GET /api/notifications on load and every 60 seconds (only for a user who has a bell). Errors keep the last data: the bell
// is informational and a failed refresh must not disturb the page.
export const useBellData = (kind) => {
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    try {
      const res = await API.get('/notifications');
      setData(res.data.data);
    } catch { /* keep what we had */ }
  }, []);
  useEffect(() => {
    if (!kind) { setData(null); return undefined; }
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [kind, load]);
  return { data, reload: load };
};

const TONE = {
  red: { dot: 'bg-rose-500', count: 'bg-rose-50 text-rose-700', pill: 'bg-rose-50 text-rose-700' },
  amber: { dot: 'bg-amber-500', count: 'bg-amber-50 text-amber-800', pill: 'bg-amber-50 text-amber-800' },
};

const outletText = (item) => (item.outletName && item.outletName !== item.outletCode ? `${item.outletName} · ${item.outletCode}` : item.outletCode || '');

// Bell button + a small dropdown panel (not a modal), grouped by type, at most 10 items per group, each opening its DSR (or SAP posting).
const NotificationBell = ({ data, reload }) => {
  const { user, hasPermission, switchOutlet } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const rootRef = useRef(null);
  const panelRef = useRef(null);

  // Tap/click outside (the panel is portalled, so check it and the bell) or Esc closes it.
  useEffect(() => {
    if (!open) return undefined;
    const inside = (t) => (rootRef.current && rootRef.current.contains(t)) || (panelRef.current && panelRef.current.contains(t));
    const onDown = (e) => { if (!inside(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Place the panel before paint, and again when the screen size changes or the page scrolls.
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return undefined; }
    const measure = () => {
      const btn = rootRef.current;
      if (!btn) return;
      const header = btn.closest('header');
      const b = btn.getBoundingClientRect();
      setPlace(panelPlacement(window.innerWidth, window.innerHeight, b, header ? header.getBoundingClientRect().bottom : b.bottom));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [open]);

  // Phones: the page behind does not scroll while the panel is open.
  const mobile = !!place?.mobile;
  useEffect(() => {
    if (!open || !mobile) return undefined;
    const { body, documentElement: html } = document;
    const prev = [body.style.overflow, html.style.overflow];
    body.style.overflow = 'hidden';
    html.style.overflow = 'hidden';
    return () => { [body.style.overflow, html.style.overflow] = prev; };
  }, [open, mobile]);

  const red = data ? data.redCount : 0;
  const badge = bellBadge(red);
  const groups = (data?.groups || []).filter((g) => g.count > 0);

  const toggle = () => { setOpen((o) => !o); if (!open) reload(); };
  const go = (target) => {
    if (target.switchTo) {
      const outlet = (user?.outletAccess || []).find((o) => String(o._id) === String(target.switchTo));
      if (outlet) switchOutlet(outlet);
    }
    setOpen(false);
    navigate(target.to);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={toggle}
        className="btn-icon relative h-10 w-10"
        aria-label={bellLabel(red)}
        title={bellLabel(red)}
        aria-haspopup="true"
        aria-expanded={open}
        data-testid="notification-bell"
      >
        <Bell className="h-[18px] w-[18px]" />
        {badge && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-white" data-testid="notification-badge">
            {badge}
          </span>
        )}
      </button>

      {open && place && createPortal(
        <div
          ref={panelRef}
          className="fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-overlay"
          style={{ top: place.top, left: place.left, width: place.width, maxHeight: place.maxHeight }}
          role="region"
          aria-label="Notifications"
          data-testid="notification-panel"
          data-mobile={place.mobile ? 'true' : undefined}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 py-2 pl-4 pr-2 sm:py-3 sm:pr-4">
            <span className="min-w-0 text-body font-semibold text-slate-900">Needs your attention</span>
            <div className="flex shrink-0 items-center gap-1">
              {red > 0 && <span className="text-helper text-slate-500">{red} urgent</span>}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn-icon h-11 w-11 sm:hidden"
                aria-label="Close notifications"
                title="Close"
                data-testid="notification-close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
            {!data && <p className="px-4 py-6 text-center text-helper text-slate-500">Loading…</p>}
            {data && groups.length === 0 && <p className="px-4 py-6 text-center text-helper text-slate-500">Nothing pending. You are all caught up.</p>}
            {groups.map((g) => {
              const tone = TONE[g.tone] || TONE.amber;
              const all = viewAllTarget(g, hasPermission);
              return (
                <section key={g.key} className="border-b border-slate-100 last:border-b-0" data-group={g.key} aria-label={g.label}>
                  <div className="flex items-center gap-2 px-4 pb-1 pt-3">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
                    <h3 className="min-w-0 flex-1 break-words text-helper font-semibold uppercase tracking-wide text-slate-600">{g.label}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-caption font-bold ${tone.count}`}>{g.count}</span>
                  </div>
                  <ul className="pb-1">
                    {g.items.map((item, i) => {
                      const target = itemTarget(g.key, item, hasPermission);
                      const body = (
                        <>
                          <div className="min-w-0 flex-1">
                            <div className="break-words text-helper font-medium text-slate-900 [overflow-wrap:anywhere]">
                              {g.key === 'sapPaused' ? (item.reason || 'SAP login failed') : outletText(item)}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-slate-500">
                              {item.businessDate && <span>{fmtDate(item.businessDate)}</span>}
                              <span className={`max-w-full break-words rounded px-1.5 py-px font-medium [overflow-wrap:anywhere] ${tone.pill}`}>{itemStatus(item)}</span>
                            </div>
                          </div>
                          <span className="shrink-0 text-caption text-slate-500">{ageText(item.ageDays)}</span>
                          {target && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />}
                        </>
                      );
                      return (
                        <li key={item.id || `${item.outletId}|${item.businessDate}|${i}`}>
                          {target ? (
                            <button type="button" onClick={() => go(target)} className="flex min-h-[44px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none" data-testid="notification-item">
                              {body}
                            </button>
                          ) : (
                            <div className="flex min-h-[44px] items-center gap-3 px-4 py-2" data-testid="notification-item">{body}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {all && (
                    <div className="px-4 pb-1">
                      <Link to={all} onClick={() => setOpen(false)} className="inline-flex min-h-[44px] items-center text-helper font-semibold text-primary-800 hover:underline">
                        View all{g.count > g.items.length ? ` ${g.count}` : ''}
                      </Link>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default NotificationBell;
