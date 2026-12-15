// The header: breadcrumb map, India date, role quick action, role under the name (and no search box: see search.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTE_TITLES, breadcrumbFor } from '../config/routeTitles.js';
import { headerDate, quickAction, queueBadge, profileRole, QUICK_ACTIONS } from './headerNav.js';
import { roleHasPermission } from './access.js';
import { appRenderer } from './appRender.testutil.js';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');

const MAKER = { name: 'Maya Maker', email: 'maker@x.test', roleCode: 'OUTLET_MAKER', roleName: 'Outlet Maker', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ'] };
const CHECKER = { name: 'Chetan Checker', email: 'checker@x.test', roleCode: 'CORPORATE_CHECKER', roleName: 'Corporate Checker', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ'] };
const ADMIN = { name: 'Asha Admin', email: 'admin@x.test', roleCode: 'ADMIN', roleName: 'Admin', permissions: [] };
const VIEWER = { name: 'Vik Viewer', email: 'viewer@x.test', roleCode: 'VIEWER', roleName: 'Viewer', permissions: ['DSR_READ', 'REPORT_READ'] };
const CUSTOM_REVIEWER = { name: 'Rita Reviewer', email: 'r@x.test', roleCode: 'REGIONAL_REVIEW', roleName: 'Regional Reviewer', permissions: ['DSR_READ', 'DSR_VERIFY'] };
const CUSTOM_ENTRY = { name: 'Eli Entry', email: 'e@x.test', roleCode: 'SHIFT_ENTRY', roleName: 'Shift Entry', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE'] };
const CUSTOM_READER = { name: 'Ravi Reader', email: 'rr@x.test', roleCode: 'AUDITORS', roleName: 'Auditors', permissions: ['DSR_READ', 'REPORT_READ'] };
const can = (u) => (p) => roleHasPermission(u, p);

test('breadcrumb map: one entry for every route in App.jsx, and nothing else', () => {
  const routes = [...read('App.jsx').matchAll(/<Route path="(\/[^"*]+)"/g)].map((m) => m[1]).filter((p) => p !== '/login' && p !== '/*');
  assert.deepEqual([...routes].sort(), Object.keys(ROUTE_TITLES).sort());
});

test('breadcrumb trails for the main pages and every administration page', () => {
  assert.deepEqual(breadcrumbFor('/dashboard'), ['Dashboard']);
  assert.deepEqual(breadcrumbFor('/outlet/dsr'), ['DSR List']);
  assert.deepEqual(breadcrumbFor('/outlet/dsr?status=SENT_BACK'), ['DSR List'], 'query string ignored');
  assert.deepEqual(breadcrumbFor('/outlet/dsr/new'), ['New DSR'], 'a literal segment wins over :id');
  assert.deepEqual(breadcrumbFor('/outlet/dsr/65a1b2c3/edit'), ['DSR List', 'DSR details']);
  assert.deepEqual(breadcrumbFor('/checker/verification'), ['Verification Queue']);
  assert.deepEqual(breadcrumbFor('/reports/'), ['Reports'], 'trailing slash');
  assert.deepEqual(breadcrumbFor('/admin/users'), ['Administration', 'Users']);
  assert.deepEqual(breadcrumbFor('/admin/templates'), ['Administration', 'Templates']);
  assert.deepEqual(breadcrumbFor('/nowhere'), []);
  for (const [route, trail] of Object.entries(ROUTE_TITLES)) {
    if (route.startsWith('/admin/')) assert.equal(trail[0], 'Administration', route);
    assert.ok(trail.length >= 1 && trail.length <= 2, route);
  }
});

test('administration breadcrumbs use the same names as the sidebar links', () => {
  const sidebar = read('components/Sidebar.jsx');
  const links = [
    ...[...sidebar.matchAll(/\{ to: '(\/admin\/[^']+)', label: '([^']+)'/g)].map((m) => [m[1], m[2]]),
    ...[...sidebar.matchAll(/<Item to="(\/[^"]+)"[^>]*>([^<]+)<\/Item>/g)].map((m) => [m[1], m[2]]),
  ];
  assert.ok(links.length >= 15, `found ${links.length} sidebar links`);
  for (const [to, label] of links) assert.equal(breadcrumbFor(to).at(-1), label, to);
});

test('the header date is today in India (Asia/Kolkata), e.g. "Fri, 4 Dec 2026", whatever the machine time zone', () => {
  assert.equal(headerDate(new Date('2026-12-04T06:00:00Z')), 'Fri, 4 Dec 2026');
  assert.equal(headerDate(new Date('2026-12-03T18:30:00Z')), 'Fri, 4 Dec 2026', 'midnight IST is already the 4th');
  assert.equal(headerDate(new Date('2026-12-03T18:29:59Z')), 'Thu, 3 Dec 2026');
  assert.equal(headerDate(new Date('2026-12-04T18:29:59Z')), 'Fri, 4 Dec 2026', '23:59 IST');
  assert.equal(headerDate(new Date('2026-09-14T12:00:00Z')), 'Mon, 14 Sep 2026', 'three-letter month');
});

test('quick action per role: maker New DSR, checker Open queue, admin and viewer nothing', () => {
  assert.deepEqual(quickAction(MAKER, can(MAKER), '/dashboard'), QUICK_ACTIONS.newDsr);
  assert.equal(QUICK_ACTIONS.newDsr.to, '/outlet/dsr/new');
  assert.deepEqual(quickAction(CHECKER, can(CHECKER), '/dashboard'), QUICK_ACTIONS.queue);
  assert.equal(QUICK_ACTIONS.queue.to, '/checker/verification');
  assert.equal(quickAction(ADMIN, can(ADMIN), '/dashboard'), null, 'Admin passes DSR_VERIFY but gets no button');
  assert.equal(quickAction(VIEWER, can(VIEWER), '/dashboard'), null);
  assert.equal(quickAction(null, () => false, '/dashboard'), null);
});

test('quick action for custom roles follows their permissions', () => {
  assert.deepEqual(quickAction(CUSTOM_REVIEWER, can(CUSTOM_REVIEWER), '/reports'), QUICK_ACTIONS.queue);
  assert.deepEqual(quickAction(CUSTOM_ENTRY, can(CUSTOM_ENTRY), '/reports'), QUICK_ACTIONS.newDsr);
  assert.equal(quickAction(CUSTOM_READER, can(CUSTOM_READER), '/reports'), null);
  const postOnlyNoRead = { roleCode: 'X', permissions: ['DSR_POST'] };
  assert.equal(quickAction(postOnlyNoRead, can(postOnlyNoRead), '/dashboard'), null, 'cannot open the queue without DSR_READ');
  const editOnly = { roleCode: 'Y', permissions: ['DSR_READ', 'DSR_UPDATE'] };
  assert.equal(quickAction(editOnly, can(editOnly), '/dashboard'), null, 'no New DSR without DSR_CREATE');
});

test('the quick action is hidden on the page it links to, and only there', () => {
  assert.equal(quickAction(MAKER, can(MAKER), '/outlet/dsr/new'), null);
  assert.equal(quickAction(MAKER, can(MAKER), '/outlet/dsr/new/'), null);
  assert.deepEqual(quickAction(MAKER, can(MAKER), '/outlet/dsr'), QUICK_ACTIONS.newDsr);
  assert.deepEqual(quickAction(MAKER, can(MAKER), '/outlet/dsr/abc/edit'), QUICK_ACTIONS.newDsr);
  assert.equal(quickAction(CHECKER, can(CHECKER), '/checker/verification'), null);
  assert.equal(quickAction(CHECKER, can(CHECKER), '/checker/verification?fromDate=2026-12-01'), null);
  assert.deepEqual(quickAction(CHECKER, can(CHECKER), '/outlet/dsr'), QUICK_ACTIONS.queue);
});

test('queue badge: the waiting count, hidden at 0', () => {
  assert.equal(queueBadge(0), null);
  assert.equal(queueBadge(undefined), null);
  assert.equal(queueBadge(7), '7');
  assert.equal(queueBadge(120), '99+');
});

test('the role is shown under the name: sentence case for shipped roles, the Role Master name for custom roles', () => {
  assert.equal(profileRole(ADMIN), 'Admin');
  assert.equal(profileRole(MAKER), 'Outlet maker');
  assert.equal(profileRole(CHECKER), 'Corporate checker');
  assert.equal(profileRole(VIEWER), 'Viewer');
  assert.equal(profileRole(CUSTOM_REVIEWER), 'Regional Reviewer');
  assert.equal(profileRole({ roleCode: 'NIGHT_AUDIT' }), 'Night Audit', 'no role name: readable code');
});

test('the checker badge reuses the bell count; the header adds no request of its own', () => {
  const header = read('components/Header.jsx');
  assert.equal((header.match(/API\.get\(/g) || []).length, 0, 'the header itself makes no request');
  assert.match(header, /queueBadge\(attention\)/);
  const bell = read('components/NotificationBell.jsx');
  assert.deepEqual([...bell.matchAll(/API\.get\('([^']+)'/g)].map((m) => m[1]), ['/notifications'], 'one request: the bell endpoint');
  assert.match(bell, /POLL_MS = 60000/, 'refreshed every 60 seconds');
});

test('rendered header per role: quick action, role under the name, no email, no search', async () => {
  const render = await appRenderer();
  const headerOf = (user, at) => {
    const html = render(user, at);
    const m = html.match(/<header[\s\S]*?<\/header>/);
    assert.ok(m, `header rendered for ${user.roleCode} at ${at}`);
    return m[0];
  };
  const visibleText = (html) => html.replace(/<[^>]+>/g, ' ');

  const maker = headerOf(MAKER, '/dashboard');
  assert.match(maker, /href="\/outlet\/dsr\/new"[^>]*>[\s\S]*?New DSR/);
  assert.doesNotMatch(maker, /Open queue/);
  assert.match(maker, /data-testid="header-role">Outlet maker</);
  assert.ok(!visibleText(maker).includes(MAKER.email), 'email is not shown as text');
  assert.match(maker, /aria-current="page"[^>]*>Dashboard</);
  assert.doesNotMatch(maker, /type="search"/);

  const makerOnNew = headerOf(MAKER, '/outlet/dsr/new');
  assert.doesNotMatch(makerOnNew, /href="\/outlet\/dsr\/new"/, 'no New DSR button on the New DSR page');
  assert.match(makerOnNew, /aria-current="page"[^>]*>New DSR</);

  const checker = headerOf(CHECKER, '/dashboard');
  assert.match(checker, /href="\/checker\/verification"[^>]*>[\s\S]*?Open queue/);
  assert.match(checker, /data-testid="header-role">Corporate checker</);
  assert.doesNotMatch(checker, /New DSR/);
  assert.doesNotMatch(headerOf(CHECKER, '/checker/verification'), /Open queue/, 'no Open queue button on the queue');

  for (const user of [ADMIN, VIEWER]) {
    const h = headerOf(user, '/reports');
    assert.doesNotMatch(h, /New DSR|Open queue/, user.roleCode);
  }
  assert.match(headerOf(ADMIN, '/admin/users'), /Administration[\s\S]*aria-current="page"[^>]*>Users</);
  assert.match(headerOf(ADMIN, '/dashboard'), /data-testid="header-role">Admin</);

  // The bell: maker, checker and admin (and custom roles that do that work); never a read-only role. No badge before the first load.
  for (const user of [MAKER, CHECKER, ADMIN, CUSTOM_REVIEWER, CUSTOM_ENTRY]) assert.match(headerOf(user, '/dashboard'), /data-testid="notification-bell"/, user.roleCode);
  for (const user of [VIEWER, CUSTOM_READER]) assert.doesNotMatch(headerOf(user, '/dashboard'), /notification-bell/, user.roleCode);
  assert.doesNotMatch(headerOf(MAKER, '/dashboard'), /notification-badge/);

  const custom = headerOf(CUSTOM_REVIEWER, '/reports');
  assert.match(custom, /Open queue/);
  assert.match(custom, /data-testid="header-role">Regional Reviewer</);
});
