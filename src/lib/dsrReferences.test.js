// Revenue Document Reference(s) and Collection Number are system-generated (SAP fills them when the DSR is sent: the revenue and collection document numbers) and read-only from the start, also
// while blank, on every DSR entry screen (create, draft, edit, send-back correction): no change handler, never sent, never required.
// A DSR can have several Revenue Document References and exactly one Collection Number. Source checks + the pure helpers (no DOM).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SYSTEM_GENERATED_KEYS, revenueDocumentReferences, collectionNumberOf, READ_ONLY_INPUT, SYSTEM_GENERATED_HINT, NOT_GENERATED,
} from './dsrEntry.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const entry = read('../pages/outlet/DSREntry.jsx');
const view = read('../components/DsrView.jsx');
const templates = read('../pages/admin/TemplateManager.jsx');
const inputTag = (id) => {
  const m = entry.match(new RegExp(String.raw`<input\s+(?:key=\{[^}]*\}\s+)?id=${id}[\s\S]*?/>`));
  assert.ok(m, `input ${id} exists`);
  return m[0];
};

test('several Revenue Document References are supported: list field plus the legacy single field, trimmed, no blanks or repeats', () => {
  assert.deepEqual(revenueDocumentReferences(undefined), [], 'new DSR: none');
  assert.deepEqual(revenueDocumentReferences({}), [], 'older record without either field');
  assert.deepEqual(revenueDocumentReferences({ revenueDocumentRef: '  ', revenueDocumentRefs: ['', ' '] }), []);
  assert.deepEqual(revenueDocumentReferences({ revenueDocumentRef: 'REV-OLD' }), ['REV-OLD'], 'legacy single value still shown');
  assert.deepEqual(revenueDocumentReferences({ revenueDocumentRefs: ['REV-1', ' REV-2 ', 'REV-3'] }), ['REV-1', 'REV-2', 'REV-3']);
  assert.deepEqual(revenueDocumentReferences({ revenueDocumentRef: 'REV-1', revenueDocumentRefs: ['REV-1', 'REV-2', 7, null] }), ['REV-1', 'REV-2'],
    'legacy first, repeats and non-text dropped');
});

test('exactly one Collection Number', () => {
  assert.equal(collectionNumberOf(undefined), '');
  assert.equal(collectionNumberOf({ collectionNumber: ' COL-1 ' }), 'COL-1');
  assert.equal(collectionNumberOf({ collectionNumber: ['COL-1', 'COL-2'] }), '', 'a list is never a Collection Number');
});

test('Revenue Document Reference comes before Collection Number on the entry form and the detail view', () => {
  assert.deepEqual(SYSTEM_GENERATED_KEYS, ['revenueDocumentRef', 'collectionNumber']);
  const rd = entry.search(/id=\{i === 0 \? 'rd'/);
  const cn = entry.search(/<input\s+id="cn"/);
  assert.ok(rd > 0 && cn > rd, 'form: Revenue Document Reference(s) before #cn');
  assert.ok(view.indexOf("'Revenue document ref'") > 0 && view.indexOf("'Revenue document ref'") < view.indexOf('label="Collection number"'), 'detail view order');
});

test('both are read-only from the initial blank state: readOnly, no change handler, not disabled, shown only from the saved record', () => {
  const rdTag = inputTag(String.raw`\{i === 0 \? 'rd'[^}]*\}`);
  const cnTag = inputTag('"cn"');
  for (const [name, tag, value] of [['revenue refs', rdTag, 'ref'], ['collection number', cnTag, 'collectionNumber']]) {
    assert.match(tag, /\breadOnly\b(?!=)/, `${name}: always readOnly (not conditional)`);
    assert.doesNotMatch(tag, /onChange|onInput|onPaste/, `${name}: no handler, so nothing can be typed, pasted or cleared`);
    assert.doesNotMatch(tag, /disabled/, `${name}: readOnly, not disabled, so it stays selectable and copyable`);
    assert.match(tag, new RegExp(String.raw`value=\{${value}\}`), `${name}: shows the stored value`);
    assert.match(tag, /placeholder=\{NOT_GENERATED\}/, `${name}: blank shows "${NOT_GENERATED}"`);
    assert.match(tag, /READ_ONLY_INPUT/, `${name}: read-only styling`);
  }
  assert.match(entry, /const revenueDocumentRefs = revenueDocumentReferences\(existing\?\.record\);/, 'from the SAVED record (blank on create)');
  assert.match(entry, /const collectionNumber = collectionNumberOf\(existing\?\.record\);/);
  assert.doesNotMatch(entry, /setRevenueDocumentRef|setCollectionNumber/, 'no editable state for either');
  assert.doesNotMatch(entry, /readOnly=\{editing\}|readOnly=\{locked/, 'not tied to the screen or a saved value: the same on create, draft, edit and send-back');
  assert.match(READ_ONLY_INPUT, /bg-slate-100/);
  assert.equal(SYSTEM_GENERATED_HINT, 'Filled automatically from SAP');
});

test('a save never sends them; a successful update refreshes them from the stored values', () => {
  const payload = entry.slice(entry.indexOf('const payload = () => ({'), entry.indexOf('});', entry.indexOf('const payload = () => ({')));
  assert.ok(payload.length > 0);
  assert.doesNotMatch(payload, /revenueDocumentRef\s*:|revenueDocumentRefs\s*:|collectionNumber\s*:/, 'payload carries neither');
  assert.match(entry, /revenueDocumentRef: saved\.revenueDocumentRef, revenueDocumentRefs: saved\.revenueDocumentRefs, collectionNumber: saved\.collectionNumber/);
});

test('never required: not in the submit checklist, no required marker; the template editor offers no Required box for them', () => {
  const required = entry.slice(entry.indexOf('const required = ['), entry.indexOf('].filter', entry.indexOf('const required = [')));
  assert.doesNotMatch(required, /revenueDocumentRef|collectionNumber/);
  assert.match(required, /\['finalRemarks', cfgFinal, finalRemarks\]/, 'Final Remarks keeps its template rule');
  assert.match(entry, /<label className="label" htmlFor="rd">\{cfgRevDoc\.label\}<\/label>/);
  assert.match(entry, /<label className="label" htmlFor="cn">\{cfgCollection\.label\}<\/label>/);
  assert.match(templates, /SYSTEM_GENERATED_KEYS\.includes\(f\.fieldKey\)/);
});

test('other DSR inputs stay editable; the Business Date is never disabled (on an opened DSR it navigates to another day)', () => {
  // (Display mode for SUBMITTED / POSTED locks whole sections through `locked={readOnly}` / `readOnly={readOnly}` props; in the date section,
  // which stays usable for date navigation, nothing else is editable.)
  assert.equal([...entry.matchAll(/^\s*readOnly\s*$/gm)].length, 2, 'only the two reference inputs are read-only');
  assert.equal([...entry.matchAll(/disabled=\{editing\}/g)].length, 0, 'the Business Date is not locked when editing');
  assert.equal([...entry.matchAll(/disabled=\{readOnly\}/g)].length, 0);
});

test('the detail view shows every reference (selectable) and never uses an attachment file name as a reference', () => {
  assert.match(view, /revenueRefs\.map\(\(ref\) => <span key=\{ref\} className="block select-all">\{ref\}<\/span>\)/);
  assert.doesNotMatch(view, /revenueDocumentRef \|\|/);
});
