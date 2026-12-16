import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './components/Notifications';

import AppShell from './components/AppShell';
import { LoadingState, EmptyState } from './components/ui';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import MasterPage from './pages/admin/MasterPage';
import UserMaster from './pages/admin/UserMaster';
import TemplateManager from './pages/admin/TemplateManager';
import DSREntry from './pages/outlet/DSREntry';
import DSRList from './pages/outlet/DSRList';
import VerificationQueue from './pages/checker/VerificationQueue';
import ReportsPage from './pages/reports/ReportsPage';
import AuditLog from './pages/admin/AuditLog';
import SapPostings from './pages/admin/SapPostings';
import EmailLog from './pages/admin/EmailLog';
import RolesPage from './pages/admin/RolesPage';
import { canUseVerificationQueue } from './lib/access';

const ProtectedLayout = ({ requiredPermission }) => {
  const { user, loading, hasPermission } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <LoadingState text="Verifying your session…" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <Navigate to="/dashboard" replace />;
  }

  const isAdmin = user.roleCode === 'ADMIN';
  // Same rule as the sidebar: administration screens are for users with admin-area access.
  const adminArea = isAdmin || hasPermission('USER_READ');
  const master = (type, perm) => <Guard allowed={adminArea && hasPermission(perm)}><MasterPage type={type} /></Guard>;

  return (
    <AppShell>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />

        {/* Administration (the server enforces the same permissions on every call) */}
        <Route path="/admin/users" element={<Guard allowed={adminArea && hasPermission('USER_READ')}><UserMaster /></Guard>} />
        <Route path="/admin/roles" element={<Guard allowed={isAdmin}><RolesPage /></Guard>} />
        {/* Same rule as the sidebar link and GET /api/audit-logs: AUDIT_READ (Admin through its bypass). */}
        <Route path="/admin/audit" element={<Guard allowed={hasPermission('AUDIT_READ')}><AuditLog /></Guard>} />
        {/* Same rule as the sidebar link and GET /api/sap-postings: SAP_READ, an Admin-only permission. */}
        <Route path="/admin/sap-postings" element={<Guard allowed={hasPermission('SAP_READ')}><SapPostings /></Guard>} />
        {/* Admin only (role), the same rule as GET /api/email-logs. Only while email is on in the backend .env (user.features.emailLog):
            otherwise the route does not exist, so the address is handled like any unknown page. */}
        {user.features?.emailLog && <Route path="/admin/email-log" element={<Guard allowed={isAdmin}><EmailLog /></Guard>} />}
        <Route path="/admin/templates" element={<Guard allowed={adminArea && hasPermission('TEMPLATE_READ')}><TemplateManager /></Guard>} />
        <Route path="/admin/locations" element={master('locations', 'LOCATION_READ')} />
        <Route path="/admin/brands" element={master('brands', 'BRAND_READ')} />
        <Route path="/admin/business-areas" element={master('business-areas', 'BUSINESS_AREA_READ')} />
        <Route path="/admin/gl-masters" element={master('gl-masters', 'GL_READ')} />
        <Route path="/admin/tax-codes" element={master('tax-codes', 'TAX_CODE_READ')} />
        <Route path="/admin/revenue-heads" element={master('revenue-heads', 'REVENUE_HEAD_READ')} />
        <Route path="/admin/item-masters" element={master('item-masters', 'ITEM_MASTER_READ')} />
        <Route path="/admin/collection-modes" element={master('collection-modes', 'COLLECTION_MODE_READ')} />
        <Route path="/admin/customers" element={master('customers', 'CUSTOMER_READ')} />
        <Route path="/admin/outlets" element={master('outlets', 'OUTLET_READ')} />

        {/* DSR workflow */}
        <Route path="/outlet/dsr/new" element={<Guard allowed={hasPermission('DSR_CREATE')}><DSREntry /></Guard>} />
        {/* A saved DSR on the entry page: editable while SAVED / SENT_BACK, display mode (read-only) once SUBMITTED / POSTED */}
        <Route path="/outlet/dsr/:id/edit" element={<Guard allowed={hasPermission('DSR_UPDATE')}><DSREntry /></Guard>} />
        <Route path="/outlet/dsr" element={<Guard allowed={hasPermission('DSR_READ')}><DSRList /></Guard>} />
        <Route path="/checker/verification" element={<Guard allowed={canUseVerificationQueue(hasPermission)}><VerificationQueue /></Guard>} />

        {/* Reports */}
        <Route path="/reports" element={<Guard allowed={hasPermission('REPORT_READ')}><ReportsPage /></Guard>} />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AppShell>
  );
};

// Renders the page only for users who may use it; otherwise a clear message instead of a page full of failed requests.
const Guard = ({ allowed, children }) =>
  allowed ? children : (
    <div className="mx-auto max-w-md pt-16">
      <EmptyState
        icon={ShieldOff}
        title="You do not have access to this page"
        text="Your role does not include this area. Contact an administrator if you need access."
      />
      <div className="text-center"><Link to="/dashboard" className="btn-primary">Back to dashboard</Link></div>
    </div>
  );

const App = () => {
  return (
    <NotificationProvider>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/*" element={<ProtectedLayout />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </NotificationProvider>
  );
};

export default App;
