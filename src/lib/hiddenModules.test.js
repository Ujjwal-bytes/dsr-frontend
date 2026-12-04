// Role Master and Audit Log are both shown in navigation; each link follows its route guard, and the routes and guards stay in place.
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

test('Role Master and Audit Log are both shown in navigation', () => {
  assert.deepEqual(NAV_VISIBLE, { roleMaster: true, auditLog: true });
});

test('every link to /admin/roles or /admin/audit is behind its visibility flag and its permission', () => {
  const links = sourceFiles(src).flatMap((file) => fs.readFileSync(file, 'utf8').split('\n')
    .filter((line) => /(to|href|navigate\()\W{0,3}['"`]\/admin\/(roles|audit)\b/.test(line))
    .map((line) => [path.relative(src, file).replace(/\\/g, '/'), line.trim()]));
  assert.equal(links.length, 2, JSON.stringify(links));
  for (const [file] of links) assert.equal(file, 'components/Sidebar.jsx');
  // The Role Master link follows its route guard (Admin only), so a non-Admin given ROLE_READ never gets a link to an access-denied page.
  assert.ok(links.some(([, line]) => /NAV_VISIBLE\.roleMaster && roleCode === 'ADMIN' && hasPermission\('ROLE_READ'\)/.test(line)));
  // The Audit Log link: its flag and AUDIT_READ, the same permission as its route guard and GET /api/audit-logs.
  assert.match(read('components/Sidebar.jsx'), /const showAudit = NAV_VISIBLE\.auditLog && hasPermission\('AUDIT_READ'\);/);
  assert.ok(links.some(([, line]) => /\{showAudit && <Item to="\/admin\/audit"/.test(line)));
});

test('the routes and their guards are kept: Role Master Admin-only, Audit Log AUDIT_READ (hiding a link is not access control)', () => {
  const app = read('App.jsx');
  assert.match(app, /path="\/admin\/roles" element={<Guard allowed={isAdmin}><RolesPage \/><\/Guard>}/);
  assert.match(app, /path="\/admin\/audit" element={<Guard allowed={hasPermission\('AUDIT_READ'\)}><AuditLog \/><\/Guard>}/);
});

test('unrelated administration entries are still shown, to admin-area users only', () => {
  const sidebar = read('components/Sidebar.jsx');
  for (const to of ['/admin/templates', '/admin/users']) assert.match(sidebar, new RegExp(`isAdminArea && hasPermission\\('[A-Z_]+'\\) && <Item to="${to}"`));
  assert.match(sidebar, /isAdminArea && masters\.length > 0/);
  assert.match(sidebar, /masters\.map\(/);
});
