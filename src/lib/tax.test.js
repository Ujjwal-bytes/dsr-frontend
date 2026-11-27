// Tax helpers used by DSR Entry and the Template editor. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTaxMap, taxCodeProblem, previewTax, groupTaxByColumn, findTaxColumnOverlaps, overlapMessage } from './tax.js';

const taxMap = buildTaxMap([
  { taxCode: 'G5', taxPercentage: 5, status: 'ACTIVE' },
  { taxCode: 'ZR', taxPercentage: 0, status: 'ACTIVE' },
  { taxCode: 'TB', taxPercentage: 40, status: 'INACTIVE' },
]);
const heads = [
  { revenueCode: 'FOOD', revenueHead: 'Food', taxCode: 'G5' },
  { revenueCode: 'GAME', revenueHead: 'Gaming', taxCode: 'ZR' },
  { revenueCode: 'TOB', revenueHead: 'Tobacco', taxCode: 'TB' },
  { revenueCode: 'ZUNK', revenueHead: 'Unknown', taxCode: 'QQ' },
  { revenueCode: 'ZNON', revenueHead: 'None', taxCode: '' },
];

test('a valid 0% Tax Code is fine and gives 0 tax with no problem', () => {
  assert.equal(taxCodeProblem('ZR', taxMap), '');
  const r = previewTax(heads, { GAME: '1000' }, taxMap);
  assert.equal(r.taxByHead.GAME, 0);
  assert.deepEqual(r.problems, []);
});

test('a valid rate is applied: 5% of 1,000 = 50', () => {
  const r = previewTax(heads, { FOOD: '1000' }, taxMap);
  assert.equal(r.taxByHead.FOOD, 50);
  assert.deepEqual(r.problems, []);
});

test('an unknown Tax Code is reported, not treated as 0%', () => {
  assert.match(taxCodeProblem('QQ', taxMap), /does not exist/);
  const r = previewTax(heads, { ZUNK: '500' }, taxMap);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0].message, /\[ZUNK\].*\[QQ\].*does not exist/);
});

test('an inactive Tax Code is reported, not treated as a valid rate', () => {
  assert.match(taxCodeProblem('TB', taxMap), /inactive/);
  const r = previewTax(heads, { TOB: '500' }, taxMap);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0].message, /\[TOB\].*inactive/);
});

test('a missing Tax Code is reported', () => {
  assert.match(taxCodeProblem('', taxMap), /no Tax Code/);
  assert.equal(previewTax(heads, { ZNON: '10' }, taxMap).problems.length, 1);
});

test('problems are raised only for heads that have an amount entered (the server only validates sent lines)', () => {
  assert.deepEqual(previewTax(heads, {}, taxMap).problems, []);
  assert.deepEqual(previewTax(heads, { TOB: '' }, taxMap).problems, []);
  assert.equal(previewTax(heads, { TOB: '0' }, taxMap).problems.length, 1); // an entered 0 is still a line the server validates
});

test('Other Tax: unmapped positive tax appears once; totals are untouched', () => {
  const cols = [{ key: 'F', label: 'GST on Food', revenueHeads: ['FOOD'] }];
  const out = groupTaxByColumn(cols, { FOOD: 50, ODFD: 100 });
  assert.deepEqual(out.map((c) => [c.key, c.label, c.amount]), [['F', 'GST on Food', 50], ['OTHER', 'Other Tax', 100]]);
  assert.equal(out.reduce((s, c) => s + c.amount, 0), 150);
});

test('Other Tax: mapped only, zero unmapped tax and a duplicated head do not create extra or double rows', () => {
  const cols = [{ key: 'F', label: 'F', revenueHeads: ['FOOD'] }];
  assert.deepEqual(groupTaxByColumn(cols, { FOOD: 50 }).map((c) => c.key), ['F']);
  assert.deepEqual(groupTaxByColumn(cols, { FOOD: 50, WTR: 0 }).map((c) => c.key), ['F']);
  const dup = groupTaxByColumn([{ key: 'A', label: 'A', revenueHeads: ['FOOD'] }, { key: 'B', label: 'B', revenueHeads: ['FOOD'] }], { FOOD: 50 });
  assert.deepEqual(dup.map((c) => [c.key, c.amount]), [['A', 50], ['B', 0]]);
});

test('duplicate tax-column membership is detected; valid membership is not', () => {
  const overlap = findTaxColumnOverlaps([
    { key: 'A', label: 'GST on Food', revenueHeads: ['FOOD', 'BEV'] },
    { key: 'B', label: 'GST on F&B', revenueHeads: ['BEV', 'LIQ'] },
  ]);
  assert.deepEqual(overlap, [{ revenueCode: 'BEV', columns: ['GST on Food', 'GST on F&B'] }]);
  assert.match(overlapMessage(overlap), /only one tax column.*\[BEV\] is in GST on Food and GST on F&B/);
  assert.deepEqual(findTaxColumnOverlaps([{ key: 'A', label: 'A', revenueHeads: ['FOOD'] }, { key: 'B', label: 'B', revenueHeads: ['BEV'] }]), []);
  assert.deepEqual(findTaxColumnOverlaps([]), []);
});
