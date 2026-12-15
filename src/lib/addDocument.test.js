// "Add document" after submit: who sees it, which types it offers, what each listed document shows, and that nothing after submit deletes or replaces.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canAddDocuments } from './access.js';
import { SUPPORTING_DOCUMENT_TYPES, DOCUMENT_CATEGORIES, documentTypeLabel, addableDocumentTypes } from './attachments.js';
import { fmtDateTimeIndia } from './format.js';
import { bundle, fwd } from './appRender.testutil.js';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const O1 = { _id: 'o1', outletCode: 'O001' };
const O2 = { _id: 'o2', outletCode: 'O002' };
const user = (roleCode, permissions, outletAccess = []) => ({ _id: 'u', roleCode, permissions, outletAccess });
const MAKER = user('OUTLET_MAKER', ['DSR_READ', 'DSR_CREATE', 'DSR_UPDATE'], [O1]);
const CHECKER = user('CORPORATE_CHECKER', ['DSR_READ', 'DSR_VERIFY', 'DSR_POST']);
const VIEWER = user('VIEWER', ['DSR_READ', 'REPORT_READ']);
const ADMIN = user('ADMIN', []);
const dsr = (status, outletId = O1) => ({ _id: 'd1', status, outletId, workflowHistory: [] });

test('who can add, by role, outlet and status (mirrors the server)', () => {
  for (const status of ['SUBMITTED', 'POSTED']) {
    const can = (u, o) => canAddDocuments(u, dsr(status, o));
    assert.equal(can(MAKER), true);
    assert.equal(can(MAKER, O2), false, 'maker of another outlet');
    assert.equal(can({ ...MAKER, outletAccess: [] }), false);
    assert.equal(can(CHECKER), true, 'empty list = every outlet');
    assert.equal(can({ ...CHECKER, outletAccess: [O1] }), true);
    assert.equal(can({ ...CHECKER, outletAccess: [O2] }), false);
    assert.equal(can(VIEWER), false);
    assert.equal(can({ ...VIEWER, outletAccess: [O1] }), false);
    assert.equal(can(ADMIN), true, 'Admin passes DSR_VERIFY');
    assert.equal(can(user('CUSTOM', ['DSR_READ', 'DSR_POST'])), false);
    assert.equal(can(user('CUSTOM', ['DSR_VERIFY'])), false, 'DSR_READ is needed');
    assert.equal(can(null), false);
    assert.equal(canAddDocuments(MAKER, { ...dsr(status), outletId: 'o1' }), true, 'an unpopulated outlet id works too');
  }
  for (const status of ['SAVED', 'SENT_BACK', undefined]) for (const u of [MAKER, CHECKER, ADMIN]) assert.equal(canAddDocuments(u, dsr(status)), false, status);
});

