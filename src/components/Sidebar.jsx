import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FilePlus2, FileText, ClipboardCheck, BarChart3, FileCog, Users, ShieldCheck, Database,
  ScrollText, LogOut, ChevronDown, Store, Receipt, Package, Wallet, Contact, Percent, BookOpen, Building2, Briefcase, MapPin, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import API from '../lib/api';
import { NAV_VISIBLE } from '../lib/hiddenModules';
import { canUseVerificationQueue } from '../lib/access';

export const Logo = ({ className = '' }) => (
  <div className={`flex items-center gap-3 ${className}`}>
    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-700 text-white shadow-sm">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 4h6a8 8 0 0 1 0 16H5z" />
        <path d="M9 9h2.5a3 3 0 0 1 0 6H9" />
      </svg>
    </span>
    <span className="text-card font-bold tracking-tight text-slate-900">DSR Portal</span>
  </div>
);

const SectionLabel = ({ children }) => (
  <div className="px-4 pb-2 text-caption font-semibold uppercase tracking-wider text-slate-400">{children}</div>
);

// Active item: bold text, green icon and a green indicator bar on the panel's left edge.
const navClass = ({ isActive }) =>
  `group relative flex items-center gap-3 rounded-control px-4 py-2.5 text-body transition-colors ${
    isActive ? 'font-semibold text-slate-900' : 'font-medium text-slate-500 hover:bg-panel hover:text-slate-900'
  }`;

const Item = ({ to, icon: Icon, children, end, onNavigate }) => (
  <NavLink to={to} end={end} className={navClass} onClick={onNavigate}>
    {({ isActive }) => (
      <>
        {isActive && <span className="absolute -left-4 top-1/2 h-7 w-1.5 -translate-y-1/2 rounded-r-full bg-primary-700" aria-hidden="true" />}
        <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-primary-700' : 'text-slate-400 group-hover:text-slate-600'}`} />
        <span className="truncate">{children}</span>
      </>
    )}
  </NavLink>
);

const MASTERS = [
  { to: '/admin/outlets', label: 'Outlets', icon: Store, perm: 'OUTLET_READ' },
  { to: '/admin/revenue-heads', label: 'Revenue Heads', icon: Receipt, perm: 'REVENUE_HEAD_READ' },
  { to: '/admin/item-masters', label: 'Items', icon: Package, perm: 'ITEM_MASTER_READ' },
  { to: '/admin/collection-modes', label: 'Collection Modes', icon: Wallet, perm: 'COLLECTION_MODE_READ' },
  { to: '/admin/customers', label: 'Customers', icon: Contact, perm: 'CUSTOMER_READ' },
  { to: '/admin/tax-codes', label: 'Tax Codes', icon: Percent, perm: 'TAX_CODE_READ' },
  { to: '/admin/gl-masters', label: 'GL Accounts', icon: BookOpen, perm: 'GL_READ' },
  { to: '/admin/business-areas', label: 'Business Areas', icon: Building2, perm: 'BUSINESS_AREA_READ' },
  { to: '/admin/brands', label: 'Brands', icon: Briefcase, perm: 'BRAND_READ' },
  { to: '/admin/locations', label: 'Locations', icon: MapPin, perm: 'LOCATION_READ' },
];

