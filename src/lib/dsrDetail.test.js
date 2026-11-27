import test from 'node:test';
import assert from 'node:assert';
import { dsrTimeline, excessShort } from './dsrDetail.js';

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
