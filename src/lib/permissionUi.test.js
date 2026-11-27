// UI side of the permission audit: the real application (App.jsx with its sidebar, header and dashboards) rendered for every permission held
// alone, a role with none, the four system roles and an admin-area reader. For each of them:
//  - every page's route guard admits exactly the users the rule allows (direct URL access);
//  - every link shown (sidebar, header bell, dashboards, page actions) opens a page the user may use, never an access-denied page;
//  - create buttons follow their *_CREATE permission.
// The server enforces every permission on its own (backend/src/tests/permissionMatrix.test.js); hiding a control is never the protection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roleHasPermission, canUseVerificationQueue, canEditPostedSlips } from './access.js';
import { appRenderer, DENIED } from './appRender.testutil.js';

const require = createRequire(import.meta.url);
const { ALL_PERMISSIONS, ADMIN_ONLY_PERMISSIONS } = require('../../../backend/src/config/permissions.js');

const MASTERS = [
  ['/admin/outlets', 'OUTLET'], ['/admin/revenue-heads', 'REVENUE_HEAD'], ['/admin/tax-codes', 'TAX_CODE'], ['/admin/gl-masters', 'GL'],
  ['/admin/business-areas', 'BUSINESS_AREA'], ['/admin/brands', 'BRAND'], ['/admin/locations', 'LOCATION'], ['/admin/item-masters', 'ITEM_MASTER'],
];
// Every page and the rule its guard must apply (App.jsx). Administration screens also need admin-area access (Admin or USER_READ).
const has = (u, p) => roleHasPermission(u, p);
const adminArea = (u) => u.roleCode === 'ADMIN' || has(u, 'USER_READ');
const ROUTES = [
  ['/dashboard', () => true],
  ['/outlet/dsr/new', (u) => has(u, 'DSR_CREATE')],
  ['/outlet/dsr/x1/edit', (u) => has(u, 'DSR_UPDATE')],
  ['/outlet/dsr', (u) => has(u, 'DSR_READ')],
  // lists and opens DSRs (DSR_READ) for a reviewer: Send back (DSR_VERIFY) and / or Verify & Post (DSR_POST)
  ['/checker/verification', (u) => canUseVerificationQueue((p) => has(u, p))],
  ['/reports', (u) => has(u, 'REPORT_READ')],
  ['/admin/users', (u) => adminArea(u) && has(u, 'USER_READ')],
  ['/admin/templates', (u) => adminArea(u) && has(u, 'TEMPLATE_READ')],
  ...MASTERS.map(([to, p]) => [to, (u) => adminArea(u) && has(u, `${p}_READ`)]),
  ['/admin/roles', (u) => u.roleCode === 'ADMIN'],
  ['/admin/audit', (u) => u.roleCode === 'ADMIN'],
];
const ruleFor = (href) => {
  const p = href.split(/[?#]/)[0];
  const exact = ROUTES.find(([to]) => to === p);
  if (exact) return exact[1];
  if (/^\/outlet\/dsr\/[^/]+\/edit$/.test(p)) return ROUTES[2][1];
  return null; // not a guarded page (e.g. /login)
};

const LOOKUPS = ['OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'];
const USERS = [
  { name: 'ADMIN', roleCode: 'ADMIN', permissions: [] },
  { name: 'OUTLET_MAKER', roleCode: 'OUTLET_MAKER', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ', ...LOOKUPS] },
  { name: 'CORPORATE_CHECKER', roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ', ...LOOKUPS] },
  { name: 'VIEWER', roleCode: 'VIEWER', permissions: ['REPORT_READ', 'DSR_READ', ...LOOKUPS] },
  { name: 'P_NONE', roleCode: 'P_NONE', permissions: [] },
  ...ALL_PERMISSIONS.filter((p) => !ADMIN_ONLY_PERMISSIONS.includes(p)).map((p) => ({ name: `P_${p}`, roleCode: 'P_CUSTOM', permissions: [p] })),
  // reviewers: each queue action on its own permission; the queue needs DSR_READ to show anything
  { name: 'READ_POST', roleCode: 'P_CUSTOM', permissions: ['DSR_READ', 'DSR_POST'] },
  { name: 'READ_VERIFY', roleCode: 'P_CUSTOM', permissions: ['DSR_READ', 'DSR_VERIFY'] },
  { name: 'ENTRY_ONLY', roleCode: 'P_CUSTOM', permissions: ['DSR_CREATE', 'DSR_UPDATE'] },
  // admin-area reader: USER_READ plus every non-admin-only read and create, so the administration screens and their buttons render
  { name: 'ADMIN_AREA', roleCode: 'ADMIN_AREA', permissions: ALL_PERMISSIONS.filter((p) => /_(READ|CREATE)$/.test(p) && !ADMIN_ONLY_PERMISSIONS.includes(p) && p !== 'DSR_CREATE') },
].map((u) => ({ ...u, outletAccess: [] }));

let render;
const pages = new Map(); // `${user}|${path}` -> html
test.before(async () => {
  render = await appRenderer();
  for (const u of USERS) for (const [to] of ROUTES) pages.set(`${u.name}|${to}`, render(u, to));
});

test('every page guard admits exactly the users its rule allows (direct URL access)', () => {
  const wrong = [];
  for (const u of USERS) for (const [to, rule] of ROUTES) {
    const denied = DENIED.test(pages.get(`${u.name}|${to}`));
    if (denied === rule(u)) wrong.push(`${u.name} ${to}: ${denied ? 'denied' : 'allowed'}`);
  }
  assert.deepEqual(wrong, []);
  // spot checks of the rule itself
  const allowed = (name) => ROUTES.filter(([to, rule]) => rule(USERS.find((u) => u.name === name))).map(([to]) => to);
  assert.deepEqual(allowed('P_NONE'), ['/dashboard']);
  assert.deepEqual(allowed('P_TEMPLATE_DELETE'), ['/dashboard'], 'reserved permission opens nothing');
  assert.deepEqual(allowed('ADMIN').filter((to) => to.startsWith('/outlet/dsr/')), [], 'Admin never opens DSR entry');
});

test('every link shown to a user opens a page that user may use (sidebar, header bell, dashboards, page actions)', () => {
  const wrong = new Set();
  for (const u of USERS) for (const [to, rule] of ROUTES) {
    if (!rule(u)) continue;
    const html = pages.get(`${u.name}|${to}`);
    for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) {
      const r = ruleFor(href);
      if (r && !r(u)) wrong.add(`${u.name} on ${to}: link ${href}`);
    }
    const bell = /aria-label="\d+ (submitted DSRs in the verification queue|DSRs sent back for correction)"/.exec(html);
    if (bell) {
      const target = bell[1].startsWith('submitted') ? '/checker/verification' : '/outlet/dsr';
      if (!ruleFor(target)(u)) wrong.add(`${u.name} on ${to}: bell -> ${target}`);
    }
  }
  assert.deepEqual([...wrong], []);
});

test('sidebar entries per permission: each menu item appears exactly for the users who may open it', () => {
  const MENU = { '/outlet/dsr/new': 'New DSR', '/outlet/dsr': 'DSR List', '/checker/verification': 'Verification Queue', '/reports': 'Reports', '/admin/users': 'Users', '/admin/templates': 'Templates', '/admin/roles': 'Roles' };
  const wrong = [];
  for (const u of USERS) {
    const nav = /<nav[^>]*aria-label="Sections"[^>]*>(.*?)<\/nav>/s.exec(pages.get(`${u.name}|/dashboard`))[1];
    for (const [to, label] of Object.entries(MENU)) {
      const shown = new RegExp(`href="${to}"`).test(nav);
      if (shown !== ruleFor(to)(u)) wrong.push(`${u.name}: ${label} ${shown ? 'shown' : 'missing'}`);
    }
    assert.doesNotMatch(nav, /href="\/admin\/audit"/, `${u.name}: Audit Log stays hidden`);
  }
  assert.deepEqual(wrong, []);
});

test('create buttons follow *_CREATE: shown with it, absent without it', () => {
  const reader = USERS.find((u) => u.name === 'ADMIN_AREA');
  const readOnly = { ...reader, name: 'READ_ONLY', permissions: reader.permissions.filter((p) => p.endsWith('_READ')) };
  const addButton = (html) => /<button type="button" class="btn-primary"><svg[^>]*>.*?<\/svg> Add [^<]+<\/button>/s.test(html);
  for (const [to] of [...MASTERS, ['/admin/templates']]) {
    assert.equal(addButton(render(reader, to)), true, `${to}: Add shown with *_CREATE`);
    assert.equal(addButton(render(readOnly, to)), false, `${to}: no Add without *_CREATE`);
  }
  // Add user is Admin-only (USER_CREATE cannot be given to another role)
  assert.match(render(USERS[0], '/admin/users'), /Add user<\/button>/);
  assert.doesNotMatch(render(reader, '/admin/users'), /Add user<\/button>/);
  // New DSR: Outlet Maker only (Admin never enters DSRs)
  assert.match(render(USERS[1], '/outlet/dsr'), /href="\/outlet\/dsr\/new"/);
  for (const u of [USERS[0], USERS[2], USERS[3]]) assert.doesNotMatch(render(u, '/outlet/dsr'), /href="\/outlet\/dsr\/new"/, u.name);
});

test('Verification Queue: open to DSR_READ with DSR_VERIFY and / or DSR_POST; never granted by DSR_POST or DSR_VERIFY without DSR_READ', () => {
  const by = (name) => USERS.find((u) => u.name === name);
  for (const name of ['READ_POST', 'READ_VERIFY', 'CORPORATE_CHECKER', 'ADMIN']) {
    assert.doesNotMatch(pages.get(`${name}|/checker/verification`), DENIED, name);
    assert.match(pages.get(`${name}|/dashboard`), /href="\/checker\/verification"/, `${name}: sidebar link`);
  }
  for (const name of ['P_DSR_POST', 'P_DSR_VERIFY', 'P_DSR_READ', 'OUTLET_MAKER', 'VIEWER']) {
    assert.match(pages.get(`${name}|/checker/verification`), DENIED, name);
    assert.doesNotMatch(pages.get(`${name}|/dashboard`), /href="\/checker\/verification"/, `${name}: no link`);
  }
  // the checker dashboard and the bell lead to the queue for a DSR_POST reviewer too
  assert.match(pages.get('READ_POST|/dashboard'), /submitted DSRs in the verification queue/);
  // the shared rule, directly
  const rule = (perms) => canUseVerificationQueue((p) => perms.includes(p));
  assert.deepEqual([rule(['DSR_READ', 'DSR_POST']), rule(['DSR_READ', 'DSR_VERIFY']), rule(['DSR_POST']), rule(['DSR_VERIFY']), rule(['DSR_READ'])], [true, true, false, false, false]);
  assert.equal(canUseVerificationQueue((p) => roleHasPermission(by('ADMIN'), p)), true);
});

test('DSR Entry: a role without DSR_READ returns to the dashboard; Submit is offered only with DSR_UPDATE', async () => {
  const { exitLink, exitLabel, listLinkForDate } = await import('./dsrEntry.js');
  assert.equal(exitLink(true, '2028-06-01'), listLinkForDate('2028-06-01'), 'with DSR_READ: the list on the DSR\'s date (unchanged)');
  assert.equal(exitLink(true), '/outlet/dsr');
  assert.equal(exitLink(false, '2028-06-01'), '/dashboard');
  assert.deepEqual([exitLabel(true), exitLabel(false)], ['DSR List', 'Dashboard']);
  for (const to of [exitLink(true, '2028-06-01'), exitLink(false, '2028-06-01')]) {
    const allowedFor = (u) => ruleFor(to)(u);
    assert.equal(allowedFor(USERS.find((u) => u.name === (to === '/dashboard' ? 'P_DSR_CREATE' : 'OUTLET_MAKER'))), true, to);
  }
  // the page itself: every way out goes through exitLink (no hard-coded list link), and Submit follows DSR_UPDATE
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../pages/outlet/DSREntry.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /navigate\('\/outlet\/dsr'\)|to="\/outlet\/dsr"/, 'no fixed link to the DSR List');
  // post-submit and post-save (only for a role that cannot open the saved DSR again), cancel and load-error links
  assert.equal((src.match(/exitLink\(canList/g) || []).length, 4, 'post-submit, post-save, cancel and load-error links');
  assert.match(src, /const canList = hasPermission\('DSR_READ'\)/);
  assert.match(src, /const canSubmit = hasPermission\('DSR_UPDATE'\)/);
  assert.match(src, /\{canSubmit && \(\s*<button[^>]*onClick=\{\(\) => handleSave\(true\)\}/);
});

test('posted-slip actions follow the server rule (DSR_READ + DSR_CREATE / DSR_UPDATE / DSR_VERIFY) in the queue and the DSR List', async () => {
  const fs = await import('node:fs');
  const rule = (u) => canEditPostedSlips((p) => roleHasPermission(u, p));
  // the server rule, per user (routes/attachmentRoutes.js + attachmentController)
  const server = (u) => u.roleCode === 'ADMIN' || (u.permissions.includes('DSR_READ') && ['DSR_CREATE', 'DSR_UPDATE', 'DSR_VERIFY'].some((p) => u.permissions.includes(p)));
  for (const u of USERS) assert.equal(rule(u), server(u), u.name);
  const by = (name) => USERS.find((u) => u.name === name);
  assert.deepEqual(['ADMIN', 'OUTLET_MAKER', 'CORPORATE_CHECKER', 'READ_VERIFY'].map((n) => rule(by(n))), [true, true, true, true]);
  assert.deepEqual(['VIEWER', 'READ_POST', 'P_DSR_VERIFY', 'P_DSR_UPDATE', 'P_DSR_READ'].map((n) => rule(by(n))), [false, false, false, false, false]);
  // Verification Queue: its slip controls are gated on the rule (a DSR_READ + DSR_POST reviewer opens the queue but cannot change slips)
  const queue = fs.readFileSync(new URL('../pages/checker/VerificationQueue.jsx', import.meta.url), 'utf8');
  assert.match(queue, /renderAttachmentActions=\{rec\.status === 'POSTED' && canEditPostedSlips\(hasPermission\) \? slips\.renderActions/);
  assert.match(queue, /\{rec\.status === 'POSTED' && canEditPostedSlips\(hasPermission\) && slips\.addControl\}/);
  assert.equal(canUseVerificationQueue((p) => roleHasPermission(by('READ_POST'), p)) && !rule(by('READ_POST')), true);
  // DSR List: slip controls need DSR_UPDATE on a page that needs DSR_READ, a subset of the server rule (never a control the server refuses)
  const list = fs.readFileSync(new URL('../pages/outlet/DSRList.jsx', import.meta.url), 'utf8');
  assert.equal((list.match(/detail\.record\.status === 'POSTED' && hasPermission\('DSR_UPDATE'\)/g) || []).length, 2);
  for (const u of USERS) if (roleHasPermission(u, 'DSR_READ') && roleHasPermission(u, 'DSR_UPDATE')) assert.equal(rule(u), true, u.name);
});