// `onNavigate` closes the mobile drawer after a link is followed.
const Sidebar = ({ onNavigate, onClose }) => {
  const { user, hasPermission, logout } = useAuth();
  const { pathname } = useLocation();
  const roleCode = user?.roleCode;
  const isAdminArea = roleCode === 'ADMIN' || hasPermission('USER_READ');
  const masters = MASTERS.filter((m) => hasPermission(m.perm));
  const mastersActive = masters.some((m) => pathname.startsWith(m.to));
  const [mastersOpen, setMastersOpen] = useState(mastersActive);
  // The environment card shows the database the API is ACTUALLY connected to (it used to be hard-coded to dsr_management, so a test or
  // other environment looked like the live one). Name and host come from the Admin-only diagnostics; the public health check only says
  // whether the database is connected.
  const [db, setDb] = useState(null);
  useEffect(() => {
    if (!isAdminArea) return undefined;
    let cancelled = false;
    API.get(roleCode === 'ADMIN' ? '/health/details' : '/health').then((res) => { if (!cancelled) setDb(res.data.data.database || null); }).catch(() => { if (!cancelled) setDb({ connected: false }); });
    return () => { cancelled = true; };
  }, [isAdminArea, roleCode]);

  return (
    <aside className="flex h-full w-[248px] flex-col bg-white" aria-label="Main navigation">
      <div className="flex items-center justify-between px-1 pb-6 pt-1">
        <Logo />
        {onClose && (
          <button onClick={onClose} aria-label="Close menu" title="Close menu" className="btn-icon lg:hidden"><X className="h-4 w-4" /></button>
        )}
      </div>

      <nav className="-ml-4 flex-1 space-y-6 overflow-y-auto pl-4 pr-1" aria-label="Sections">
        <div>
          <SectionLabel>Menu</SectionLabel>
          <div className="space-y-0.5">
            <Item to="/dashboard" icon={LayoutDashboard} onNavigate={onNavigate}>Dashboard</Item>
            {hasPermission('DSR_CREATE') && (
              <Item to="/outlet/dsr/new" icon={FilePlus2} onNavigate={onNavigate}>New DSR</Item>
            )}
            {/* Each link needs the permission its route guard checks (App.jsx), so none leads to an access-denied page. */}
            {hasPermission('DSR_READ') && <Item to="/outlet/dsr" end icon={FileText} onNavigate={onNavigate}>DSR List</Item>}
            {canUseVerificationQueue(hasPermission) && (
              <Item to="/checker/verification" icon={ClipboardCheck} onNavigate={onNavigate}>Verification Queue</Item>
            )}
            {hasPermission('REPORT_READ') && <Item to="/reports" icon={BarChart3} onNavigate={onNavigate}>Reports</Item>}
          </div>
        </div>

        {isAdminArea && (
          <div>
            <SectionLabel>Administration</SectionLabel>
            <div className="space-y-0.5">
              {hasPermission('TEMPLATE_READ') && <Item to="/admin/templates" icon={FileCog} onNavigate={onNavigate}>Templates</Item>}
              {hasPermission('USER_READ') && <Item to="/admin/users" icon={Users} onNavigate={onNavigate}>Users</Item>}
              {/* Same rule as the /admin/roles route guard (Admin only), so the link never leads to an access-denied page. */}
              {NAV_VISIBLE.roleMaster && roleCode === 'ADMIN' && hasPermission('ROLE_READ') && <Item to="/admin/roles" icon={ShieldCheck} onNavigate={onNavigate}>Roles</Item>}

              {masters.length > 0 && (
                <div>
                  <button
                    type="button"
                    aria-expanded={mastersOpen}
                    onClick={() => setMastersOpen((o) => !o)}
                    className={`group relative flex w-full items-center gap-3 rounded-control px-4 py-2.5 text-left text-body transition-colors ${
                      mastersActive ? 'font-semibold text-slate-900' : 'font-medium text-slate-500 hover:bg-panel hover:text-slate-900'
                    }`}
                  >
                    {mastersActive && <span className="absolute -left-4 top-1/2 h-7 w-1.5 -translate-y-1/2 rounded-r-full bg-primary-700" aria-hidden="true" />}
                    <Database className={`h-[18px] w-[18px] shrink-0 ${mastersActive ? 'text-primary-700' : 'text-slate-400 group-hover:text-slate-600'}`} />
                    <span className="flex-1">Masters</span>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${mastersOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {mastersOpen && (
                    <div className="ml-[26px] mt-0.5 space-y-0.5 border-l border-slate-200 pl-2">
                      {masters.map((m) => (
                        <NavLink
                          key={m.to}
                          to={m.to}
                          onClick={onNavigate}
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 rounded-control px-3 py-2 text-helper transition-colors ${
                              isActive ? 'bg-panel font-semibold text-primary-800' : 'font-medium text-slate-500 hover:bg-panel hover:text-slate-900'
                            }`
                          }
                        >
                          <m.icon className="h-4 w-4 shrink-0" /> {m.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {NAV_VISIBLE.auditLog && hasPermission('AUDIT_READ') && <Item to="/admin/audit" icon={ScrollText} onNavigate={onNavigate}>Audit Log</Item>}
            </div>
          </div>
        )}

        <div>
          <SectionLabel>General</SectionLabel>
          <button
            type="button"
            onClick={logout}
            className="group flex w-full items-center gap-3 rounded-control px-4 py-2.5 text-left text-body font-medium text-slate-500 transition-colors hover:bg-panel hover:text-slate-900"
          >
            <LogOut className="h-[18px] w-[18px] shrink-0 text-slate-400 group-hover:text-slate-600" />
            Logout
          </button>
        </div>
      </nav>

      {/* Environment card (decorative pattern is pure CSS); administrators only */}
      {isAdminArea && <div
        className="relative mt-4 hidden overflow-hidden rounded-card bg-forest-800 p-4 text-white [@media(min-height:900px)]:block"
        style={{ backgroundImage: 'radial-gradient(circle at 85% 0%, rgba(77,174,123,0.35) 0, transparent 55%), radial-gradient(circle at 0% 100%, rgba(42,148,96,0.3) 0, transparent 50%)' }}
      >
        <span className="badge bg-white/15 text-primary-100">LOCAL</span>
        <div className="mt-3 text-body font-semibold leading-snug">MongoDB database</div>
        <div className="mt-0.5 text-caption text-primary-100">{db === null ? 'Checking…' : db.connected ? (db.name ? `${db.name} · ${db.host}` : 'Connected') : 'Not connected'}</div>
      </div>}
    </aside>
  );
};

export default Sidebar;
