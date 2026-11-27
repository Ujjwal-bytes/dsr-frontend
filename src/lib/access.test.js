import test from 'node:test';
import assert from 'node:assert';
import { accessibleOutletIds, outletsInScope, isOutletScopedRole } from './access.js';

const outlets = [{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }];

test('report outlet lookups follow the server read scope', () => {
  assert.strictEqual(accessibleOutletIds({ roleCode: 'ADMIN', outletAccess: [{ _id: 'a' }] }), null);
  assert.deepStrictEqual(outletsInScope({ roleCode: 'OUTLET_MAKER', outletAccess: [{ _id: 'b' }] }, outlets).map((o) => o._id), ['b']);
  assert.deepStrictEqual(outletsInScope({ roleCode: 'OUTLET_MAKER', outletAccess: [] }, outlets), [], 'a maker with no outlets sees none');
  assert.strictEqual(outletsInScope({ roleCode: 'CORPORATE_CHECKER', outletAccess: [] }, outlets).length, 3, 'checker without a list sees all (P16)');
  assert.deepStrictEqual(outletsInScope({ roleCode: 'VIEWER', outletAccess: ['c'] }, outlets).map((o) => o._id), ['c']);
  assert.deepStrictEqual(outletsInScope(null, outlets), []);
});

test('custom roles: maker permissions mean assigned outlets only; otherwise the checker / viewer rule', () => {
  const maker = { roleCode: 'AREA_MAKER', permissions: ['DSR_READ', 'DSR_CREATE'], outletAccess: [] };
  assert.strictEqual(isOutletScopedRole(maker), true);
  assert.deepStrictEqual(outletsInScope(maker, outlets), [], 'a custom maker role with no outlets sees none');
  const auditor = { roleCode: 'AUDITOR', permissions: ['DSR_READ', 'REPORT_READ'], outletAccess: [] };
  assert.strictEqual(isOutletScopedRole(auditor), false);
  assert.strictEqual(outletsInScope(auditor, outlets).length, 3);
  assert.strictEqual(isOutletScopedRole({ roleCode: 'CORPORATE_CHECKER', permissions: ['DSR_UPDATE'] }), false, 'system checker keeps P16');
  assert.strictEqual(isOutletScopedRole({ roleCode: 'OUTLET_MAKER', permissions: [] }), true);
});
