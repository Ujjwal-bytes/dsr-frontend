// Role Master matrix: module grouping, cell summaries, selection diff, role ordering, and a real render of the matrix and the
// read-only permission grid against the server registry shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { groupModules, actionsOf, actionAbbr, actionName, actionNameWithAbbr, abbrClashes, moduleAccess, cellLabel, selectionDiff, moduleState, sortRoles, filterRolesByKind, effectivePermissions } from './roleMatrix.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Same shape (and module keys) as backend/src/config/permissions.js REGISTRY.
const CRUD = ['READ', 'CREATE', 'UPDATE', 'DELETE'];
const mod = (key, label, actions) => ({ key, label, permissions: actions.map((a) => ({ code: `${key}_${a}`, action: a })) });
const modules = [
  mod('AUDIT', 'Audit', ['READ']), mod('BRAND', 'Brand', CRUD), mod('DSR', 'DSR', ['READ', 'CREATE', 'UPDATE', 'VERIFY', 'POST']),
  mod('OUTLET', 'Outlet', CRUD), mod('REPORT', 'Report', ['READ']), mod('ROLE', 'Role', ['READ', 'UPDATE']), mod('USER', 'User', CRUD),
];
const SYSTEM = ['ADMIN', 'OUTLET_MAKER', 'CORPORATE_CHECKER', 'VIEWER'];

test('modules are grouped into DSR workflow / Master data / Administration; an unlisted module is kept under Other', () => {
  const g = groupModules([...modules, mod('NEW_THING', 'New Thing', ['READ'])]);
  assert.deepEqual(g.map((x) => x.label), ['DSR workflow', 'Master data', 'Administration', 'Other']);
  assert.deepEqual(g[0].modules.map((m) => m.key), ['DSR', 'REPORT']);
  assert.deepEqual(g[1].modules.map((m) => m.key), ['BRAND', 'OUTLET']);
  assert.deepEqual(g[2].modules.map((m) => m.key), ['USER', 'ROLE', 'AUDIT']);
  assert.deepEqual(g[3].modules.map((m) => m.key), ['NEW_THING']);
  assert.equal(g.flatMap((x) => x.modules).length, modules.length + 1, 'no module is lost or duplicated');
  assert.deepEqual(groupModules(modules).map((x) => x.label), ['DSR workflow', 'Master data', 'Administration'], 'no empty Other group');
});

test('actions are listed in natural order with single-letter marks', () => {
  assert.deepEqual(actionsOf(modules), ['READ', 'CREATE', 'UPDATE', 'DELETE', 'VERIFY', 'POST']);
  // DELETE is the masters' / User's activate-deactivate toggle (nothing is hard-deleted), so it is named for what it does
  assert.deepEqual(actionsOf(modules).map(actionAbbr), ['R', 'C', 'U', 'A', 'V', 'P']);
  assert.deepEqual(actionsOf(modules).map(actionName), ['Read', 'Create', 'Update', 'Activate / Deactivate', 'Verify', 'Post']);
});

const item = mod('ITEM_MASTER', 'Item Master', ['READ', 'CREATE', 'UPDATE', 'STATUS_UPDATE']);

test('Item Master sits under Master data; its STATUS_UPDATE shares the Activate / Deactivate column with the DELETE of the other masters', () => {
  const g = groupModules([...modules, item]);
  assert.deepEqual(g.map((x) => x.label), ['DSR workflow', 'Master data', 'Administration'], 'not under Other');
  assert.ok(g[1].modules.includes(item));
  // bug: a separate "Status Update" column, empty for every other module, while "Delete" meant the same toggle
  assert.deepEqual(actionsOf([...modules, item]), ['READ', 'CREATE', 'UPDATE', 'DELETE', 'VERIFY', 'POST'], 'no extra column');
  assert.equal(actionName('STATUS_UPDATE'), actionName('DELETE'));
  assert.equal(actionAbbr('STATUS_UPDATE'), actionAbbr('DELETE'));
  const a = moduleAccess(['ITEM_MASTER_READ', 'ITEM_MASTER_STATUS_UPDATE'], item);
  assert.deepEqual(a.actions.map((x) => [x.code, x.granted]), [['ITEM_MASTER_READ', true], ['ITEM_MASTER_CREATE', false], ['ITEM_MASTER_UPDATE', false], ['ITEM_MASTER_STATUS_UPDATE', true]], 'codes unchanged');
  assert.equal(cellLabel('Viewer', item, a), 'Viewer · Item Master: Read, Activate / Deactivate granted; Create, Update not granted');
});

