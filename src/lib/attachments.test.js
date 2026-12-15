import test from 'node:test';
import assert from 'node:assert';
import {
  ATTACHMENT_ACCEPT, ATTACHMENT_FORMATS, MAX_ATTACHMENT_BYTES, attachmentProblem, fileTypeLabel, deleteBlockReason,
  DOCUMENT_CATEGORIES, groupDocuments, uploadEach, uploadPercent, progressLabel,
  checkerDeletableIds,
} from './attachments.js';

const file = (name, size = 1000) => ({ name, size });

test('every supported format is accepted, whatever the case of its extension', () => {
  for (const name of ['a.pdf', 'a.jpg', 'a.jpeg', 'a.png', 'a.webp', 'a.doc', 'a.docx', 'a.xls', 'a.xlsx', 'a.csv', 'SALES.XLSX', 'Sales.Xls', 'SALES.CSV', 'two.parts.xlsx', 'march.sales.csv']) {
    assert.strictEqual(attachmentProblem(file(name)), '', name);
  }
  assert.strictEqual(ATTACHMENT_ACCEPT, '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv');
  assert.strictEqual(ATTACHMENT_FORMATS, 'PDF, JPG, PNG, WEBP, DOC, DOCX, XLS, XLSX, CSV');
});

test('CSV: accepted by extension like the other formats, with the same 10 MB limit, and labelled CSV', () => {
  assert.strictEqual(attachmentProblem(file('sales.csv', MAX_ATTACHMENT_BYTES)), '');
  assert.strictEqual(attachmentProblem(file('sales.csv', MAX_ATTACHMENT_BYTES + 1)), 'sales.csv is larger than 10 MB and cannot be attached.');
  assert.strictEqual(fileTypeLabel('Sales.csv'), 'CSV');
  for (const name of ['sales.csv.exe', 'sales.tsv', 'sales.csvx', 'csv']) assert.match(attachmentProblem(file(name)), /cannot be attached/, name);
});

test('other files are refused with the allowed formats named', () => {
  for (const name of ['run.exe', 'notes.txt', 'macro.xlsm', 'noextension', 'xlsx']) {
    assert.strictEqual(attachmentProblem(file(name)), `${name} cannot be attached. Allowed formats: PDF, JPG, PNG, WEBP, DOC, DOCX, XLS, XLSX, CSV.`);
  }
  assert.match(attachmentProblem(undefined), /^This file cannot be attached/);
});

test('10 MB is the limit: exactly 10 MB passes, one byte more does not', () => {
  assert.strictEqual(attachmentProblem(file('big.xlsx', MAX_ATTACHMENT_BYTES)), '');
  assert.strictEqual(attachmentProblem(file('big.xlsx', MAX_ATTACHMENT_BYTES + 1)), 'big.xlsx is larger than 10 MB and cannot be attached.');
});

test('the file type shown comes from the file name', () => {
  assert.strictEqual(fileTypeLabel('Sales.xlsx'), 'XLSX');
  assert.strictEqual(fileTypeLabel('old.XLS'), 'XLS');
  assert.strictEqual(fileTypeLabel('photo.jpeg'), 'JPEG');
  assert.strictEqual(fileTypeLabel('noextension'), 'File');
  assert.strictEqual(fileTypeLabel(undefined), 'File');
});

test('documents are listed by category, in order, each once; empty categories are left out', () => {
  assert.deepStrictEqual(DOCUMENT_CATEGORIES.map((c) => c.label), ['Revenue Document', 'Collection Slips', 'Credit Card Slips', 'Supporting Documents']);
  const docs = [
    { _id: 'o1', documentType: 'OTHER' }, { _id: 's1', documentType: 'COLLECTION_SLIP' }, { _id: 'r', documentType: 'REVENUE_DOCUMENT' },
    { _id: 's2', documentType: 'COLLECTION_SLIP' }, { _id: 'o2', documentType: 'OTHER' },
  ];
  assert.deepStrictEqual(groupDocuments(docs).map((g) => [g.label, g.documents.map((d) => d._id)]), [
    ['Revenue Document', ['r']], ['Collection Slips', ['s1', 's2']], ['Supporting Documents', ['o1', 'o2']],
  ]);
  assert.deepStrictEqual(groupDocuments([]), []);
});

