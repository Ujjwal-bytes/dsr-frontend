// Search wiring on the client: what the list hook sends and the header search.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchQuery, listRequestParams } from './listQuery.js';
import { emptyKind } from './masterView.js';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');

test('searchQuery: surrounding spaces are not part of the query; only spaces = no search', () => {
  assert.equal(searchQuery('  L001 '), 'L001');
  assert.equal(searchQuery('Down town'), 'Down town', 'inner spaces are kept');
  assert.equal(searchQuery('   '), '');
  assert.equal(searchQuery(undefined), '');
});

test('listRequestParams: the trimmed search travels with every page, status, sort and extra filter', () => {
  assert.deepEqual(listRequestParams({ page: 3, limit: 50, search: ' brand ', status: 'ACTIVE', sort: '-createdAt', baseParams: { action: 'LOGIN' } }),
    { action: 'LOGIN', page: 3, limit: 50, search: 'brand', status: 'ACTIVE', sort: '-createdAt' });
  assert.deepEqual(listRequestParams({ page: 1, limit: 20, search: '   ' }), { page: 1, limit: 20 }, 'cleared / spaces-only search is not sent');
  assert.deepEqual(listRequestParams({ page: 2, limit: 20, search: '' , status: 'INACTIVE' }), { page: 2, limit: 20, status: 'INACTIVE' });
});

test('usePagedList debounces the TRIMMED query and only then resets to page 1', () => {
  const hook = read('lib/usePagedList.js');
  assert.match(hook, /const q = searchQuery\(search\);\s*if \(q !== debounced\) \{ setDebounced\(q\); setPage\(1\); \}/);
  assert.match(hook, /listRequestParams\(\{ baseParams: JSON\.parse\(baseKey\), page, limit: pageSize, search: debounced, status, sort \}\)/);
  assert.match(hook, /setLoaded\(\{ key: baseKey, records: \[\], pagination: null \}\);\s*setError\(/, 'an API error empties the list and reports the error');
});

test('every list search box is wired to the paged-list search (masters, users, audit log)', () => {
  assert.match(read('pages/admin/MasterPage.jsx'), /onSearch=\{list\.setSearch\}/);
  assert.match(read('pages/admin/UserMaster.jsx'), /onSearch=\{list\.setSearch\}/);
  assert.match(read('pages/admin/AuditLog.jsx'), /onSearchChange=\{list\.setSearch\}/);
  // a filtered empty list offers "clear", an unfiltered one does not pretend a search failed
  assert.equal(emptyKind({ search: '  ', status: '' }), 'none');
  assert.equal(emptyKind({ search: 'x', status: '' }), 'filtered');
});

test('header search: trimmed, opens the DSR List search, and is only offered with DSR_READ (the permission guarding /outlet/dsr)', () => {
  const header = read('components/Header.jsx');
  assert.match(header, /const q = query\.trim\(\);\s*navigate\(q \? `\/outlet\/dsr\?search=\$\{encodeURIComponent\(q\)\}` : '\/outlet\/dsr'\)/);
  assert.match(header, /const canSearchDsrs = hasPermission\('DSR_READ'\)/);
  assert.match(header, /\{!canSearchDsrs \? <div className="min-w-0 flex-1" \/> : \(\s*<form onSubmit=\{submit\} role="search"/);
  assert.match(header, /e\.key === '\/' && searchRef\.current/, 'the "/" shortcut does nothing without a search box');
  assert.match(read('App.jsx'), /path="\/outlet\/dsr" element=\{<Guard allowed=\{hasPermission\('DSR_READ'\)\}>/);
});
