import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { actionTiles, statusRows, totalDsrs, dsrRecordLink, reportLinks, isAdminDashboardUser, withShares, tileState, waitingLabel, stageTag, compactRange, openingDateNotice } from './adminDashboard.js';
import { roleHasPermission } from './access.js';

const admin = { roleCode: 'ADMIN' };
const adminCan = (p) => roleHasPermission(admin, p);
const none = () => false;
const kpi = {
  saved: 2, submitted: 5, locked: 3, partiallyPosted: 1, sentBack: 1, posted: 40,
  missingDays: 3, missingOutlets: 2,
  checkerReviewPending: 4, checkerReviewOldestDays: 2,
  makerCorrectionPending: 1, makerCorrectionOldestDays: 0,
  pendingPosting: 0, pendingPostingOldestDays: null,
};

// Every destination must be an existing route with a query parameter its page already reads (App.jsx, ReportsPage REPORTS, DSRList).
const REPORT_TABS = ['day', 'month', 'outlet', 'revenue-head', 'collection', 'missing', 'checker-review', 'maker-correction', 'pending-posting'];
const isKnownRoute = (to) => {
  const [path, query = ''] = to.split('?');
  const q = new URLSearchParams(query);
  if (path === '/checker/verification') return query === '';
  if (path === '/reports') return REPORT_TABS.includes(q.get('tab'));
  if (path === '/outlet/dsr') return [...q.keys()].every((k) => ['status', 'search', 'fromDate', 'toDate'].includes(k));
  return false;
};

test('only the ADMIN role gets the admin dashboard; other role dashboards are unchanged', () => {
  assert.strictEqual(isAdminDashboardUser(admin), true);
  for (const roleCode of ['OUTLET_MAKER', 'CORPORATE_CHECKER', 'VIEWER', 'CUSTOM_X']) assert.strictEqual(isAdminDashboardUser({ roleCode }), false);
  assert.strictEqual(isAdminDashboardUser(null), false);
});

test('action tiles keep the server KPI values and link to existing, filtered destinations', () => {
  const tiles = actionTiles(kpi, adminCan);
  assert.deepStrictEqual(tiles.map((t) => [t.key, t.value]), [
    ['checkerReviewPending', 4], ['pendingPosting', 0], ['makerCorrectionPending', 1], ['missingDays', 3],
  ]);
  assert.deepStrictEqual(tiles.map((t) => t.to), [
    '/checker/verification', '/reports?tab=pending-posting', '/reports?tab=maker-correction', '/reports?tab=missing',
  ]);
  for (const t of tiles) assert.ok(isKnownRoute(t.to), t.to);
  assert.strictEqual(tiles[0].detail, 'Oldest 2 days');
  assert.strictEqual(tiles[1].detail, 'Nothing waiting to be posted', 'zero shows an all-clear state');
  assert.strictEqual(tiles[2].detail, 'Oldest today', 'Day 0 aging reads as today');
  assert.strictEqual(tiles[3].detail, '2 outlets affected');
});

test('a tile is not clickable when the user cannot open its destination', () => {
  for (const t of actionTiles(kpi, none)) assert.strictEqual(t.to, null, t.key);
  // Report access without verification rights: the checker metric opens its report instead of the queue.
  const reportsOnly = (p) => p === 'REPORT_READ';
  assert.strictEqual(actionTiles(kpi, reportsOnly)[0].to, '/reports?tab=checker-review');
  assert.deepStrictEqual(reportLinks(none), []);
  assert.ok(statusRows(kpi, none).every((r) => r.to === null));
});

test('status rows open the DSR List filtered by status and add up to the all-time total', () => {
  const rows = statusRows(kpi, adminCan);
  assert.deepStrictEqual(rows.map((r) => r.to), ['/outlet/dsr?status=SAVED', '/outlet/dsr?status=SUBMITTED', '/outlet/dsr?status=LOCKED', '/outlet/dsr?status=PARTIALLY_POSTED', '/outlet/dsr?status=SENT_BACK', '/outlet/dsr?status=POSTED']);
  assert.strictEqual(totalDsrs(kpi), rows.reduce((s, r) => s + r.value, 0));
  assert.strictEqual(totalDsrs(null), 0);
});

test('a DSR row opens that DSR in the DSR List (outlet + single business date)', () => {
  assert.strictEqual(dsrRecordLink({ outletCode: 'NB 01', businessDate: '2026-10-12T00:00:00.000Z' }), '/outlet/dsr?search=NB%2001&fromDate=2026-10-12&toDate=2026-10-12');
  assert.strictEqual(dsrRecordLink({ outletCode: 'X' }), '/outlet/dsr', 'falls back to the unfiltered list rather than a broken filter');
  assert.ok(isKnownRoute(dsrRecordLink({ outletCode: 'A1', businessDate: '2026-01-02' })));
});

test('report shortcuts point at existing report tabs', () => {
  const links = reportLinks(adminCan);
  assert.ok(links.length > 0);
  for (const l of links) assert.ok(isKnownRoute(l.to), l.to);
});

