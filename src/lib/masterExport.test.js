import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { exportParams } from './listQuery.js';

// "Export to Excel" sends the list's filters without paging; blank values are left out and the search is trimmed (like the list itself).
test('exportParams: the list filters, no paging, blanks left out', () => {
  assert.deepStrictEqual(exportParams({ search: '  XB12 ', status: 'INACTIVE' }), { search: 'XB12', status: 'INACTIVE' });
  assert.deepStrictEqual(exportParams({ search: '   ', status: '' }), {});
  assert.deepStrictEqual(exportParams({ roleCode: 'VIEWER', outletId: '' }), { roleCode: 'VIEWER' });
  assert.deepStrictEqual(exportParams(), {});
});

// Every master page in the admin menu carries the one shared button, pointed at its own list's export.
test('every master page has the shared Export to Excel button', () => {
  for (const [file, path] of [['MasterPage', '`/${type}`'], ['UserMaster', '"/users"'], ['RolesPage', '"/roles"'], ['TemplateManager', '"/templates"']]) {
    const src = fs.readFileSync(new URL(`../pages/admin/${file}.jsx`, import.meta.url), 'utf8');
    assert.match(src, /import ExportButton from '\.\.\/\.\.\/components\/ExportButton'/, file);
    assert.ok(src.includes(`<ExportButton path={${path}}`) || src.includes(`<ExportButton path=${path}`), file);
  }
});
