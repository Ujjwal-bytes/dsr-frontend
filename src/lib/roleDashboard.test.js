import test from 'node:test';
import assert from 'node:assert';
import { dashboardKind, makerTiles, missingSummary, makerRecordLink, queueRecordLink, allReportLinks, reasonPreview } from './roleDashboard.js';
import { roleHasPermission } from './access.js';

const PERMS = {
  OUTLET_MAKER: ['DSR_CREATE', 'DSR_READ', 'DSR_UPDATE', 'REPORT_READ', 'OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'],
  CORPORATE_CHECKER: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ', 'OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'],
  VIEWER: ['REPORT_READ', 'DSR_READ', 'OUTLET_READ', 'REVENUE_HEAD_READ', 'TAX_CODE_READ', 'TEMPLATE_READ'],
};
const userOf = (roleCode, permissions = PERMS[roleCode] || []) => ({ roleCode, permissions });
const canOf = (u) => (p) => roleHasPermission(u, p);
const kind = (u) => dashboardKind(u, canOf(u));

const ROUTE_TABS = ['day', 'month', 'outlet', 'revenue-head', 'collection', 'missing', 'checker-review', 'maker-correction', 'pending-posting'];

test('each seeded role gets its own dashboard; custom roles follow their permissions', () => {
  assert.strictEqual(kind(userOf('ADMIN')), 'admin');
  assert.strictEqual(kind(userOf('OUTLET_MAKER')), 'maker');
  assert.strictEqual(kind(userOf('CORPORATE_CHECKER')), 'checker');
  assert.strictEqual(kind(userOf('VIEWER')), 'viewer');
  assert.strictEqual(kind(userOf('AREA_ENTRY', ['DSR_READ', 'DSR_CREATE'])), 'maker');
  assert.strictEqual(kind(userOf('POSTING_ONLY', ['DSR_READ', 'DSR_POST'])), 'checker');
  assert.strictEqual(kind(userOf('AUDITOR', ['REPORT_READ'])), 'viewer');
  assert.strictEqual(dashboardKind(null, () => false), 'viewer');
});

test('maker tiles: counts come straight from the KPI; only sent back and drafts are marked as work', () => {
  const maker = userOf('OUTLET_MAKER');
  const kpi = { saved: 2, submitted: 3, sentBack: 1, posted: 9, checkerReviewPending: 2, pendingPosting: 1 };
  const tiles = makerTiles(kpi, canOf(maker));
  assert.deepStrictEqual(tiles.map((t) => [t.key, t.value, t.attention]), [
    ['sentBack', 1, true], ['saved', 2, true], ['submitted', 3, false], ['posted', 9, false],
  ]);
  assert.deepStrictEqual(tiles.map((t) => t.to), [
    '/outlet/dsr?status=SENT_BACK', '/outlet/dsr?status=SAVED', '/outlet/dsr?status=SUBMITTED', '/outlet/dsr?status=POSTED',
  ]);
  assert.strictEqual(tiles[2].detail, '2 in review · 1 awaiting posting');
  assert.strictEqual(tiles[0].detail, 'Correct and resubmit it');
  // Not loaded: values stay undefined (shown as "not available", never as zero) and links need DSR_READ.
  const blank = makerTiles(null, () => false);
  assert.ok(blank.every((t) => t.value === undefined && t.to === null));
});

test('missing summary distinguishes clear, attention and unknown', () => {
  assert.strictEqual(missingSummary(null), null);
  assert.strictEqual(missingSummary({}), null);
  assert.strictEqual(missingSummary({ missingDays: 0 }).tone, 'clear');
  assert.deepStrictEqual(missingSummary({ missingDays: 1 }), { tone: 'attention', text: '1 expected business day without a submitted DSR.' });
  assert.match(missingSummary({ missingDays: 4 }).text, /^4 expected business days/);
});

test('maker record links open the edit page only for editable statuses and with DSR_UPDATE', () => {
  const can = canOf(userOf('OUTLET_MAKER'));
  const base = { _id: 'abc', outletCode: 'O1', businessDate: '2026-10-03T00:00:00.000Z' };
  assert.strictEqual(makerRecordLink({ ...base, status: 'SAVED' }, can), '/outlet/dsr/abc/edit');
  assert.strictEqual(makerRecordLink({ ...base, status: 'SENT_BACK' }, can), '/outlet/dsr/abc/edit');
  assert.strictEqual(makerRecordLink({ ...base, status: 'SUBMITTED' }, can), '/outlet/dsr?search=O1&fromDate=2026-10-03&toDate=2026-10-03');
  assert.strictEqual(makerRecordLink({ ...base, status: 'SAVED' }, canOf(userOf('VIEWER'))), '/outlet/dsr?search=O1&fromDate=2026-10-03&toDate=2026-10-03');
});

test('queue record link filters the verification queue to one outlet and date', () => {
  assert.strictEqual(queueRecordLink({ outletCode: 'O 1', businessDate: '2026-10-03T00:00:00.000Z' }), '/checker/verification?search=O%201&fromDate=2026-10-03&toDate=2026-10-03');
  assert.strictEqual(queueRecordLink({ outletCode: 'O1' }), '/checker/verification');
  assert.strictEqual(queueRecordLink(null), '/checker/verification');
});

test('report links cover every Reports tab and need REPORT_READ', () => {
  const links = allReportLinks(canOf(userOf('VIEWER')));
  assert.ok(links.length >= 8);
  for (const l of links) assert.ok(ROUTE_TABS.includes(l.tab) && l.to === `/reports?tab=${l.tab}`, l.to);
  assert.deepStrictEqual(allReportLinks(() => false), []);
});

test('reason preview collapses whitespace and truncates', () => {
  assert.strictEqual(reasonPreview('  Cash   short\n by 200 '), 'Cash short by 200');
  assert.strictEqual(reasonPreview('x'.repeat(100), 10), `${'x'.repeat(9)}…`);
  assert.strictEqual(reasonPreview(undefined), '');
});
