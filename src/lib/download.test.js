import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { downloadErrorMessage, filenameFromDisposition, readErrorBody, singleFlight } from './downloadErrors.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const MISSING = 'The file for this document is no longer available on the server, so it cannot be downloaded. Ask your administrator to arrange for the original to be uploaded again.';

test('an error body that arrived as a Blob is read back as JSON', async () => {
  const blob = new Blob([JSON.stringify({ success: false, message: MISSING })], { type: 'application/json' });
  assert.strictEqual((await readErrorBody(blob)).message, MISSING);
  assert.strictEqual(await readErrorBody(new Blob(['%PDF not json'])), null);
  assert.strictEqual(await readErrorBody(undefined), null);
  assert.deepStrictEqual(await readErrorBody('{"message":"x"}'), { message: 'x' });
});

test('401, 403, 404, 5xx and network failures each get their own message', () => {
  assert.match(downloadErrorMessage(401, 'Not authorized, token failed'), /session has expired/);
  assert.match(downloadErrorMessage(403, 'Unauthorized access: You are not assigned to this outlet'), /do not have access/);
  assert.strictEqual(downloadErrorMessage(404, MISSING), MISSING, 'a missing file is explained as the server words it');
  assert.match(downloadErrorMessage(404, 'Attachment not found'), /could not be found.*refresh/);
  assert.match(downloadErrorMessage(500, 'MongoServerError: at /opt/render/x'), /could not send the file/);
  assert.match(downloadErrorMessage(undefined), /Cannot reach the server/);
  assert.strictEqual(downloadErrorMessage(400, 'Invalid report filter'), 'Invalid report filter');
  for (const s of [401, 403, 404, 500, 503]) assert.doesNotMatch(downloadErrorMessage(s, 'at /opt/render/project/src/backend/uploads/att-1.pdf'), /opt|uploads|att-/);
});

test('the original file name comes from Content-Disposition, preferring its UTF-8 form', () => {
  assert.strictEqual(filenameFromDisposition('attachment; filename="Bill March (final).pdf"'), 'Bill March (final).pdf');
  assert.strictEqual(filenameFromDisposition("attachment; filename=\"????-slip.pdf\"; filename*=UTF-8''%E0%A4%B0%E0%A4%B8%E0%A5%80%E0%A4%A6-slip.pdf"), 'रसीद-slip.pdf');
  assert.strictEqual(filenameFromDisposition('attachment; filename=report.csv'), 'report.csv');
  assert.strictEqual(filenameFromDisposition('', 'fallback.pdf'), 'fallback.pdf');
  assert.strictEqual(filenameFromDisposition("attachment; filename*=UTF-8''%E0%A4", 'x.pdf'), 'x.pdf', 'malformed UTF-8 falls back');
});

test('a second click while a download runs does not send a second request', async () => {
  const once = singleFlight();
  let calls = 0;
  let release;
  const task = () => { calls += 1; return new Promise((r) => { release = r; }); };
  const a = once('k', task);
  const b = once('k', task);
  assert.strictEqual(a, b);
  await Promise.resolve();
  release('done');
  assert.strictEqual(await a, 'done');
  assert.strictEqual(calls, 1);
  await once('k', async () => { calls += 1; });
  assert.strictEqual(calls, 2, 'once finished, the next click downloads again');
  await assert.rejects(once('e', async () => { throw new Error('boom'); }), /boom/);
  await once('e', async () => {}); // a failure does not block the next try
});

test('every document download goes through downloadAttachment and the shared DownloadButton', () => {
  const lib = read('./download.js');
  assert.match(lib, /`\/attachments\/\$\{attachment\._id\}\/download`/);
  assert.match(lib, /toUserError/);
  for (const page of ['../pages/outlet/DSREntry.jsx', '../pages/outlet/DSRList.jsx', '../pages/checker/VerificationQueue.jsx']) {
    const src = read(page);
    assert.match(src, /downloadAttachment\(/, page);
    assert.doesNotMatch(src, /\/attachments\/\$\{[^}]+\}\/download/, `${page} builds no download URL of its own`);
  }
  assert.match(read('../components/DsrView.jsx'), /<DownloadButton name=\{a\.originalName\}/);
  assert.match(read('../pages/outlet/DSREntry.jsx'), /<DownloadButton name=\{document\.originalName\}/);
  const button = read('../components/DownloadButton.jsx');
  assert.match(button, /if \(busy\) return;/);
  assert.match(button, /disabled=\{busy\}/);
});
