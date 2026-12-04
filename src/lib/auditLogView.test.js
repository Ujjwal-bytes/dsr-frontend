// Audit Log screen: link and page follow AUDIT_READ, readable action labels, India time "04 Dec 2026, 2:30 PM", the before / after rows of the
// details panel, and filters kept in the URL (last 7 days by default).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle, fwd } from './appRender.testutil.js';
import { actionLabel, ACTION_LABELS } from './labels.js';
import {
  fmtAuditTime, fieldLabel, formatValue, changeRows, changeLine, parseAuditQuery, auditSearch, auditApiParams, defaultRange, rangeError,
  activeFilterCount, auditDsrLink,
} from './auditLogView.js';

let sidebar; let app; let panel;
test.before(async () => {
  [sidebar, app] = await Promise.all([
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { MemoryRouter } from 'react-router-dom';\nimport Sidebar from ${fwd('components/Sidebar.jsx')};\nexport const html = () => renderToStaticMarkup(<MemoryRouter initialEntries={['/dashboard']}><Sidebar /></MemoryRouter>);\n`),
    bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport App from ${fwd('App.jsx')};\nexport const html = () => renderToStaticMarkup(<App />);\n`),
  ]);
});

const LOOKUPS = ['OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'];
const USERS = {
  admin: { name: 'Admin', roleCode: 'ADMIN', permissions: [] },
  maker: { name: 'Maker', roleCode: 'OUTLET_MAKER', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ', ...LOOKUPS], outletAccess: [] },
  checker: { name: 'Checker', roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ', ...LOOKUPS] },
  viewer: { name: 'Viewer', roleCode: 'VIEWER', permissions: ['REPORT_READ', 'DSR_READ', ...LOOKUPS] },
  // a custom role an Admin might give AUDIT_READ alone: the link, the page and the API all follow that one permission
  auditor: { name: 'Auditor', roleCode: 'AUDITOR', permissions: ['AUDIT_READ'] },
};
const as = (key, fn) => { globalThis.__user = USERS[key]; return fn(); };
const auditLink = (html) => /href="\/admin\/audit"/.test(html);
const DENIED = /You do not have access to this page/;

test('sidebar: the Audit Log link is shown exactly to users with AUDIT_READ (Admin through its bypass)', () => {
  assert.equal(auditLink(as('admin', () => sidebar.html())), true, 'admin');
  for (const key of ['maker', 'checker', 'viewer']) assert.equal(auditLink(as(key, () => sidebar.html())), false, key);
  const auditor = as('auditor', () => sidebar.html());
  assert.equal(auditLink(auditor), true, 'AUDIT_READ alone shows the link');
  assert.match(auditor, /Administration/);
  for (const to of ['/admin/users', '/admin/templates', '/admin/roles']) assert.doesNotMatch(auditor, new RegExp(`href="${to}"`), `${to} is not opened by AUDIT_READ`);
});

test('page: /admin/audit opens for AUDIT_READ and is refused to maker, checker and viewer', () => {
  globalThis.__path = '/admin/audit';
  const admin = as('admin', () => app.html());
  assert.doesNotMatch(admin, DENIED);
  assert.match(admin, /<h1[^>]*>Audit Log<\/h1>/);
  for (const label of ['From', 'To', 'User', 'Action', 'Outlet']) assert.match(admin, new RegExp(`<span class="section-title">${label}</span>`), label);
  assert.match(admin, /Export CSV/);
  assert.match(admin, /Export Excel/);
  assert.match(admin, /type="search"/, 'free-text search box');
  assert.doesNotMatch(as('auditor', () => app.html()), DENIED);
  for (const key of ['maker', 'checker', 'viewer']) assert.match(as(key, () => app.html()), DENIED, key);
});

test('action labels are readable, never the raw code', () => {
  assert.equal(actionLabel('DSR_SUBMITTED'), 'DSR Submitted');
  assert.equal(actionLabel('AUDIT_EXPORTED'), 'Audit Log Exported');
  assert.equal(actionLabel('ROLE_PERMISSIONS_UPDATED'), 'Role Permissions Updated');
  assert.equal(actionLabel('SOMETHING_NEW_HAPPENED'), 'Something New Happened', 'unknown codes still read as words');
  for (const label of Object.values(ACTION_LABELS)) assert.doesNotMatch(label, /_/);
});

test('India time: "04 Dec 2026, 2:30 PM", whatever the browser zone', () => {
  assert.equal(fmtAuditTime('2026-12-04T09:00:00Z'), '04 Dec 2026, 2:30 PM');
  assert.equal(fmtAuditTime('2026-12-03T18:45:00Z'), '04 Dec 2026, 12:15 AM', 'past midnight in India is the next day');
  assert.equal(fmtAuditTime('2026-12-04T06:35:00Z'), '04 Dec 2026, 12:05 PM');
  assert.equal(fmtAuditTime(null), '—');
  assert.equal(fmtAuditTime('not a date'), '—');
});

test('before / after: "field: old → new" rows, lists as added / removed, plain facts, readable values', () => {
  const rows = changeRows({
    changes: [
      { field: 'grossRevenue', before: 100000, after: 150000.5 },
      { field: 'outletSnapshot.outletName', before: 'Old', after: 'New' },
      { field: 'status', before: null, after: 'ACTIVE' },
      { field: 'permissions', before: ['A'], after: ['B'], added: ['B'], removed: ['A'] },
    ],
    facts: [{ field: 'businessDate', value: '2026-12-03T00:00:00.000Z' }, { field: 'hasVariation', value: false }, { field: 'password', value: '[hidden]' }],
  });
  assert.deepEqual(rows.map(changeLine), [
    'Gross revenue: 1,00,000 → 1,50,000.5',
    'Outlet snapshot › Outlet name: Old → New',
    'Status: — → ACTIVE',
    'Permissions: added B; removed A',
    'Business date: 03 Dec 2026',
    'Has variation: No',
    'Password: [hidden]',
  ]);
  assert.equal(rows[0].kind, 'change');
  assert.equal(rows[3].kind, 'list');
  assert.equal(rows[4].kind, 'fact');
  assert.equal(fieldLabel('dsrRecordId'), 'DSR record ID');
  assert.equal(formatValue([]), '(none)');
  assert.equal(formatValue([{ a: 1 }, { a: 2 }]), '2 entries');
  assert.equal(formatValue('2026-12-04T09:00:00.000Z'), '04 Dec 2026, 2:30 PM');
  assert.deepEqual(changeRows({}), []);
});

test('details panel renders the before / after list (no raw JSON) and a link to the DSR', async () => {
  panel = panel || await bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport { MemoryRouter } from 'react-router-dom';\nimport { DetailsPanel } from ${fwd('pages/admin/AuditLog.jsx')};\nexport const html = (props) => renderToStaticMarkup(<MemoryRouter><DetailsPanel onClose={() => {}} {...props} /></MemoryRouter>);\n`);
  const record = {
    _id: 'a1', timestamp: '2026-12-04T09:00:00Z', userName: 'Outlet Operator', userEmail: 'o@x.test', role: 'OUTLET_MAKER', action: 'DSR_UPDATED',
    entity: 'DSR_RECORD', entityLabel: 'DSR', entityId: 'd1', outletCode: 'O001', summary: 'Updated DSR O001 (SAVED)',
    subject: { text: 'DSR · O001 · 03 Dec 2026', dsr: { _id: 'd1', outletCode: 'O001', businessDate: '2026-12-03T00:00:00.000Z' } },
    changes: [{ field: 'grossRevenue', before: 100, after: 150 }], facts: [],
  };
  const html = panel.html({ record, canOpenDsr: true });
  assert.match(html, /Changes \(before → after\)/);
  assert.match(html, /Gross revenue<\/div>.*?>100<\/span>.*?aria-label="changed to".*?>150<\/span>/s);
  assert.match(html, /04 Dec 2026, 2:30 PM/);
  assert.match(html, /Outlet Maker/);
  assert.match(html, /href="\/outlet\/dsr\?search=O001&amp;fromDate=2026-12-03&amp;toDate=2026-12-03"[^>]*>Open this DSR/);
  assert.doesNotMatch(html, /<pre|\{&quot;/, 'no raw JSON');
  assert.doesNotMatch(panel.html({ record, canOpenDsr: false }), /Open this DSR/, 'no DSR link without DSR_READ');
  assert.equal(panel.html({ record: null }), '');
});

test('filters live in the URL: last 7 days by default, a cleared date stays cleared, empty filters are left out', () => {
  const now = new Date('2026-12-04T20:00:00Z'); // 05 Dec 01:30 in India
  assert.deepEqual(defaultRange(now), { fromDate: '2026-11-29', toDate: '2026-12-05' });
  const fresh = parseAuditQuery(new URLSearchParams(''), now);
  assert.deepEqual(fresh, { fromDate: '2026-11-29', toDate: '2026-12-05', userId: '', action: '', outletCode: '', search: '' });
  const cleared = parseAuditQuery(new URLSearchParams('fromDate=&toDate=&action=LOGIN'), now);
  assert.equal(cleared.fromDate, '');
  assert.equal(cleared.action, 'LOGIN');
  const qs = auditSearch({ ...fresh, userId: 'u1', search: ' slip ' });
  assert.equal(qs, 'fromDate=2026-11-29&toDate=2026-12-05&userId=u1&search=slip');
  assert.deepEqual(parseAuditQuery(new URLSearchParams(qs), now), { ...fresh, userId: 'u1', search: 'slip' }, 'a refresh restores the same filters');
  assert.deepEqual(auditApiParams({ ...fresh, outletCode: 'O001', search: 'x' }), { fromDate: '2026-11-29', toDate: '2026-12-05', outletCode: 'O001' });
  assert.equal(rangeError('2026-12-05', '2026-12-01'), 'From date must be on or before To date.');
  assert.equal(rangeError('2026-12-01', '2026-12-05'), '');
  assert.equal(activeFilterCount({ fromDate: 'a', toDate: 'b', action: 'LOGIN' }), 2);
});

test('a DSR entry links to that DSR in the DSR List; other entries have no link', () => {
  assert.equal(auditDsrLink({ subject: { dsr: { _id: 'd1', outletCode: 'O001', businessDate: '2026-12-03T00:00:00.000Z' } } }),
    '/outlet/dsr?search=O001&fromDate=2026-12-03&toDate=2026-12-03');
  assert.equal(auditDsrLink({ subject: { text: 'Brand · B1', dsr: null } }), null);
});
