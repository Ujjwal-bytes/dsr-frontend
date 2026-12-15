import test from 'node:test';
import assert from 'node:assert';
import { dsrTimeline, excessShort, fiscalYearOf } from './dsrDetail.js';

const maker = { _id: 'm1', name: 'Maker One' };
const checker = { _id: 'c1', name: 'Checker One' };

test('timeline follows workflowHistory and resolves names from the populated people', () => {
  const record = {
    createdAt: '2026-10-01T09:00:00Z', createdBy: maker, submittedBy: maker, sentBackBy: checker, postedBy: checker,
    workflowHistory: [
      { event: 'SUBMITTED', at: '2026-10-01T10:00:00Z', by: 'm1' },
      { event: 'SENT_BACK', at: '2026-10-02T10:00:00Z', by: 'c1' },
      { event: 'RESUBMITTED', at: '2026-10-03T10:00:00Z', by: 'm1' },
      { event: 'VERIFIED', at: '2026-10-04T10:00:00Z', by: 'c1' },
      { event: 'POSTED', at: '2026-10-04T10:00:00Z', by: 'unknown' },
    ],
  };
  const t = dsrTimeline(record);
  assert.deepStrictEqual(t.map((e) => e.label), ['Created', 'Submitted', 'Sent back', 'Resubmitted', 'Verified', 'Posted']);
  assert.deepStrictEqual(t.map((e) => e.by), ['Maker One', 'Maker One', 'Checker One', 'Maker One', 'Checker One', '']);
});

test('timeline falls back to the step timestamps on records without history', () => {
  const t = dsrTimeline({
    createdAt: '2026-10-01T09:00:00Z', createdBy: maker,
    submittedAt: '2026-10-01T10:00:00Z', submittedBy: maker,
    verifiedAt: '2026-10-02T10:00:00Z', verifiedBy: checker,
    postedAt: 'not a date',
  });
  assert.deepStrictEqual(t.map((e) => [e.event, e.by]), [['CREATED', 'Maker One'], ['SUBMITTED', 'Maker One'], ['VERIFIED', 'Checker One']]);
});

test('timeline of a fresh draft is just its creation; nothing for no record', () => {
  assert.deepStrictEqual(dsrTimeline({ createdAt: '2026-10-01T09:00:00Z', createdBy: 'm1' }).map((e) => [e.event, e.by]), [['CREATED', '']]);
  assert.deepStrictEqual(dsrTimeline(null), []);
});

test('excess / short is spelled out, never colour only', () => {
  assert.deepStrictEqual(excessShort(120), { v: 120, word: 'Excess', tone: 'excess' });
  assert.deepStrictEqual(excessShort(-80.5), { v: -80.5, word: 'Short', tone: 'short' });
  assert.deepStrictEqual(excessShort(0), { v: 0, word: 'Balanced', tone: 'balanced' });
  assert.strictEqual(excessShort(undefined).word, 'Balanced');
});

test('fiscal year: SAP\'s value once sent, else April-March from the business date, named by its start year', () => {
  const at = (iso) => fiscalYearOf({ businessDate: `${iso}T00:00:00.000Z` });
  assert.equal(at('2026-12-01'), '2026');
  assert.equal(at('2027-02-15'), '2026');
  assert.equal(at('2027-03-31'), '2026');
  assert.equal(at('2027-04-01'), '2027');
  assert.equal(at('2026-01-01'), '2025');
  assert.equal(fiscalYearOf({ businessDate: '2027-02-15T00:00:00.000Z', sapStatus: 'SENT', sapFiscalYear: '2026' }), '2026', 'SAP\'s own value wins');
  assert.equal(fiscalYearOf({ businessDate: '2026-12-01T00:00:00.000Z', sapFiscalYear: '2027' }), '2027');
  assert.equal(fiscalYearOf({}), '');
  assert.equal(fiscalYearOf({ businessDate: 'not a date' }), '');
  assert.equal(fiscalYearOf(null), '');
});
