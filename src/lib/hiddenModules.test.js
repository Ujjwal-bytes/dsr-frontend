// Audit Log is temporarily hidden from navigation and Role Master is shown again; their routes and guards must stay in place.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAV_VISIBLE } from './hiddenModules.js';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(src, p), 'utf8');
const sourceFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return sourceFiles(p);
  return /\.jsx?$/.test(e.name) && !/\.test\.js$/.test(e.name) ? [p] : [];
});

test('Role Master is shown in navigation; Audit Log stays hidden', () => {
  assert.deepEqual(NAV_VISIBLE, { roleMaster: true, auditLog: false });
});

test('every link to /admin/roles or /admin/audit is behind its visibility flag', () => {
  const links = sourceFiles(src).flatMap((file) => fs.readFileSync(file, 'utf8').split('\n')
    .filter((line) => /(to|href|navigate\()\W{0,3}['"`]\/admin\/(roles|audit)\b/.test(line))
    .map((line) => [path.relative(src, file).replace(/\\/g, '/'), line.trim()]));
  assert.equal(links.length, 2, JSON.stringify(links));
  for (const [file, line] of links) {
    assert.equal(file, 'components/Sidebar.jsx');
    assert.match(line, /NAV_VISIBLE\.(roleMaster|auditLog) && (roleCode === 'ADMIN' && )?hasPermission\('(ROLE|AUDIT)_READ'\)/);
  }
  // The Role Master link follows its route guard (Admin only), so a non-Admin given ROLE_READ never gets a link to an access-denied page.
  assert.ok(links.some(([, line]) => /NAV_VISIBLE\.roleMaster && roleCode === 'ADMIN' && hasPermission\('ROLE_READ'\)/.test(line)));
});

test('the routes and their admin guards are kept (hiding a link is not access control)', () => {
  const app = read('App.jsx');
  assert.match(app, /path="\/admin\/roles" element={<Guard allowed={isAdmin}><RolesPage \/><\/Guard>}/);
  assert.match(app, /path="\/admin\/audit" element={<Guard allowed={isAdmin}><AuditLog \/><\/Guard>}/);
});

test('unrelated administration entries are still shown', () => {
  const sidebar = read('components/Sidebar.jsx');
  for (const to of ['/admin/templates', '/admin/users']) assert.match(sidebar, new RegExp(`hasPermission\\('[A-Z_]+'\\) && <Item to="${to}"`));
  assert.match(sidebar, /masters\.map\(/);
});