test('effectivePermissions: Admin is shown with what the server lets it do (every permission except Outlet Maker entry); other roles as stored', () => {
  const all = [...modules, item];
  // bug: Admin's fixed stored list predates Item Master, so it was shown with no Item Master access although the server lets it through
  const admin = { roleCode: 'ADMIN', permissions: ['AUDIT_READ', 'BRAND_READ'] };
  const shown = effectivePermissions(admin, all);
  for (const code of ['ITEM_MASTER_READ', 'ITEM_MASTER_CREATE', 'ITEM_MASTER_UPDATE', 'ITEM_MASTER_STATUS_UPDATE', 'USER_DELETE', 'DSR_VERIFY', 'DSR_POST']) assert.ok(shown.includes(code), code);
  assert.ok(!shown.includes('DSR_CREATE') && !shown.includes('DSR_UPDATE'), 'Admin never does Outlet Maker DSR entry');
  assert.equal(shown.length, all.reduce((n, m) => n + m.permissions.length, 0) - 2);
  assert.deepEqual(admin.permissions, ['AUDIT_READ', 'BRAND_READ'], 'the stored list is not changed');
  // nobody else gains anything: a system role, a custom role that merely CALLS itself "Admin", and a lower-case code are shown as stored
  for (const role of [{ roleCode: 'VIEWER', permissions: ['REPORT_READ'] }, { roleCode: 'P_CUSTOM', roleName: 'Admin', permissions: ['ITEM_MASTER_READ'] }, { roleCode: 'admin', permissions: [] }]) {
    assert.deepEqual(effectivePermissions(role, all), role.permissions, role.roleCode);
  }
  assert.deepEqual(effectivePermissions({ roleCode: 'P_EMPTY' }, all), []);
});

test('a cell reports exactly the stored permissions of the role for the module', () => {
  const dsr = modules.find((m) => m.key === 'DSR');
  const maker = ['DSR_READ', 'DSR_CREATE', 'DSR_UPDATE', 'REPORT_READ'];
  const a = moduleAccess(maker, dsr);
  assert.deepEqual(a.actions.map((x) => x.granted), [true, true, true, false, false]);
  assert.equal(a.level, 'partial');
  assert.equal(moduleAccess([], dsr).level, 'none');
  assert.equal(moduleAccess(['REPORT_READ'], modules.find((m) => m.key === 'REPORT')).level, 'full');
  assert.equal(cellLabel('Outlet Maker', dsr, a), 'Outlet Maker · DSR: Read, Create, Update granted; Verify, Post not granted');
  assert.equal(cellLabel('Viewer', dsr, moduleAccess([], dsr)), 'Viewer · DSR: no access');
});

test('selection diff and module state', () => {
  assert.deepEqual(selectionDiff(['BRAND_READ', 'USER_READ'], ['BRAND_READ', 'BRAND_CREATE'], modules), { added: ['BRAND_CREATE'], removed: ['USER_READ'] });
  assert.deepEqual(selectionDiff(['OLD_THING'], [], modules), { added: [], removed: [] }, 'retired codes are reported separately');
  const brand = modules.find((m) => m.key === 'BRAND');
  assert.equal(moduleState([], brand), 'none');
  assert.equal(moduleState(['BRAND_READ'], brand), 'some');
  assert.equal(moduleState(CRUD.map((a) => `BRAND_${a}`), brand), 'all');
});

test('system roles come first in shipped order, custom roles by name; kind filter', () => {
  const roles = [{ roleCode: 'ZONE', roleName: 'Zone lead' }, { roleCode: 'VIEWER' }, { roleCode: 'AREA', roleName: 'Area lead' }, { roleCode: 'ADMIN' }, { roleCode: 'OUTLET_MAKER' }];
  assert.deepEqual(sortRoles(roles, SYSTEM).map((r) => r.roleCode), ['ADMIN', 'OUTLET_MAKER', 'VIEWER', 'AREA', 'ZONE']);
  assert.deepEqual(filterRolesByKind(roles, 'custom', SYSTEM).map((r) => r.roleCode), ['ZONE', 'AREA']);
  assert.equal(filterRolesByKind(roles, 'system', SYSTEM).length, 3);
  assert.equal(filterRolesByKind(roles, '', SYSTEM).length, 5);
});