test('status shares: exact fractions for the bar, whole percentages that add up to 100', () => {
  const rows = withShares(statusRows(kpi, adminCan)); // 2 / 5 / 3 / 1 / 1 / 40 of 52
  assert.strictEqual(rows.reduce((s, r) => s + r.percent, 0), 100);
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.fraction, 0) - 1) < 1e-9);
  const eighths = withShares([{ value: 2 }, { value: 1 }, { value: 1 }, { value: 4 }]); // 25 / 12.5 / 12.5 / 50
  assert.strictEqual(eighths.reduce((s, r) => s + r.percent, 0), 100);
  assert.deepStrictEqual(withShares(statusRows({ saved: 0, submitted: 0, sentBack: 0, posted: 0 }, adminCan)).map((r) => r.percent), [0, 0, 0, 0, 0, 0]);
  assert.deepStrictEqual(withShares(statusRows(null, adminCan)).map((r) => r.percent), [0, 0, 0, 0, 0, 0], 'no data never invents a share');
});

test('tile state: zero is all clear, a missing figure is unknown (never a false all-clear)', () => {
  assert.strictEqual(tileState(3), 'pending');
  assert.strictEqual(tileState(0), 'clear');
  for (const v of [undefined, null, NaN, '0']) assert.strictEqual(tileState(v), 'unknown', String(v));
  assert.ok(actionTiles(undefined, adminCan).every((t) => tileState(t.value) === 'unknown'));
});

test('review rows: waiting time from the server workflow snapshot; the stage comes from the snapshot', () => {
  assert.strictEqual(waitingLabel({ stage: 'CHECKER_REVIEW', label: 'Checker Review Pending', calendarDays: 0, elapsedHours: 5.5 }), 'Day 0 · 5.5 h');
  assert.strictEqual(waitingLabel({ calendarDays: 3, elapsedHours: null }), 'Day 3');
  assert.strictEqual(waitingLabel({ calendarDays: null, elapsedHours: null }), '');
  assert.strictEqual(waitingLabel(undefined), '');
  assert.deepStrictEqual(stageTag({ stage: 'CHECKER_REVIEW', label: 'Checker Review Pending' }), { stage: 'CHECKER_REVIEW', label: 'Checker review' });
  assert.deepStrictEqual(stageTag({ stage: 'PENDING_POSTING', label: 'Pending Posting' }), { stage: 'PENDING_POSTING', label: 'Pending posting' });
  assert.strictEqual(stageTag(null), null, 'no snapshot: no stage is guessed from the status');
  assert.strictEqual(stageTag({ stage: null }), null);
});

test('Missing DSR Days range is compact: shared year / month written once', () => {
  assert.strictEqual(compactRange('2026-09-21', '2026-10-20'), '21 Sep – 20 Oct 2026');
  assert.strictEqual(compactRange('2026-10-01', '2026-10-20'), '1 – 20 Oct 2026');
  assert.strictEqual(compactRange('2025-12-22', '2026-01-20'), '22 Dec 2025 – 20 Jan 2026');
  assert.strictEqual(compactRange('2026-10-20', '2026-10-20'), '20 Oct 2026');
  assert.strictEqual(compactRange('2026-09-21T00:00:00.000Z', '2026-10-20T00:00:00.000Z'), '21 Sep – 20 Oct 2026', 'ISO business dates are read in UTC');
  assert.strictEqual(compactRange(null, '2026-10-20'), '');
});

test('opening-date notice: short title + one note; nothing when every outlet has an opening date', () => {
  assert.deepStrictEqual(openingDateNotice(42), { title: '42 outlets need opening dates', note: 'Missing opening dates may affect accuracy.' });
  assert.strictEqual(openingDateNotice(1).title, '1 outlet needs an opening date');
  assert.strictEqual(openingDateNotice(0), null);
});

test('dashboard section: one compact notice, admin-only "View outlets" link, no calculation explanation', () => {
  const page = fs.readFileSync(new URL('../pages/admin/AdminDashboard.jsx', import.meta.url), 'utf8');
  assert.match(page, /const canOpenOutlets = !checker && hasPermission\('OUTLET_READ'\)/);
  assert.match(page, /\{canOpenOutlets && <Link to="\/admin\/outlets"[^>]*>View outlets<\/Link>\}/);
  assert.strictEqual((page.match(/openingNotice\.title/g) || []).length, 1, 'the warning is rendered once');
  assert.doesNotMatch(page, /have no opening date, so every date/, 'the long warning is gone');
  assert.match(page, /<span className="font-medium text-slate-700">Missing DSR Days<\/span>/, 'the heading stays');
  assert.match(page, /compactRange\(missingWindow\.from, missingWindow\.to\)/, 'the date range stays');
  assert.doesNotMatch(page, /How is this calculated\?/, 'the explanation section is hidden');
  assert.doesNotMatch(page, /stats\.definitions/, 'the dashboard no longer renders the definitions');
});
