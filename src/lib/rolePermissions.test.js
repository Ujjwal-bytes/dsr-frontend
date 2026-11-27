// Permission editor logic (selection, groups, locks) and a real render of the editor dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
import { separationConflict } from './rolePermissions.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { toggle, setModule, sameSelection, countIn, inRegistryOrder, unknownCodes, isLocked, lockReason, registryCount, confirmRetiredRemoval, retiredRemovalMessage } from './rolePermissions.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const modules = [
  { key: 'TAX_CODE', label: 'Tax Code', permissions: ['READ', 'CREATE', 'UPDATE', 'DELETE'].map((a) => ({ code: `TAX_CODE_${a}`, action: a })) },
  { key: 'USER', label: 'User', permissions: ['READ', 'CREATE', 'UPDATE', 'DELETE'].map((a) => ({ code: `USER_${a}`, action: a })) },
  { key: 'REPORT', label: 'Report', permissions: [{ code: 'REPORT_READ', action: 'READ' }] },
];
const ctx = { adminOnly: ['USER_CREATE', 'USER_UPDATE', 'USER_DELETE'], protectedRoles: ['ADMIN'], roleCode: 'VIEWER' };

test('toggle adds and removes exactly one permission', () => {
  assert.deepEqual(toggle(['REPORT_READ'], 'TAX_CODE_READ'), ['REPORT_READ', 'TAX_CODE_READ']);
  assert.deepEqual(toggle(['REPORT_READ', 'TAX_CODE_READ'], 'TAX_CODE_READ'), ['REPORT_READ']);
});

test('Select all / Clear all act on one module only and never select a locked Admin-only permission', () => {
  const all = setModule(['REPORT_READ'], modules[0], true, ctx);
  assert.deepEqual(all.sort(), ['REPORT_READ', 'TAX_CODE_CREATE', 'TAX_CODE_DELETE', 'TAX_CODE_READ', 'TAX_CODE_UPDATE']);
  const user = setModule([], modules[1], true, ctx);
  assert.deepEqual(user, ['USER_READ'], 'USER_CREATE / UPDATE / DELETE are Admin-only');
  assert.deepEqual(setModule(all, modules[0], false, ctx), ['REPORT_READ']);
  assert.equal(countIn(all, modules[0]), 4);
  assert.equal(countIn(all, modules[1]), 0);
});

test('an Admin-only permission already held can be unticked but not newly ticked; the Admin role is fully locked', () => {
  assert.equal(isLocked('USER_DELETE', ctx, []), true);
  assert.equal(isLocked('USER_DELETE', ctx, ['USER_DELETE']), false);
  assert.equal(isLocked('TAX_CODE_READ', ctx, []), false);
  assert.equal(isLocked('TAX_CODE_READ', { ...ctx, roleCode: 'ADMIN' }, []), true);
});

test('dirty detection, canonical order and legacy codes', () => {
  assert.equal(sameSelection(['A', 'B'], ['B', 'A']), true);
  assert.equal(sameSelection(['A'], ['A', 'B']), false);
  assert.deepEqual(inRegistryOrder(['REPORT_READ', 'USER_READ', 'TAX_CODE_UPDATE'], modules), ['TAX_CODE_UPDATE', 'USER_READ', 'REPORT_READ']);
  assert.deepEqual(unknownCodes(['REPORT_READ', 'ITEM_READ'], modules), ['ITEM_READ']);
});

