import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FilePlus2, FileText, ClipboardCheck, BarChart3, FileCog, Users, ShieldCheck, Database,
  ScrollText, Send, Mail, LogOut, ChevronDown, Store, Receipt, Package, Wallet, Contact, Percent, BookOpen, Building2, Briefcase, MapPin, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NAV_VISIBLE } from '../lib/hiddenModules';
import { canUseVerificationQueue } from '../lib/access';
import { APP_NAME, LOGO_SRC } from '../config/brand';

// The name is live text in two greens, split before its second capital ("Sales" + "Track"); a name without one is all
// in the first colour. The dark greens are for light backgrounds: on the login page's dark brand panel (`onDark`)
// the name is white and light green so it stays readable.
const NAME_PARTS = APP_NAME.match(/^(.+?)([A-Z].*)$/)?.slice(1) || [APP_NAME, ''];
const NAME_COLORS = { light: ['#145A32', '#2E8B4F'], dark: ['#FFFFFF', '#B8F2C9'] };

// The product logo and name (both from config/brand.js). `onDark` is for the login page's dark green brand panel.
// When the name is shown beside it the image is decorative (alt=""), so screen readers do not read the name twice;
// with `showName={false}` the logo stands alone and carries the name as its alt text.
export const Logo = ({ className = '', onDark = false, showName = true }) => {
  const [first, second] = NAME_COLORS[onDark ? 'dark' : 'light'];
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img
        src={LOGO_SRC}
        alt={showName ? '' : APP_NAME}
        width={40}
        height={40}
        className={`h-10 w-10 shrink-0 rounded-[9px] ${onDark ? 'ring-1 ring-white/25' : 'shadow-sm'}`}
      />
      {showName && (
        <span className="text-card font-bold tracking-tight">
          <span style={{ color: first }}>{NAME_PARTS[0]}</span><span style={{ color: second }}>{NAME_PARTS[1]}</span>
        </span>
      )}
    </div>
  );
};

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
  // The Audit Log follows AUDIT_READ alone (the same rule as its route guard and its API), so it can open the Administration section on its own.
  const showAudit = NAV_VISIBLE.auditLog && hasPermission('AUDIT_READ');
  // SAP Postings: SAP_READ (Admin-only), the same rule as its route guard and its API.
  const showSap = hasPermission('SAP_READ');
  // Email Log: Admin only (role), and only while email is switched on in the backend .env (user.features.emailLog from /api/auth/me): the same
  // rule as its route and its API, which are not found while email is off.
  const showEmailLog = roleCode === 'ADMIN' && Boolean(user?.features?.emailLog);
  const masters = MASTERS.filter((m) => hasPermission(m.perm));
  const mastersActive = masters.some((m) => pathname.startsWith(m.to));
  const [mastersOpen, setMastersOpen] = useState(mastersActive);

  return (
    <aside className="flex h-full w-[248px] flex-col bg-white" aria-label="Main navigation">
      <div className="flex items-center justify-between px-1 pb-6 pt-1">
        <Logo />
        {onClose && (
          <button onClick={onClose} aria-label="Close menu" title="Close menu" className="btn-icon lg:hidden"><X className="h-4 w-4" /></button>
        )}
      </div>

      <nav className="-ml-4 flex-1 space-y-6 overflow-y-auto overscroll-y-contain pl-4 pr-1" aria-label="Sections">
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

        {(isAdminArea || showAudit || showSap || showEmailLog) && (
          <div>
            <SectionLabel>Administration</SectionLabel>
            <div className="space-y-0.5">
              {isAdminArea && hasPermission('TEMPLATE_READ') && <Item to="/admin/templates" icon={FileCog} onNavigate={onNavigate}>Templates</Item>}
              {isAdminArea && hasPermission('USER_READ') && <Item to="/admin/users" icon={Users} onNavigate={onNavigate}>Users</Item>}
              {/* Same rule as the /admin/roles route guard (Admin only), so the link never leads to an access-denied page. */}
              {NAV_VISIBLE.roleMaster && roleCode === 'ADMIN' && hasPermission('ROLE_READ') && <Item to="/admin/roles" icon={ShieldCheck} onNavigate={onNavigate}>Roles</Item>}

              {isAdminArea && masters.length > 0 && (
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

              {showAudit && <Item to="/admin/audit" icon={ScrollText} onNavigate={onNavigate}>Audit Log</Item>}
              {showSap && <Item to="/admin/sap-postings" icon={Send} onNavigate={onNavigate}>SAP Postings</Item>}
              {showEmailLog && <Item to="/admin/email-log" icon={Mail} onNavigate={onNavigate}>Email Log</Item>}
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
    </aside>
  );
};

export default Sidebar;
