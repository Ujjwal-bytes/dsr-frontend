import React from 'react';
import { useAuth } from '../context/AuthContext';
import { dashboardKind } from '../lib/roleDashboard';
import AdminDashboard from './admin/AdminDashboard';
import MakerDashboard from './dashboards/MakerDashboard';
import ViewerDashboard from './dashboards/ViewerDashboard';

// One dashboard per kind of work (lib/roleDashboard.js dashboardKind): Admin, Outlet Maker (own DSRs and corrections),
// Corporate Checker (review workflow; the Admin layout with the queue up front) and Viewer (read-only overview).
const Dashboard = () => {
  const { user, hasPermission } = useAuth();
  const kind = dashboardKind(user, hasPermission);
  if (kind === 'admin') return <AdminDashboard />;
  if (kind === 'maker') return <MakerDashboard />;
  if (kind === 'checker') return <AdminDashboard variant="checker" />;
  return <ViewerDashboard />;
};

export default Dashboard;