// Render the real dialog (bundled with React) and check checkboxes, grouping, preselection, counters and locks.
const renderWith = async (role, registry) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rpe-'));
  const entry = path.join(dir, 'entry.jsx');
  const fwd = (f) => JSON.stringify(path.join(here, '..', f).split(path.sep).join('/'));
  fs.writeFileSync(entry, `import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { NotificationProvider } from ${fwd('components/Notifications.jsx')};\nimport Editor from ${fwd('components/RolePermissionEditor.jsx')};\nexport const html = (role, registry) => renderToStaticMarkup(<NotificationProvider><Editor role={role} registry={registry} onClose={() => {}} onSaved={() => {}} /></NotificationProvider>);\n`);
  const out = path.join(dir, 'out.cjs');
  await build({ entryPoints: [entry], outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent', nodePaths: [path.join(here, '../../node_modules')], loader: { '.jsx': 'jsx' } });
  const html = require(out).html(role, registry);
  fs.rmSync(dir, { recursive: true, force: true });
  return html;
};
const render = (role) => renderWith(role, { modules, adminOnly: ctx.adminOnly, protectedRoles: ['ADMIN'], makerOnly: [] });

test('the editor shows every permission as a switch in a module x action grid, preselected, with counts, locks and Save / Cancel', async () => {
  const html = await render({ _id: '1', roleCode: 'VIEWER', description: 'Read-only', permissions: ['REPORT_READ', 'TAX_CODE_READ'] });
  assert.equal((html.match(/role="switch"/g) || []).length, 9, 'one switch per registry permission');
  assert.equal((html.match(/aria-label="All [^"]+ permissions"/g) || []).length, 3, 'one select / clear checkbox per module');
  assert.match(html, /Tax Code<\/span><span[^>]*>1\/4</);
  assert.match(html, /Report<\/span><span[^>]*>1\/1</);
  assert.match(html, /2 of 9<\/span> permissions selected/);
  const sw = (label) => html.match(new RegExp(`<input type="checkbox" role="switch"[^>]*aria-label="${label}"[^>]*>`))?.[0] || '';
  assert.match(sw('Read Tax Code'), /checked=""/);
  assert.ok(sw('Create Tax Code'));
  assert.doesNotMatch(sw('Create Tax Code'), /checked=""/);
  for (const code of ['TAX_CODE_READ', 'USER_DELETE', 'REPORT_READ']) assert.match(html, new RegExp(code));
  assert.equal((html.match(/role="switch"[^>]*disabled=""/g) || []).length, 3, 'Admin-only switches are disabled');
  assert.equal((html.match(/aria-label="Admin-only permission"/g) || []).length, 3);
  assert.match(html, /Not applicable/, 'an action the module does not have gets no control');
  assert.match(html, /Save permissions/);
  assert.match(html, />Cancel</);
  assert.doesNotMatch(html, /unsaved change/);
});

test('F5 the counter counts only supported registry permissions, so it equals the ticked boxes', () => {
  assert.equal(registryCount(['REPORT_READ', 'TAX_CODE_READ'], modules), 2);
  assert.equal(registryCount(['REPORT_READ', 'ITEM_READ', 'OLD_THING'], modules), 1, 'retired codes are not counted');
  assert.equal(registryCount([], modules), 0);
});

test('F4 confirmation before retired permissions are removed: exact identifiers shown, cancel saves nothing', async () => {
  const calls = [];
  const yes = async (o) => { calls.push(o); return true; };
  const no = async (o) => { calls.push(o); return false; };
  assert.equal(await confirmRetiredRemoval(yes, []), true);
  assert.equal(calls.length, 0, 'nothing retired -> no dialog');
  assert.equal(await confirmRetiredRemoval(yes, ['ITEM_READ', 'OLD_THING']), true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].message, /ITEM_READ, OLD_THING/);
  assert.match(calls[0].confirmLabel, /ITEM_READ, OLD_THING/);
  assert.match(calls[0].message, /Cancel to keep the role unchanged/);
  assert.equal(calls[0].danger, true);
  assert.equal(await confirmRetiredRemoval(no, ['ITEM_READ']), false, 'cancel -> the caller must not save');
  assert.equal(await confirmRetiredRemoval(async () => undefined, ['ITEM_READ']), false, 'a dismissed dialog counts as cancel');
  assert.match(retiredRemovalMessage(['ITEM_READ']), /remove it from the role/);
});

test('F4/F5 the dialog counter matches the ticked boxes and names the retired permissions for a role that holds some', async () => {
  const html = await render({ _id: '1', roleCode: 'VIEWER', description: 'Read-only', permissions: ['REPORT_READ', 'TAX_CODE_READ', 'ITEM_READ', 'OLD_THING'] });
  const ticked = (html.match(/role="switch"[^>]*checked=""/g) || []).length;
  assert.equal(ticked, 2);
  assert.match(html, /2 of 9<\/span> permissions selected/);
  assert.match(html, /ITEM_READ, OLD_THING/);
  assert.match(html, /asked to confirm before they are removed/);
  assert.doesNotMatch(html, /unsaved change/);
});

test('segregation of duties: maker and checker permissions cannot be combined in one non-Admin role', () => {
  assert.deepStrictEqual(separationConflict(['DSR_READ', 'DSR_CREATE', 'DSR_POST']), { maker: ['DSR_CREATE'], checker: ['DSR_POST'] });
  assert.strictEqual(separationConflict(['DSR_READ', 'DSR_CREATE', 'DSR_UPDATE']), null);
  assert.strictEqual(separationConflict(['DSR_VERIFY', 'DSR_POST']), null);
  assert.strictEqual(separationConflict(['DSR_UPDATE', 'DSR_VERIFY'], undefined, 'ADMIN', ['ADMIN']), null, 'the protected Admin role is outside the rule');
});

test('reserved permissions (TEMPLATE_DELETE) are locked like Admin-only ones, with their own reason; one already held can be removed', async () => {
  const rctx = { adminOnly: ['USER_CREATE'], reserved: ['TEMPLATE_DELETE'], protectedRoles: ['ADMIN'], roleCode: 'VIEWER' };
  assert.equal(isLocked('TEMPLATE_DELETE', rctx, []), true);
  assert.equal(isLocked('TEMPLATE_DELETE', rctx, ['TEMPLATE_DELETE']), false, 'held: can be switched off');
  assert.equal(lockReason('TEMPLATE_DELETE', rctx), 'Reserved');
  assert.equal(lockReason('USER_CREATE', rctx), 'Admin-only');
  const tplModules = [{ key: 'TEMPLATE', label: 'Template', permissions: ['READ', 'CREATE', 'UPDATE', 'DELETE'].map((a) => ({ code: `TEMPLATE_${a}`, action: a })) }];
  assert.deepEqual(setModule([], tplModules[0], true, rctx), ['TEMPLATE_READ', 'TEMPLATE_CREATE', 'TEMPLATE_UPDATE'], 'select-all skips the reserved one');
  const html = await renderWith({ _id: '2', roleCode: 'VIEWER', permissions: ['TEMPLATE_READ'] }, { modules: tplModules, adminOnly: [], reserved: ['TEMPLATE_DELETE'], protectedRoles: ['ADMIN'], makerOnly: [] });
  const sw = html.match(/<input type="checkbox" role="switch"[^>]*aria-label="Activate \/ Deactivate Template"[^>]*>/)?.[0] || '';
  assert.match(sw, /disabled=""/);
  assert.match(html, /aria-label="Reserved permission"/);
  assert.match(html, /TEMPLATE_DELETE · Reserved: not used by any action yet/);
  assert.doesNotMatch(html, /aria-label="Admin-only permission"/);
});