// Render the real matrix and the read-only grid (bundled with React).
const renderAll = async (roles, mods = modules) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rmx-'));
  const entry = path.join(dir, 'entry.jsx');
  const fwd = (f) => JSON.stringify(path.join(here, '..', f).split(path.sep).join('/'));
  fs.writeFileSync(entry, `import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import RoleMatrix from ${fwd('components/RoleMatrix.jsx')};
import PermissionGrid from ${fwd('components/PermissionGrid.jsx')};
const SYSTEM = ${JSON.stringify(SYSTEM)};
export const matrix = (roles, modules, canEdit) => renderToStaticMarkup(<RoleMatrix roles={roles} modules={modules} titleOf={(r) => r.roleName} total={20} isSystem={(r) => SYSTEM.includes(r.roleCode)} isFixed={(r) => r.roleCode === 'ADMIN'} canEdit={canEdit} onView={() => {}} onEdit={() => {}} />);
export const grid = (perms, modules) => renderToStaticMarkup(<PermissionGrid modules={modules} selected={perms} initial={perms} roleTitle="Viewer" />);
`);
  const out = path.join(dir, 'out.cjs');
  await build({ entryPoints: [entry], outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent', nodePaths: [path.join(here, '../../node_modules')], loader: { '.jsx': 'jsx', '.js': 'jsx' } });
  const mod2 = require(out);
  fs.rmSync(dir, { recursive: true, force: true });
  return { matrix: (canEdit = true) => mod2.matrix(roles, mods, canEdit), grid: (perms) => mod2.grid(perms, mods) };
};

const ROLES = [
  { _id: 'a', roleCode: 'ADMIN', roleName: 'Admin', permissions: ['AUDIT_READ', 'BRAND_READ', 'DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'USER_CREATE'] },
  { _id: 'm', roleCode: 'OUTLET_MAKER', roleName: 'Outlet Maker', permissions: ['DSR_READ', 'DSR_CREATE', 'DSR_UPDATE', 'REPORT_READ', 'OUTLET_READ'] },
  { _id: 'x', roleCode: 'LEGACY_MIX', roleName: 'Legacy mix', separationConflict: true, permissions: ['DSR_CREATE', 'DSR_POST'] },
];

test('the matrix renders one row per role and one column per module, with grouped headers and accessible read-only cells', async () => {
  const { matrix } = await renderAll(ROLES);
  const html = matrix();
  assert.equal((html.match(/<tr /g) || []).length + (html.match(/<tr>/g) || []).length, 2 + ROLES.length, 'two header rows + one row per role');
  for (const label of ['DSR workflow', 'Master data', 'Administration']) assert.match(html, new RegExp(`scope="colgroup"[^>]*>${label}<`));
  assert.equal((html.match(/role="img"/g) || []).length, ROLES.length * modules.length, 'one cell per role x module');
  assert.match(html, /aria-label="Outlet Maker · DSR: Read, Create, Update granted; Verify, Post not granted"/);
  assert.match(html, /aria-label="Outlet Maker · Audit: no access"/);
  assert.doesNotMatch(html, /type="checkbox"/, 'cells are not editable controls');
  assert.match(html, /aria-label="Fixed role"/, 'the Admin role shows a lock instead of an edit button');
  assert.doesNotMatch(html, /Edit permissions of Admin/);
  assert.match(html, /aria-label="Edit permissions of Outlet Maker"/);
  assert.match(html, /aria-label="View details of Admin"/);
  assert.match(html, /aria-label="Combines DSR entry and approval"/, 'legacy combined role is flagged');
  assert.match(html, /System · 5 of 20/);
  assert.match(html, /Custom · 2 of 20/);
  assert.doesNotMatch(matrix(false), /Edit permissions of/, 'no edit control without edit rights');
});

test('the read-only grid shows granted / not granted per permission and no controls', async () => {
  const { grid } = await renderAll(ROLES);
  const html = grid(['REPORT_READ', 'DSR_READ']);
  assert.doesNotMatch(html, /<input/);
  assert.match(html, /Read DSR: granted/);
  assert.match(html, /Create DSR: not granted/);
  assert.match(html, /Read Report: granted/);
  const total = modules.reduce((n, m) => n + m.permissions.length, 0);
  assert.equal((html.match(/: (not )?granted<\/span>/g) || []).length, total);
});

test('rendered Role Master: the Admin row shows Item Master granted, and the grid has one Activate / Deactivate column for DELETE and STATUS_UPDATE', async () => {
  const all = [...modules, item];
  const { matrix, grid } = await renderAll(ROLES, all);
  const html = matrix();
  assert.match(html, /aria-label="Admin · Item Master: Read, Create, Update, Activate \/ Deactivate granted"/, 'Admin shows its real Item Master access');
  assert.match(html, /aria-label="Admin · DSR: Read, Verify, Post granted; Create, Update not granted"/, 'and still no Outlet Maker entry');
  assert.match(html, /aria-label="Outlet Maker · Item Master: no access"/, 'other roles are shown as stored');
  assert.match(html, /aria-label="Legacy mix · Item Master: no access"/);
  const g = grid(['ITEM_MASTER_STATUS_UPDATE', 'BRAND_DELETE']);
  const headers = [...g.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
  assert.deepEqual(headers, ['Module', 'Read (R)', 'Create (C)', 'Update (U)', 'Activate / Deactivate (A)', 'Verify (V)', 'Post (P)']);
  assert.match(g, /title="ITEM_MASTER_STATUS_UPDATE · granted"/, 'the exact code stays visible');
  assert.match(g, /title="BRAND_DELETE · granted"/);
  assert.match(g, /Activate \/ Deactivate Item Master: granted/);
  assert.match(g, /Activate \/ Deactivate Brand: granted/);
  const total = all.reduce((n, m) => n + m.permissions.length, 0);
  assert.equal((g.match(/: (not )?granted<\/span>/g) || []).length, total, 'every permission still has exactly one cell');
});

// SAP holds Read and Retry: both started with R, so the SAP cell read "R R". Retry is "T" (reTry) everywhere the letters appear.
const sap = mod('SAP', 'SAP', ['READ', 'RETRY']);

test('Retry is shown as T: letter, legend wording and tooltip names', () => {
  assert.equal(actionAbbr('RETRY'), 'T');
  assert.equal(actionName('RETRY'), 'Retry');
  assert.equal(actionNameWithAbbr('RETRY'), 'Retry (T)');
  assert.deepEqual(actionsOf([...modules, sap]).map(actionAbbr), ['R', 'C', 'U', 'A', 'V', 'P', 'T']);
  const a = moduleAccess(['SAP_READ'], sap);
  assert.equal(cellLabel('Admin', sap, a, { letters: true }), 'Admin · SAP: Read (R) granted; Retry (T) not granted', 'visible tooltip carries the letters');
  assert.equal(cellLabel('Admin', sap, a), 'Admin · SAP: Read granted; Retry not granted', 'the accessible label stays plain words');
});

test('no module cell shows the same letter twice, in the real server registry', () => {
  const src = fs.readFileSync(path.join(here, '../../../backend/src/config/permissions.js'), 'utf8');
  const crud = ['READ', 'CREATE', 'UPDATE', 'DELETE'];
  const registry = [...src.matchAll(/\{ key: '([A-Z_]+)', label: '([^']+)', actions: (CRUD|\[[^\]]*\]) \}/g)]
    .map(([, key, label, acts]) => mod(key, label, acts === 'CRUD' ? crud : [...acts.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1])));
  assert.ok(registry.length >= 16 && registry.some((m) => m.key === 'SAP'), `registry parsed (${registry.length} modules)`);
  assert.deepEqual(abbrClashes(registry), []);
  assert.deepEqual(abbrClashes([mod('X', 'X', ['READ', 'REOPEN'])]), [{ module: 'X', letter: 'R', actions: ['READ', 'REOPEN'] }], 'a future clash is caught');
  assert.deepEqual(abbrClashes([mod('Y', 'Y', ['DELETE', 'STATUS_UPDATE'])]), [], 'DELETE and STATUS_UPDATE share one column, not a clash');
});

test('rendered SAP cell, legend and detail grid use T for Retry', async () => {
  const { matrix, grid } = await renderAll(ROLES, [...modules, sap]);
  const html = matrix();
  assert.match(html, /title="SAP: Read \(R\), Retry \(T\)"/, 'module header tooltip');
  assert.match(html, /title="Admin · SAP: Read \(R\), Retry \(T\) granted"/, 'cell tooltip');
  assert.match(html, /aria-label="Admin · SAP: Read, Retry granted"/);
  const cell = html.split('aria-label="Admin · SAP:')[1].split('</td>')[0];
  assert.deepEqual([...cell.matchAll(/>([A-Z])</g)].map((m) => m[1]), ['R', 'T'], 'the SAP cell reads R T, not R R');
  assert.match(grid(['SAP_RETRY']), /Retry <span[^>]*>\(T\)<\/span>/, 'detail view header');
});
