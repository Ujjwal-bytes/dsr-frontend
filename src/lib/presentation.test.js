// Presentation helpers: labels, number/date formatting and friendly error text. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { titleCase, roleLabel, permissionLabel, sortPermissions, actionLabel, entityLabel, orDash } from './labels.js';
import { roleHasPermission, MAKER_ONLY_PERMISSIONS } from './access.js';
import { num, compactNum, fmtDate, fmtDateTime, isoDay, errMsg } from './format.js';

test('permission codes become readable labels without touching the stored value', () => {
  const stored = 'REPORT_READ';
  assert.equal(permissionLabel(stored), 'Report Read');
  assert.equal(stored, 'REPORT_READ');
  assert.equal(permissionLabel('DSR_VERIFY'), 'DSR Verify');
  assert.equal(permissionLabel('TAX_CODE_CREATE'), 'Tax Code Create');
  assert.equal(permissionLabel('GL_UPDATE'), 'GL Update');
  assert.equal(permissionLabel('USER_DELETE'), 'User Delete');
});

test('permissions are ordered by resource then action', () => {
  assert.deepEqual(sortPermissions(['DSR_POST', 'DSR_READ', 'AUDIT_READ', 'DSR_CREATE']), ['AUDIT_READ', 'DSR_READ', 'DSR_CREATE', 'DSR_POST']);
});

test('role, action and entity labels', () => {
  assert.equal(roleLabel('OUTLET_MAKER'), 'Outlet Maker');
  assert.equal(roleLabel('CORPORATE_CHECKER'), 'Corporate Checker');
  assert.equal(roleLabel(undefined), '—');
  assert.equal(actionLabel('REPORT_EXPORTED'), 'Report Exported');
  assert.equal(actionLabel('DSR_POSTED'), 'DSR Posted');
  assert.equal(actionLabel('SOMETHING_NEW'), 'Something New');
  assert.equal(entityLabel('DSR_RECORD'), 'DSR');
  assert.equal(entityLabel('tax-codes'), 'Tax Code');
  assert.equal(titleCase(''), '');
});

test('empty values never render as undefined / null / NaN', () => {
  for (const v of [undefined, null, '', NaN]) assert.equal(orDash(v), '—');
  assert.equal(orDash(0), 0);
  for (const v of [undefined, null, '', 'abc', NaN]) {
    assert.equal(num(v), '0.00');
    assert.equal(compactNum(v), '0');
    assert.equal(fmtDate(v), '—');
    assert.equal(fmtDateTime(v), '—');
    assert.equal(isoDay(v), '');
  }
});

test('amounts use the reference sheets\' grouping and two decimals', () => {
  assert.equal(num(186409), '1,86,409.00');
  assert.equal(num('1234.5'), '1,234.50');
  assert.equal(num(-13.05), '-13.05');
  assert.equal(num(0), '0.00');
});

test('dates share one format', () => {
  assert.equal(fmtDate('2026-10-03T00:00:00.000Z'), '03 Oct 2026');
  assert.match(fmtDateTime('2026-10-03T09:25:00.000Z'), /^\d{2} Oct 2026, \d{2}:\d{2}$/);
  assert.equal(isoDay('2026-10-03T00:00:00.000Z'), '2026-10-03');
});

