// Header bell (lib/bellNotifications.js): who gets one, the badge, age text, and where each item and "View all" leads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bellKind, bellBadge, ageText, itemStatus, itemTarget, viewAllTarget, bellLabel, panelPlacement } from './bellNotifications.js';
import { roleHasPermission } from './access.js';

const MAKER = { roleCode: 'OUTLET_MAKER', permissions: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ'] };
const CHECKER = { roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ'] };
const ADMIN = { roleCode: 'ADMIN', permissions: [] };
const VIEWER = { roleCode: 'VIEWER', permissions: ['DSR_READ', 'REPORT_READ'] };
const can = (u) => (p) => roleHasPermission(u, p);

test('who gets a bell (same rule as the server)', () => {
  assert.equal(bellKind(MAKER, can(MAKER)), 'maker');
  assert.equal(bellKind(CHECKER, can(CHECKER)), 'checker');
  assert.equal(bellKind(ADMIN, can(ADMIN)), 'admin', 'Admin gets the SAP bell, not the DSR queue');
  assert.equal(bellKind(VIEWER, can(VIEWER)), null);
  assert.equal(bellKind(null, () => true), null);
  const custom = (permissions) => { const u = { roleCode: 'AREA_X', permissions }; return bellKind(u, can(u)); };
  assert.equal(custom(['DSR_READ', 'DSR_POST']), 'checker');
  assert.equal(custom(['DSR_READ', 'DSR_UPDATE']), 'maker');
  assert.equal(custom(['DSR_CREATE', 'DSR_UPDATE']), null, 'no DSR_READ: could open nothing');
  assert.equal(custom(['DSR_VERIFY']), null);
});

test('badge = RED count, hidden at 0 or before loading; labels and ages', () => {
  assert.equal(bellBadge(0), null);
  assert.equal(bellBadge(undefined), null);
  assert.equal(bellBadge(3), '3');
  assert.equal(bellBadge(150), '99+');
  assert.equal(bellLabel(0), 'Notifications');
  assert.equal(bellLabel(1), 'Notifications: 1 needs your action');
  assert.equal(bellLabel(4), 'Notifications: 4 need your action');
  assert.deepEqual([0, 1, 3].map(ageText), ['Today', '1 day', '3 days']);
  assert.equal(ageText(null), '');
  assert.equal(itemStatus({ status: 'SENT_BACK' }), 'Sent back');
  assert.equal(itemStatus({ status: 'MISSING' }), 'Missing');
  assert.equal(itemStatus({ status: 'SUBMITTED', recordType: 'NO_DSR' }), 'No DSR · Submitted', 'a declaration');
  assert.equal(itemStatus({ status: 'SENT_BACK', recordType: 'NO_DSR' }), 'No DSR · Sent back');
  assert.equal(itemStatus({ status: 'SUBMITTED', verified: true }), 'Verified, not posted');
  assert.equal(itemStatus({ status: 'POSTED', sapStatus: 'NEEDS_CHECK' }), 'Needs check');
});

test('each item opens its DSR (or SAP posting); "View all" opens the filtered list', () => {
  const item = { id: 'd1', outletId: 'o2', outletCode: 'O002', businessDate: '2026-10-07', status: 'SENT_BACK', sapStatus: 'FAILED' };
  const range = { from: '2026-10-01', to: '2026-10-08' };
  assert.deepEqual(itemTarget('sentBack', item, can(MAKER)), { to: '/outlet/dsr/d1/edit' });
  assert.deepEqual(itemTarget('saved', item, can(MAKER)), { to: '/outlet/dsr/d1/edit' });
  assert.deepEqual(itemTarget('missing', item, can(MAKER)), { to: '/outlet/dsr/new?date=2026-10-07', switchTo: 'o2' }, 'switches to that outlet first');
  assert.deepEqual(itemTarget('submitted', item, can(CHECKER)), { to: '/checker/verification?search=O002&fromDate=2026-10-07&toDate=2026-10-07&open=d1' });
  assert.deepEqual(itemTarget('sapFailed', item, can(ADMIN)), { to: '/admin/sap-postings?status=FAILED&open=d1' });
  assert.deepEqual(itemTarget('sapPaused', {}, can(ADMIN)), { to: '/admin/sap-postings' });
  // a maker without DSR_UPDATE reads the DSR in the list; without DSR_CREATE a missing day is plain information
  const reader = { roleCode: 'AREA_X', permissions: ['DSR_READ', 'DSR_CREATE'] };
  assert.deepEqual(itemTarget('sentBack', item, can(reader)), { to: '/outlet/dsr?search=O002&fromDate=2026-10-07&toDate=2026-10-07' });
  assert.equal(itemTarget('missing', item, can({ roleCode: 'AREA_X', permissions: ['DSR_READ', 'DSR_UPDATE'] })), null);

  assert.equal(viewAllTarget({ key: 'sentBack', range }, can(MAKER)), '/outlet/dsr?status=SENT_BACK&fromDate=2026-10-01&toDate=2026-10-08');
  assert.equal(viewAllTarget({ key: 'saved', range }, can(MAKER)), '/outlet/dsr?status=SAVED&fromDate=2026-10-01&toDate=2026-10-08');
  assert.equal(viewAllTarget({ key: 'missing', range }, can(MAKER)), '/reports?tab=missing&fromDate=2026-10-01&toDate=2026-10-08');
  assert.equal(viewAllTarget({ key: 'missing', range }, () => false), null, 'no REPORT_READ: no View all');
  assert.equal(viewAllTarget({ key: 'submitted', range }, can(CHECKER)), '/checker/verification?fromDate=2026-10-01&toDate=2026-10-08');
  assert.equal(viewAllTarget({ key: 'sapFailed', range: null }, can(ADMIN)), '/admin/sap-postings?status=FAILED');
  assert.equal(viewAllTarget({ key: 'sapNeedsCheck', range: null }, can(ADMIN)), '/admin/sap-postings?status=NEEDS_CHECK');
  assert.equal(viewAllTarget({ key: 'sapPaused', range: null }, can(ADMIN)), null);
});

test('the panel stays on screen: full width under the header on phones, clamped under the bell from 640px', () => {
  for (const vw of [360, 390]) {
    const p = panelPlacement(vw, 800, { right: vw - 60, bottom: 62 }, 69);
    assert.equal(p.mobile, true);
    assert.deepEqual([p.left, p.width, p.left + p.width], [8, vw - 16, vw - 8]);
    assert.equal(p.top, 73, 'just under the header');
    assert.ok(p.maxHeight <= 800 * 0.7);
  }
  for (const vw of [768, 1024, 1440]) {
    const p = panelPlacement(vw, 900, { right: vw - 120, bottom: 58 }, 69);
    assert.equal(p.mobile, false);
    assert.equal(p.width, 384);
    assert.equal(p.left + p.width, vw - 120, 'right-aligned to the bell');
    assert.ok(p.maxHeight <= 576);
  }
  // A bell near the left edge, or a narrow window: clamped to 8px margins, width at most viewport - 16px.
  assert.equal(panelPlacement(1024, 900, { right: 100, bottom: 58 }, 69).left, 8);
  const narrow = panelPlacement(650, 900, { right: 200, bottom: 58 }, 69);
  assert.deepEqual([narrow.left, narrow.width], [8, 384]);
  const tiny = panelPlacement(640, 400, { right: 630, bottom: 58 }, 69);
  assert.ok(tiny.left >= 8 && tiny.left + tiny.width <= 632);
});
