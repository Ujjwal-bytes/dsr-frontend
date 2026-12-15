import test from 'node:test';
import assert from 'node:assert';
import { isNoDsr, noDsrLabel, noDsrState, reasonProblem, makerActions, checkerActions, NO_DSR_REASON_MAX } from './noDsr.js';

test('a declaration is told apart from a DSR (records without recordType are DSRs)', () => {
  assert.strictEqual(isNoDsr({ recordType: 'NO_DSR' }), true);
  assert.strictEqual(isNoDsr({ recordType: 'DSR' }), false);
  assert.strictEqual(isNoDsr({}), false);
  assert.strictEqual(isNoDsr(null), false);
});

test('labels read "No DSR · <state>"', () => {
  assert.strictEqual(noDsrLabel({ recordType: 'NO_DSR', status: 'SUBMITTED' }), 'No DSR · Submitted');
  assert.strictEqual(noDsrLabel({ recordType: 'NO_DSR', status: 'SENT_BACK' }), 'No DSR · Sent back');
  assert.strictEqual(noDsrLabel({ recordType: 'NO_DSR', status: 'APPROVED' }), 'No DSR · Approved');
  assert.strictEqual(noDsrState('ODD'), 'ODD');
});

test('the reason is required and bounded', () => {
  assert.match(reasonProblem('   '), /required/);
  assert.match(reasonProblem('x'.repeat(NO_DSR_REASON_MAX + 1)), /at most/);
  assert.strictEqual(reasonProblem(' Closed for renovation '), '');
});

test('actions follow the workflow: maker after send back, checker while submitted, nothing once approved', () => {
  const d = (status) => ({ recordType: 'NO_DSR', status });
  assert.deepStrictEqual(makerActions(d('SENT_BACK')), ['resubmit', 'discard']);
  assert.deepStrictEqual(makerActions(d('SUBMITTED')), []);
  assert.deepStrictEqual(checkerActions(d('SUBMITTED')), ['approve', 'send-back']);
  assert.deepStrictEqual(checkerActions(d('APPROVED')), []);
  assert.deepStrictEqual(makerActions(d('APPROVED')), []);
  assert.deepStrictEqual(checkerActions({ status: 'SUBMITTED' }), [], 'a DSR is not a declaration');
});