test('server errors are translated into plain sentences', () => {
  const api = (message, status = 400, errors) => ({ response: { status, data: { message, errors } } });
  assert.equal(errMsg(api('Duplicate field value entered for: outletId, businessDate')), 'A DSR already exists for this outlet and business date.');
  assert.equal(errMsg(api('Duplicate field value entered for: email')), 'A record with the same e-mail already exists.');
  assert.equal(errMsg(api('Validation Error', 400, ['Name cannot exceed 50 characters', 'Email is required'])), 'Name cannot exceed 50 characters · Email is required');
  assert.equal(errMsg(api('Access denied: Requires permission [USER_READ]', 403)), 'You do not have permission to do this.');
  assert.equal(errMsg(api('Invalid identifier supplied')), 'That record is no longer valid. Refresh the page and try again.');
  assert.equal(errMsg(api('MongoServerError: boom')), 'Something went wrong. Please try again.');
  assert.equal(errMsg(api('Internal Server Error', 500)), 'The server had a problem completing the request. Please try again.');
  assert.equal(errMsg({ code: 'ERR_NETWORK', message: 'Network Error' }), 'Cannot reach the server. Check your connection and try again.');
  assert.equal(errMsg(api('Variation Remarks are required and must be at least 20 characters when Variation is YES.')), 'Variation Remarks are required and must be at least 20 characters when Variation is YES.');
});

test('Admin never holds the Outlet Maker permissions, whatever else it can do', () => {
  const admin = { roleCode: 'ADMIN', permissions: ['DSR_CREATE', 'DSR_UPDATE', 'USER_READ'] };
  for (const p of MAKER_ONLY_PERMISSIONS) assert.equal(roleHasPermission(admin, p), false);
  for (const p of ['USER_READ', 'AUDIT_READ', 'ITEM_CREATE', 'DSR_VERIFY', 'REPORT_READ']) assert.equal(roleHasPermission(admin, p), true);
  const maker = { roleCode: 'OUTLET_MAKER', permissions: ['DSR_CREATE', 'DSR_UPDATE', 'DSR_READ'] };
  assert.equal(roleHasPermission(maker, 'DSR_CREATE'), true);
  assert.equal(roleHasPermission(maker, 'USER_READ'), false);
  const checker = { roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST'] };
  assert.equal(roleHasPermission(checker, 'DSR_CREATE'), false);
  assert.equal(roleHasPermission(checker, 'DSR_VERIFY'), true);
  assert.equal(roleHasPermission({ roleCode: 'VIEWER', permissions: ['DSR_READ'] }, 'DSR_UPDATE'), false);
  assert.equal(roleHasPermission(null, 'DSR_READ'), false);
});

test('outletLabel shows the WBS only when the outlet has one (an Outlet Code can be shared)', async () => {
  const { outletLabel } = await import('./labels.js');
  assert.strictEqual(outletLabel({ outletCode: 'O1BUTT', outletName: 'NF H2 FC BUTTERFLY' }), '[O1BUTT] NF H2 FC BUTTERFLY');
  assert.strictEqual(outletLabel({ outletCode: 'O1BUTT', wbs: '', outletName: 'NF H2 FC BUTTERFLY' }), '[O1BUTT] NF H2 FC BUTTERFLY');
  assert.strictEqual(outletLabel({ outletCode: 'O27BFI', wbs: 'NF-H2SQ-KIOSK9.2627.001', outletName: 'NF RO POS BIKAJI' }), '[O27BFI · NF-H2SQ-KIOSK9.2627.001] NF RO POS BIKAJI');
  assert.strictEqual(outletLabel(null), '');
});

test('dsrOutlet falls back to the identity stored on the DSR when the outlet document no longer exists', async () => {
  const { dsrOutlet, outletLabel } = await import('./labels.js');
  const live = { outletCode: 'O1BUTT', outletName: 'Live', wbs: '' };
  assert.equal(dsrOutlet({ outletId: live, outletCode: 'O1BUTT' }), live);
  const old = { outletId: null, outletCode: 'O001', outletWbs: '', outletSnapshot: { outletCode: 'O001', wbs: '', outletName: 'Downtown Gourmet Flagship', provisionalLocation: false } };
  assert.equal(outletLabel(dsrOutlet(old)), '[O001] Downtown Gourmet Flagship · OUTLET RETIRED');
  const bare = { outletId: null, outletCode: 'U001', outletWbs: 'W1' };
  assert.equal(outletLabel(dsrOutlet(bare)), '[U001 · W1] · OUTLET RETIRED');
  assert.equal(dsrOutlet(null), null);
});