test('uploadEach sends every valid file once, in order, and a refused or failed file never affects the others', async () => {
  const sent = [];
  const send = async (f) => {
    sent.push(f.name);
    if (f.name === 'down.pdf') throw new Error('Network Error');
    return { _id: f.name };
  };
  const files = [file('a.xlsx'), file('bad.exe'), file('down.pdf'), file('huge.pdf', MAX_ATTACHMENT_BYTES + 1), file('b.pdf'), file('a.xlsx')];
  const { uploaded, failed } = await uploadEach(files, send);
  assert.deepStrictEqual(sent, ['a.xlsx', 'down.pdf', 'b.pdf', 'a.xlsx'], 'files refused in the browser are never sent; the same name twice stays two files');
  assert.deepStrictEqual(uploaded.map((d) => d._id), ['a.xlsx', 'b.pdf', 'a.xlsx']);
  assert.deepStrictEqual(failed.map((f) => f.name), ['bad.exe', 'down.pdf', 'huge.pdf']);
  assert.strictEqual(failed[1].message, 'down.pdf: Network Error');
  assert.match(failed[0].message, /^bad\.exe cannot be attached/);
  assert.match(failed[2].message, /larger than 10 MB/);
});

test('uploadEach reports progress per file; the labels read naturally', async () => {
  const seen = [];
  await uploadEach([file('a.pdf'), file('b.pdf')], async (f, onPercent) => { onPercent(50); return f; }, { onProgress: (p) => seen.push(progressLabel(p)) });
  assert.deepStrictEqual(seen, ['Uploading 1 of 2 · 0%', 'Uploading 1 of 2 · 50%', 'Uploading 2 of 2 · 0%', 'Uploading 2 of 2 · 50%']);
  assert.strictEqual(progressLabel({ current: 1, total: 1, percent: 40 }), 'Uploading · 40%');
  let percent;
  uploadPercent((p) => { percent = p; })({ loaded: 1, total: 3 });
  assert.strictEqual(percent, 33);
  uploadPercent((p) => { percent = p; })({ loaded: 5 });
  assert.strictEqual(percent, 0, 'an unknown total is not a crash');
});

test('only the last Revenue Document of a saved DSR is protected from deletion', () => {
  const revenue = { _id: 'r1', documentType: 'REVENUE_DOCUMENT', dsrRecordId: 'dsr1' };
  const spare = { _id: 'r2', documentType: 'REVENUE_DOCUMENT', dsrRecordId: 'dsr1' };
  const slip = { _id: 's1', documentType: 'COLLECTION_SLIP', dsrRecordId: 'dsr1' };
  const unsaved = { _id: 'r3', documentType: 'REVENUE_DOCUMENT', dsrRecordId: null };
  assert.strictEqual(deleteBlockReason([revenue, slip], revenue), 'Required: use Replace to swap this file.');
  assert.strictEqual(deleteBlockReason([revenue, spare, slip], revenue), '');
  assert.strictEqual(deleteBlockReason([revenue, slip], slip), '');
  assert.strictEqual(deleteBlockReason([unsaved], unsaved), '', 'no DSR exists yet: the upload can be removed');
});

test('checker delete: only when the server allows it, and never the last Revenue Document', () => {
  const docs = [{ _id: 'r1', documentType: 'REVENUE_DOCUMENT' }, { _id: 's1', documentType: 'COLLECTION_SLIP' }, { _id: 'o1', documentType: 'OTHER' }];
  assert.deepStrictEqual([...checkerDeletableIds(false, docs)], []);
  assert.deepStrictEqual([...checkerDeletableIds(true, docs)], ['s1', 'o1']);
  assert.deepStrictEqual([...checkerDeletableIds(true, [...docs, { _id: 'r2', documentType: 'REVENUE_DOCUMENT' }])], ['r1', 's1', 'o1', 'r2']);
  assert.deepStrictEqual([...checkerDeletableIds(true, [])], []);
});
