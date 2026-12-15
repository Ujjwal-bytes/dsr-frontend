import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Header from './Header';
import Sidebar from './Sidebar';

// The white application background IS the main parent: flat, full viewport, no radius, no shadow, no outer margin.
//
//   white app root
//   ├── Sidebar                 (fixed, full height; its menu scrolls on its own when taller than the screen)
//   └── Main area
//       ├── Header              (fixed)
//       └── Content             (very subtle off-white surface; the rounded cards live inside pages)
//
// From `lg` up the shell is exactly one screen tall and only <main> scrolls, so no page (however long, or whatever a
// page's own scroll areas leak) can move the sidebar or the header. <main> is `relative` so absolutely positioned
// descendants (e.g. sr-only text in a table) stay inside its scroll area instead of stretching the document.
// Below `lg` the page scrolls as a whole (sticky header) and the sidebar is a slide-over drawer opened from the header's menu button.
const AppShell = ({ children }) => {
  const [drawer, setDrawer] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  return (
    <div className="min-h-screen bg-white lg:flex lg:h-screen lg:overflow-hidden" data-testid="app-root">
      {/* Desktop sidebar: starts directly on the white parent */}
      <div className="hidden shrink-0 border-r border-slate-100 lg:block">
        <div className="h-full p-5"><Sidebar /></div>
      </div>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-forest-900/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 bg-white p-5 shadow-overlay">
            <Sidebar onNavigate={() => setDrawer(false)} onClose={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:min-h-0">
        <Header onMenu={() => setDrawer(true)} />
        <main className="relative min-w-0 flex-1 bg-panel p-4 sm:p-6 lg:overflow-y-auto lg:p-8">{children}</main>
      </div>
    </div>
  );
};

export default AppShell;
