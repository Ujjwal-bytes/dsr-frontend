import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Inbox, AlertCircle, RefreshCw } from 'lucide-react';
import { roleLabel, permissionLabel, actionLabel, actionTone } from '../lib/labels';

// Shared page-level building blocks, so every screen has the same structure and spacing.

// Large title, muted subtitle, actions on the right.
export const PageHeader = ({ title, subtitle, actions, children }) => (
  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
    <div className="min-w-0">
      <h1 className="text-page text-slate-900">{title}</h1>
      {subtitle && <p className="mt-1 text-body text-slate-500">{subtitle}</p>}
      {children}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
  </div>
);

// KPI card. `hero` renders the deep-green variant; `to` adds the small round arrow link in the corner.
export const StatCard = ({ title, value, hint, hero = false, to, loading = false, badge }) => (
  <div className={hero ? 'kpi-card-hero' : 'kpi-card'}>
    <div className="flex items-start justify-between gap-3">
      <h3 className={`text-card font-medium ${hero ? 'text-white' : 'text-slate-800'}`}>{title}</h3>
      {to && (
        <Link
          to={to}
          aria-label={`Open ${title}`}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
            hero ? 'border-white/0 bg-white text-primary-800 hover:bg-primary-50' : 'border-slate-300 text-slate-700 hover:border-primary-400 hover:text-primary-800'
          }`}
        >
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      )}
    </div>
    <div>
      <div className={`font-semibold text-kpi ${hero ? 'text-white' : 'text-slate-900'}`}>{loading ? '–' : value}</div>
      {(hint || badge) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {badge && (
            <span className={`badge ${hero ? 'bg-white/15 text-primary-50' : 'bg-primary-50 text-primary-800'}`}>{badge}</span>
          )}
          {hint && <span className={`text-helper ${hero ? 'text-primary-100' : 'text-slate-500'}`}>{hint}</span>}
        </div>
      )}
    </div>
  </div>
);

// White content card with a heading row (title left, optional action right).
export const SectionCard = ({ title, subtitle, action, children, className = '', bodyClassName = 'p-5' }) => (
  <section className={`card ${className}`}>
    {(title || action) && (
      <div className="flex items-center justify-between gap-3 px-5 pb-0 pt-5">
        <div className="min-w-0">
          {title && <h3 className="text-card font-semibold text-slate-900">{title}</h3>}
          {subtitle && <p className="mt-0.5 text-helper text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
);

export const EmptyState = ({ title = 'No records found', text, icon: Icon = Inbox, className = '' }) => (
  <div className={`flex flex-col items-center justify-center gap-2 px-6 py-12 text-center ${className}`}>
    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Icon className="h-5 w-5" /></span>
    <span className="text-body font-semibold text-slate-700">{title}</span>
    {text && <span className="max-w-xs text-helper text-slate-500">{text}</span>}
  </div>
);

export const LoadingState = ({ text = 'Loading…', className = '' }) => (
  <div role="status" className={`flex items-center justify-center gap-2.5 px-6 py-12 text-helper text-slate-500 ${className}`}>
    <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /> {text}
  </div>
);

// Small round pill link used for "View all" style actions inside cards.
export const PillLink = ({ to, children }) => (
  <Link to={to} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-300 px-3 py-1.5 text-helper font-semibold text-slate-700 transition-colors hover:border-primary-400 hover:text-primary-800">
    {children}
  </Link>
);

// Error state for a page or table that failed to load (never leave a blank area or a misleading "no records").
export const ErrorState = ({ message = 'Something went wrong while loading this data.', onRetry, className = '' }) => (
  <div role="alert" className={`flex flex-col items-center justify-center gap-3 px-6 py-12 text-center ${className}`}>
    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600"><AlertCircle className="h-5 w-5" /></span>
    <div>
      <div className="text-body font-semibold text-slate-800">Could not load the data</div>
      <div className="mt-1 max-w-sm text-helper text-slate-500">{message}</div>
    </div>
    {onRetry && <button type="button" className="btn-secondary" onClick={onRetry}><RefreshCw className="h-4 w-4" /> Try again</button>}
  </div>
);

// Role as a readable pill ("Outlet Maker"), never the stored code.
export const RoleBadge = ({ role }) => (
  <span className="badge bg-slate-100 text-slate-700">{roleLabel(role)}</span>
);

// One permission as a chip ("Report Read"). The stored code is kept as the tooltip for administrators.
export const PermissionChip = ({ code }) => (
  <span className="badge bg-slate-100 font-medium text-slate-700" title={code}>{permissionLabel(code)}</span>
);

const ACTION_TONES = {
  success: 'bg-primary-100 text-primary-800',
  warning: 'bg-amber-50 text-amber-800',
  danger: 'bg-rose-50 text-rose-700',
  neutral: 'bg-slate-100 text-slate-700',
};
// Audit action as a readable pill ("DSR Posted"); the underlying action value is unchanged.
export const ActionBadge = ({ action }) => (
  <span className={`badge whitespace-nowrap ${ACTION_TONES[actionTone(action)]}`} title={action}>{actionLabel(action)}</span>
);
