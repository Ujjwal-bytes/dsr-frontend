// DSR List filter / aging helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { agingLabel, dateRangeError, DATE_TYPE_LABELS } from './dsrFilters.js';

test('a From Date after the To Date is reported; equal or open ranges are fine', () => {
  assert.equal(dateRangeError('2026-10-05', '2026-10-01'), 'From Date cannot be later than To Date');
  assert.equal(dateRangeError('2026-10-01', '2026-10-01'), '');
  assert.equal(dateRangeError('2026-10-01', ''), '');
  assert.equal(dateRangeError('', ''), '');
});

test('the three date types are separate and clearly labelled', () => {
  assert.deepEqual(Object.keys(DATE_TYPE_LABELS), ['businessDate', 'submittedDate', 'createdDate']);
  assert.equal(DATE_TYPE_LABELS.businessDate, 'Business Date');
  assert.match(DATE_TYPE_LABELS.submittedDate, /Submitted Date/);
});

test('the aging label shows the stage, Day 0 based days and elapsed hours', () => {
  assert.equal(agingLabel(null), '');
  assert.equal(agingLabel({ label: 'Checker Review Pending', calendarDays: 0, elapsedHours: 3.5 }), 'Checker Review Pending · Day 0 (3.5 h)');
  assert.equal(agingLabel({ label: 'Maker Correction Pending', calendarDays: 3, elapsedHours: 72.2 }), 'Maker Correction Pending · Day 3 (72.2 h)');
  assert.equal(agingLabel({ label: 'Pending Posting', calendarDays: null, elapsedHours: null }), 'Pending Posting');
});

