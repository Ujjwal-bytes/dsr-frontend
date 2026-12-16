// The Email Log menu item and page exist only while email is switched on in the backend .env (user.features.emailLog from /api/auth/me),
// and only for an Admin. Renders the real App (sidebar, routes, guards) per user.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appRenderer, DENIED } from './appRender.testutil.js';

const ADMIN = { name: 'Asha Admin', email: 'admin@x.test', roleCode: 'ADMIN', roleName: 'Admin', permissions: [] };
const CHECKER = { name: 'Chetan Checker', email: 'checker@x.test', roleCode: 'CORPORATE_CHECKER', roleName: 'Corporate Checker', permissions: ['DSR_READ', 'DSR_VERIFY', 'DSR_POST', 'REPORT_READ'] };
const LINK = /href="\/admin\/email-log"/;
const PAGE = /<h1[^>]*>Email Log<\/h1>/;

test('email off (flag false or missing): no Email Log menu item and no Email Log page, even for an Admin', async () => {
  const render = await appRenderer();
  for (const admin of [ADMIN, { ...ADMIN, features: { emailLog: false } }]) {
    assert.doesNotMatch(render(admin, '/dashboard'), LINK, 'no menu item');
    const page = render(admin, '/admin/email-log');
    assert.doesNotMatch(page, PAGE, 'the address is an unknown page (it redirects to the dashboard)');
    assert.doesNotMatch(page, DENIED, 'not an access-denied page either: the route does not exist');
  }
});

test('email on: the Admin gets the menu item and the page; other roles do not', async () => {
  const render = await appRenderer();
  const admin = { ...ADMIN, features: { emailLog: true } };
  assert.match(render(admin, '/dashboard'), LINK);
  assert.match(render(admin, '/admin/email-log'), PAGE);
  const checker = { ...CHECKER, features: { emailLog: true } };
  assert.doesNotMatch(render(checker, '/dashboard'), LINK);
  assert.match(render(checker, '/admin/email-log'), DENIED);
});
