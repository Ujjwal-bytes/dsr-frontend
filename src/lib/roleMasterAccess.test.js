// Role Master shown in navigation again: a real render of the sidebar, the /admin/roles route (direct URL) and the role details dialog for
// each kind of user. The navigation link follows the route guard; neither grants anything (the server enforces every role operation).
import test from 'node:test';
import assert from 'node:assert/strict';
import { roleHasPermission } from './access.js';
import { bundle, fwd } from './appRender.testutil.js';

let sidebar; let app; let details;
test.before(async () => {
  [sidebar, app, details] = await Promise.all([
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { MemoryRouter } from 'react-router-dom';\nimport Sidebar from ${fwd('components/Sidebar.jsx')};\nexport const html = () => renderToStaticMarkup(<MemoryRouter initialEntries={['/dashboard']}><Sidebar /></MemoryRouter>);\n`),
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport App from ${fwd('App.jsx')};\nexport const html = () => renderToStaticMarkup(<App />);\n`),
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { NotificationProvider } from ${fwd('components/Notifications.jsx')};\nimport { RoleDetails } from ${fwd('pages/admin/RolesPage.jsx')};\nexport const html = (props) => renderToStaticMarkup(<NotificationProvider><RoleDetails onClose={() => {}} onEdit={() => {}} onEditDetails={() => {}} {...props} /></NotificationProvider>);\n`),
  ]);
});

const LOOKUPS = ['OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'];
const USERS = {
  admin: { name: 'Admin', roleCode: 'ADMIN', permissions: [] },
  maker: { name: 'Maker', roleCode: 'OUTLET_MAKER', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ', ...LOOKUPS], outletAccess: [] },
  checker: { name: 'Checker', roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ', ...LOOKUPS] },
  viewer: { name: 'Viewer', roleCode: 'VIEWER', permissions: ['REPORT_READ', 'DSR_READ', ...LOOKUPS] },
  // A custom role an Admin gave ROLE_READ and USER_READ (both allowed: neither is Admin-only).
  roleReader: { name: 'Reader', roleCode: 'ROLE_READER', permissions: ['ROLE_READ', 'USER_READ', 'DSR_READ'] },
};
const as = (key, fn) => { globalThis.__user = USERS[key]; return fn(); };
const rolesLink = (html) => /href="\/admin\/roles"/.test(html);
const DENIED = /You do not have access to this page/;

test('the sidebar shows Role Master (Roles) to an Admin, linking to /admin/roles; Audit Log stays hidden', () => {
  const html = as('admin', () => sidebar.html());
  assert.ok(rolesLink(html));
  assert.match(html, /href="\/admin\/roles"[^>]*>.*?<span class="truncate">Roles<\/span>/s);
  assert.doesNotMatch(html, /href="\/admin\/audit"/, 'Audit Log is not unhidden');
  for (const to of ['/admin/users', '/admin/templates']) assert.match(html, new RegExp(`href="${to}"`));
});

test('no other role gets the Role Master link, including a non-Admin that holds ROLE_READ', () => {
  for (const key of ['maker', 'checker', 'viewer']) assert.equal(rolesLink(as(key, () => sidebar.html())), false, key);
  const html = as('roleReader', () => sidebar.html());
  assert.match(html, /href="\/admin\/users"/, 'the reader still has the Administration section');
  assert.equal(rolesLink(html), false, 'the link follows the Admin-only route guard, never a page that would deny access');
});

test('direct URL /admin/roles: an Admin gets Role Master; every other role gets the access-denied page', () => {
  globalThis.__path = '/admin/roles';
  const admin = as('admin', () => app.html());
  assert.match(admin, /Role Master/);
  assert.doesNotMatch(admin, DENIED);
  for (const key of ['maker', 'checker', 'viewer', 'roleReader']) {
    const html = as(key, () => app.html());
    assert.match(html, DENIED, key);
    assert.doesNotMatch(html, /<h1[^>]*>Role Master/, key);
  }
});

test('Audit Log keeps its own Admin-only route guard (unchanged, still reachable only by URL)', () => {
  globalThis.__path = '/admin/audit';
  assert.doesNotMatch(as('admin', () => app.html()), DENIED);
  assert.match(as('viewer', () => app.html()), DENIED);
});

test('the frontend permission rule is unchanged: Admin passes ROLE_READ, others only by their stored permissions', () => {
  assert.equal(roleHasPermission(USERS.admin, 'ROLE_READ'), true);
  assert.equal(roleHasPermission(USERS.roleReader, 'ROLE_READ'), true);
  assert.equal(roleHasPermission(USERS.viewer, 'ROLE_READ'), false);
  assert.equal(roleHasPermission(USERS.admin, 'DSR_CREATE'), false, 'Admin never holds maker permissions');
});

const registry = {
  modules: [
    { key: 'DSR', label: 'DSR', permissions: ['READ', 'CREATE'].map((a) => ({ code: `DSR_${a}`, action: a })) },
    { key: 'REPORT', label: 'Report', permissions: [{ code: 'REPORT_READ', action: 'READ' }] },
  ],
  adminOnly: [], protectedRoles: ['ADMIN'],
};
const custom = { _id: 'c1', roleCode: 'AREA_SUP', roleName: 'Area Supervisor', description: 'Reads reports', permissions: ['REPORT_READ'] };

test('role details: an Admin can edit a custom role\'s details and permissions; system roles keep fixed names; Admin role is fixed', () => {
  const customHtml = details.html({ role: custom, registry, fixed: false, canEdit: true });
  assert.match(customHtml, /Area Supervisor/);
  assert.match(customHtml, /AREA_SUP/);
  assert.match(customHtml, />Edit details</);
  assert.match(customHtml, /Edit permissions/);
  assert.match(customHtml, /1 of 3/);

  const system = details.html({ role: { _id: 's1', roleCode: 'VIEWER', roleName: 'Viewer', permissions: ['REPORT_READ'] }, registry, fixed: false, canEdit: true });
  assert.doesNotMatch(system, />Edit details</, 'system role names are fixed labels');
  assert.match(system, /Edit permissions/);

  const adminRole = details.html({ role: { _id: 'a1', roleCode: 'ADMIN', roleName: 'Admin', permissions: [] }, registry, fixed: true, canEdit: true });
  assert.doesNotMatch(adminRole, /Edit details|Edit permissions/);
  assert.match(adminRole, /Fixed role/);

  const readOnly = details.html({ role: custom, registry, fixed: false, canEdit: false });
  assert.doesNotMatch(readOnly, /Edit details|Edit permissions/);
  assert.match(readOnly, /Only an Admin can change role permissions/);
});

test('role details: the Admin role shows the access the server gives it (incl. Item Master), not its fixed stored list; others as stored', () => {
  const reg = {
    modules: [
      { key: 'DSR', label: 'DSR', permissions: ['READ', 'CREATE', 'UPDATE'].map((a) => ({ code: `DSR_${a}`, action: a })) },
      { key: 'ITEM_MASTER', label: 'Item Master', permissions: ['READ', 'CREATE', 'UPDATE', 'STATUS_UPDATE'].map((a) => ({ code: `ITEM_MASTER_${a}`, action: a })) },
    ],
    adminOnly: [], protectedRoles: ['ADMIN'], makerOnly: ['DSR_CREATE', 'DSR_UPDATE'],
  };
  // a stored Admin list from before Item Master existed
  const admin = details.html({ role: { _id: 'a1', roleCode: 'ADMIN', roleName: 'Admin', permissions: ['DSR_READ'] }, registry: reg, fixed: true, canEdit: true });
  for (const a of ['Read', 'Create', 'Update', 'Activate / Deactivate']) assert.match(admin, new RegExp(`${a.replace('/', '\\/')} Item Master: granted`), a);
  assert.match(admin, /Create DSR: not granted/, 'Admin never does Outlet Maker DSR entry');
  assert.match(admin, /Update DSR: not granted/);
  assert.match(admin, /5 of 7/, 'count of the access shown');
  assert.match(admin, /except Outlet Maker DSR entry \(DSR_CREATE, DSR_UPDATE\)/, 'explains why it differs from the stored list');
  assert.doesNotMatch(admin, /no longer exist/, 'no false legacy warning');
  // a custom role is still shown exactly as stored
  const other = details.html({ role: { _id: 'c2', roleCode: 'AREA_SUP', roleName: 'Area', permissions: ['ITEM_MASTER_READ'] }, registry: reg, fixed: false, canEdit: true });
  assert.match(other, /Read Item Master: granted/);
  assert.match(other, /Create Item Master: not granted/);
  assert.match(other, /1 of 7/);
  assert.doesNotMatch(other, /Admin passes every permission check/);
});
