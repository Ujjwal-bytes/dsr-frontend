// The header breadcrumb for every page, in one place. A new page needs one line here: its route (as in App.jsx, `:param` for a
// path segment) and its trail, outermost first. Labels match the sidebar. Plain values only, so tests can import it in Node.
const ADMIN = 'Administration';

export const ROUTE_TITLES = {
  '/dashboard': ['Dashboard'],
  '/outlet/dsr': ['DSR List'],
  '/outlet/dsr/new': ['New DSR'],
  '/outlet/dsr/:id/edit': ['DSR List', 'DSR details'],
  '/checker/verification': ['Verification Queue'],
  '/reports': ['Reports'],

  '/admin/users': [ADMIN, 'Users'],
  '/admin/roles': [ADMIN, 'Roles'],
  '/admin/audit': [ADMIN, 'Audit Log'],
  '/admin/sap-postings': [ADMIN, 'SAP Postings'],
  '/admin/email-log': [ADMIN, 'Email Log'],
  '/admin/templates': [ADMIN, 'Templates'],
  '/admin/outlets': [ADMIN, 'Outlets'],
  '/admin/revenue-heads': [ADMIN, 'Revenue Heads'],
  '/admin/item-masters': [ADMIN, 'Items'],
  '/admin/collection-modes': [ADMIN, 'Collection Modes'],
  '/admin/customers': [ADMIN, 'Customers'],
  '/admin/tax-codes': [ADMIN, 'Tax Codes'],
  '/admin/gl-masters': [ADMIN, 'GL Accounts'],
  '/admin/business-areas': [ADMIN, 'Business Areas'],
  '/admin/brands': [ADMIN, 'Brands'],
  '/admin/locations': [ADMIN, 'Locations'],
};

const segments = (p) => String(p || '').split(/[?#]/)[0].split('/').filter(Boolean);

// The trail for a pathname ([] for a path with no entry). A literal segment beats `:param`, so /outlet/dsr/new is "New DSR".
export const breadcrumbFor = (pathname) => {
  const parts = segments(pathname);
  let best = null;
  for (const [route, trail] of Object.entries(ROUTE_TITLES)) {
    const pattern = segments(route);
    if (pattern.length !== parts.length) continue;
    if (!pattern.every((seg, i) => seg.startsWith(':') || seg === parts[i])) continue;
    const literal = pattern.filter((seg) => !seg.startsWith(':')).length;
    if (!best || literal > best.literal) best = { literal, trail };
  }
  return best ? best.trail : [];
};
