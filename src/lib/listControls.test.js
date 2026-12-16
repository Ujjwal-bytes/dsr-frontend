// One list standard everywhere: column sorting (SortHeader + sortDirection / nextSort), "Clear filters" (hasActiveFilters), the
// 'No results for …' empty state, and every list sending its search / filters / sort to the server and to its Excel export.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sortDirection, nextSort, hasActiveFilters, noResultsTitle, exportParams, listRequestParams } from './listQuery.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('sortDirection / nextSort: one "field" / "-field" convention', () => {
  assert.equal(sortDirection('name', 'name'), 'asc');
  assert.equal(sortDirection('-name', 'name'), 'desc');
  assert.equal(sortDirection('-createdAt', 'name'), null, 'sorted by another column');
  assert.equal(sortDirection('', 'name'), null);
  assert.equal(sortDirection('names', 'name'), null, 'no prefix match');
  assert.equal(nextSort('', 'name'), 'name', 'first click: ascending');
  assert.equal(nextSort('name', 'name'), '-name', 'second click: descending');
  assert.equal(nextSort('-name', 'name'), 'name', 'third click: ascending again');
  assert.equal(nextSort('-status', 'name'), 'name', 'another column starts ascending');
});

test('hasActiveFilters: any non-blank filter counts; a search of only spaces does not', () => {
  assert.equal(hasActiveFilters({ search: '  ', status: '' }), false);
  assert.equal(hasActiveFilters({}), false);
  assert.equal(hasActiveFilters({ search: 'x' }), true);
  assert.equal(hasActiveFilters({ status: 'ACTIVE' }), true);
  assert.equal(hasActiveFilters({ kind: 'custom', search: '' }), true);
  assert.equal(hasActiveFilters({ outlets: [] }), false);
  assert.equal(hasActiveFilters({ outlets: ['O001'] }), true);
});

test('noResultsTitle names the search', () => {
  assert.equal(noResultsTitle('  brand '), 'No results for “brand”');
  assert.equal(noResultsTitle(''), 'No results for these filters');
});

test('the sort travels with every page request and with the export', () => {
  assert.deepEqual(listRequestParams({ page: 2, limit: 15, search: 'a', status: 'ACTIVE', sort: '-brandName' }), { page: 2, limit: 15, search: 'a', status: 'ACTIVE', sort: '-brandName' });
  assert.deepEqual(exportParams({ search: ' a ', status: 'ACTIVE', sort: '-brandName' }), { search: 'a', status: 'ACTIVE', sort: '-brandName' });
  assert.deepEqual(exportParams({ search: '', status: '', sort: '' }), {}, 'no sort = the list default');
});

test('DataTable and the Reports table share one sortable header', () => {
  for (const file of ['components/DataTable.jsx', 'pages/reports/ReportsPage.jsx']) {
    const src = read(file);
    assert.match(src, /import SortHeader, \{ ariaSort \} from '[./]+(components\/)?SortHeader'/, file);
    assert.match(src, /<SortHeader /, file);
  }
  const header = read('components/SortHeader.jsx');
  assert.match(header, /onSort\(nextSort\(sort, sortKey\)\)/);
  assert.match(header, /ArrowUp : dir === 'desc' \? ArrowDown : ChevronsUpDown/, 'the arrow shows the current order');
});

test('every paged list wires sorting to the server and to its export', () => {
  for (const file of ['pages/admin/MasterPage.jsx', 'pages/admin/UserMaster.jsx', 'pages/admin/TemplateManager.jsx']) {
    const src = read(file);
    assert.match(src, /sort=\{list\.sort\}\s*onSort=\{list\.setSort\}/, `${file}: table sort`);
    // an extra list filter (Collection Master: "Show incomplete only") is spread in after them
    assert.match(src, /<ExportButton path=\S+ filters=\{\{ search: list\.search, status: list\.status, sort: list\.sort(, \.\.\.\w+)? \}\}/, `${file}: export = the list's filters and order`);
    assert.match(src, /onClear=\{clearFilters\}/, `${file}: Clear filters`);
    assert.match(src, /<ListEmpty filtered=\{filtered\} search=\{list\.search\}/, `${file}: "No results for …"`);
    assert.ok((src.match(/sortKey: '/g) || []).length >= 2, `${file}: sortable columns`);
  }
  for (const file of ['pages/admin/AuditLog.jsx', 'pages/admin/SapPostings.jsx', 'pages/outlet/DSRList.jsx', 'pages/checker/VerificationQueue.jsx']) {
    assert.match(read(file), /onSort=\{\w+\.setSort\}/, `${file}: table sort`);
  }
  assert.match(read('pages/admin/AuditLog.jsx'), /sort: list\.sort/, 'the audit export keeps the sort');
  assert.match(read('pages/reports/ReportsPage.jsx'), /\.\.\.\(report\.paged \? \{ sort \} : \{\}\)/, 'the report export keeps the sort');
});

test('Template Master: server-side search + status filter + paging, and the export follows them', () => {
  const src = read('pages/admin/TemplateManager.jsx');
  assert.match(src, /usePagedList\('\/templates'/);
  assert.match(src, /<ListToolbar\s+search=\{list\.search\}\s+onSearch=\{list\.setSearch\}/);
  assert.match(src, /onStatus=\{list\.setStatus\}/);
  assert.match(src, /pagination=\{list\.pagination\}/);
});

test('Role Master: server-side search, Clear filters, and the export holds the same roles', () => {
  const src = read('pages/admin/RolesPage.jsx');
  assert.match(src, /API\.get\('\/roles', \{ params: query \? \{ search: query \} : \{\} \}\)/);
  assert.match(src, /<ExportButton path="\/roles" filters=\{\{ search, kind: customCount \? kind : '' \}\}/);
  assert.match(src, /onClear=\{clearFilters\}/);
});

test('ListToolbar offers "Clear filters" only while a filter is set', () => {
  const src = read('components/MasterUI.jsx');
  assert.match(src, /const anyFilter = filtered !== undefined \? filtered : hasActiveFilters\(\{ search, status \}\);/);
  assert.match(src, /\{onClear && anyFilter && \(/);
});