test('only the supporting types are offered, never the Revenue Document', () => {
  assert.deepEqual(SUPPORTING_DOCUMENT_TYPES.map((t) => t.type), ['COLLECTION_SLIP', 'CREDIT_CARD_SLIP', 'OTHER']);
  assert.deepEqual(SUPPORTING_DOCUMENT_TYPES.map((t) => t.type), DOCUMENT_CATEGORIES.map((c) => c.type).filter((t) => t !== 'REVENUE_DOCUMENT'));
  assert.equal(documentTypeLabel('CREDIT_CARD_SLIP'), 'Credit Card Slip');
  const src = read('../components/AddDocument.jsx');
  assert.match(src, /addableDocumentTypes\(record\.status\)\.map\(\(t\) => <option/);
  // SUBMITTED: every supporting type; POSTED: only the two slips
  assert.deepEqual(addableDocumentTypes('SUBMITTED').map((t) => t.type), ['COLLECTION_SLIP', 'CREDIT_CARD_SLIP', 'OTHER']);
  assert.deepEqual(addableDocumentTypes('POSTED').map((t) => t.type), ['COLLECTION_SLIP', 'CREDIT_CARD_SLIP']);
  assert.match(src, /API\.post\(`\/dsr\/\$\{record\._id\}\/attachments`/);
  assert.doesNotMatch(src, /REVENUE_DOCUMENT|API\.put|API\.delete/);
});

test('the date and time are India time whatever the browser zone', () => {
  assert.equal(fmtDateTimeIndia('2026-12-01T20:00:00Z'), '02 Dec 2026, 01:30');
  assert.equal(fmtDateTimeIndia(undefined), '—');
});

test('DsrView: the button for allowed users only; each document shows type, name, uploader, India time and the tag; no delete / replace', async () => {
  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotificationProvider } from ${fwd('components/Notifications.jsx')};
import DsrView from ${fwd('components/DsrView.jsx')};
export const view = (user, record, attachments) => {
  globalThis.__user = user;
  return renderToStaticMarkup(<NotificationProvider><DsrView data={{ record, details: [], attachments, taxColumns: [] }} onDownload={() => {}} onDocumentAdded={() => {}} /></NotificationProvider>);
};
`);
  const attachments = [
    { _id: 'a1', documentType: 'REVENUE_DOCUMENT', originalName: 'revenue.xlsx', uploadedBy: { name: 'Maker One' }, createdAt: '2026-12-01T05:00:00Z' },
    { _id: 'a2', documentType: 'CREDIT_CARD_SLIP', originalName: 'card.pdf', uploadedBy: { name: 'Checker One' }, createdAt: '2026-12-01T20:00:00Z', addedAfterSubmit: true },
  ];
  for (const status of ['SUBMITTED', 'POSTED']) {
    for (const u of [MAKER, CHECKER, ADMIN]) assert.match(mod.view(u, dsr(status), attachments), /Add document/, `${u.roleCode} ${status}`);
    for (const u of [VIEWER, { ...MAKER, outletAccess: [O2] }, { ...CHECKER, outletAccess: [O2] }]) assert.doesNotMatch(mod.view(u, dsr(status), attachments), /Add document/, `${u.roleCode} ${status}`);
  }
  for (const status of ['SAVED', 'SENT_BACK']) assert.doesNotMatch(mod.view(MAKER, dsr(status), attachments), /Add document/, status);
  const html = mod.view(MAKER, dsr('POSTED'), attachments);
  const text = html.replace(/<[^>]+>/g, '');
  assert.match(text, /revenue\.xlsxRevenue Document · XLSX · Uploaded by Maker One · 01 Dec 2026, 10:30 IST/);
  assert.match(text, /card\.pdfCredit Card Slip · PDF · Uploaded by Checker One · 02 Dec 2026, 01:30 IST Added after submit/);
  assert.equal((text.match(/Added after submit/g) || []).length, 1);
  assert.equal((html.match(/aria-label="Download /g) || []).length, 2);
  assert.doesNotMatch(html, /Replace|Delete/);
});

test('the read-only views offer it: maker display mode, DSR List and checker review; the old replace path is gone', () => {
  for (const page of ['../pages/outlet/DSRList.jsx', '../pages/checker/VerificationQueue.jsx']) assert.match(read(page), /onDocumentAdded=\{documentAdded\}/, page);
  const entry = read('../pages/outlet/DSREntry.jsx');
  assert.match(entry, /\{readOnly && <AddDocument /);
  assert.match(entry, /const fixed = readOnly \|\| Boolean\(document\.addedAfterSubmit\);/);
  assert.match(entry, /\{!fixed && <>\s*<label[\s\S]*?Replace[\s\S]*?Trash2/, 'Replace and Delete: editable form only, never on a document added after submit');
  for (const f of ['../pages/outlet/DSRList.jsx', '../pages/checker/VerificationQueue.jsx', '../components/DsrView.jsx', '../pages/outlet/DSREntry.jsx']) assert.doesNotMatch(read(f), /post-update/, f);
});

test('sent back: a document added after submit has no Replace / Delete in the form; the earlier ones keep them', async () => {
  const mod = await bundle(`import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotificationProvider } from ${fwd('components/Notifications.jsx')};
import { DocumentRow } from ${fwd('pages/outlet/DSREntry.jsx')};
export const row = (document) => renderToStaticMarkup(<NotificationProvider><ul><DocumentRow document={document} onDownload={() => {}} onReplace={() => {}} onDelete={() => {}} /></ul></NotificationProvider>);
`);
  const base = { _id: 'a', dsrRecordId: 'd1', documentType: 'COLLECTION_SLIP', uploadedBy: { name: 'Checker One' }, createdAt: '2026-12-01T20:00:00Z' };
  const late = mod.row({ ...base, originalName: 'late.pdf', addedAfterSubmit: true });
  assert.doesNotMatch(late, /Replace|aria-label="Delete/);
  assert.match(late, /aria-label="Download late\.pdf"/);
  assert.match(late.replace(/<[^>]+>/g, ''), /Uploaded by Checker One · 02 Dec 2026, 01:30 IST Added after submit[\s\S]*cannot be replaced or deleted/);
  const early = mod.row({ ...base, originalName: 'early.pdf' });
  assert.match(early, /aria-label="Replace early\.pdf"/);
  assert.match(early, /aria-label="Delete early\.pdf"/);
});
