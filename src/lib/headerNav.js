// What the header shows besides the breadcrumb (config/routeTitles.js): today's date in India time, the role-based quick action and
// the role under the user's name. Pure, so each rule is unit-tested.
import { canUseVerificationQueue } from './access.js';
import { dashboardKind } from './roleDashboard.js';
import { roleLabel } from './labels.js';

export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';

// "Fri, 4 Dec 2026": the business day in India, whatever the browser's own time zone. en-US parts keep the short month at three
// letters ("Sep", where some en-GB / en-IN data says "Sept").
export const headerDate = (now = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`;
};

// The one shortcut for the user's main job, decided by permissions (dashboardKind), so custom roles get the button of the work they do:
//   maker (may create DSRs)            -> New DSR
//   checker (may use the queue)        -> Open queue, with the count of SUBMITTED DSRs
//   admin, viewer                      -> nothing
// Hidden on the page it links to. `can` is AuthContext.hasPermission.
export const QUICK_ACTIONS = {
  newDsr: { key: 'newDsr', to: '/outlet/dsr/new', label: 'New DSR' },
  queue: { key: 'queue', to: '/checker/verification', label: 'Open queue' },
};

export const quickAction = (user, can, pathname = '') => {
  const kind = dashboardKind(user, can);
  let action = null;
  if (kind === 'maker' && can('DSR_CREATE')) action = QUICK_ACTIONS.newDsr;
  else if (kind === 'checker' && canUseVerificationQueue(can)) action = QUICK_ACTIONS.queue;
  if (!action) return null;
  const here = String(pathname).split(/[?#]/)[0].replace(/\/+$/, '');
  return here === action.to ? null : action;
};

// The badge on "Open queue": the waiting count, hidden at 0 (or before it has loaded).
export const queueBadge = (count) => (typeof count === 'number' && count > 0 ? (count > 99 ? '99+' : String(count)) : null);

// The role under the user's name: shipped roles in sentence case, a custom role by its Role Master name.
const PROFILE_ROLE = { ADMIN: 'Admin', OUTLET_MAKER: 'Outlet maker', CORPORATE_CHECKER: 'Corporate checker', VIEWER: 'Viewer' };
export const profileRole = (user) => PROFILE_ROLE[user?.roleCode] || user?.roleName || roleLabel(user?.roleCode);
