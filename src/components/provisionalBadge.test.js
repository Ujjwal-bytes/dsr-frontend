// The PROVISIONAL LOCATION marker must be visible text (not colour alone), accessible, and shown only for provisional outlets.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { outletLabel, PROVISIONAL_TEXT } from '../lib/labels.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Bundle the real component (with React) to a temporary CommonJS file, then render it to static HTML.
const render = async (outlet) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'badge-'));
  const entry = path.join(dir, 'entry.jsx');
  fs.writeFileSync(entry, `import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport Badge from ${JSON.stringify(path.join(here, 'ProvisionalBadge.jsx').split(path.sep).join('/'))};\nexport const html = (o) => renderToStaticMarkup(<Badge outlet={o} />);\n`);
  const out = path.join(dir, 'out.cjs');
  await build({
    entryPoints: [entry], outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    nodePaths: [path.join(here, '../../node_modules')], loader: { '.jsx': 'jsx' },
  });
  const html = require(out).html(outlet);
  fs.rmSync(dir, { recursive: true, force: true });
  return html;
};

test('the badge shows the words PROVISIONAL LOCATION with an accessible name and an icon, only for provisional outlets', async () => {
  const html = await render({ outletCode: '01BUTT', provisionalLocation: true });
  assert.match(html, /PROVISIONAL LOCATION/);
  assert.match(html, /role="note"/);
  assert.match(html, /aria-label="PROVISIONAL LOCATION: [^"]*temporary development value/);
  assert.match(html, /<svg[^>]*aria-hidden="true"/, 'the icon is decorative; the text carries the meaning');
  assert.match(html, /border-dashed/, 'a dashed border, so the marker is not colour alone');
  assert.equal(await render({ outletCode: '01BUTT', provisionalLocation: false }), '');
  assert.equal(await render({ outletCode: '01BUTT' }), '');
  assert.equal(await render(null), '');
});

test('plain-text outlet labels (dropdowns, tables, reports) also carry the marker', () => {
  const o = { outletCode: '27BFI', wbs: 'NF-H2SQ-KIOSK9.2627.001', outletName: 'NF RO POS BIKAJI' };
  assert.equal(outletLabel(o), '[27BFI · NF-H2SQ-KIOSK9.2627.001] NF RO POS BIKAJI');
  assert.equal(outletLabel({ ...o, provisionalLocation: false }), outletLabel(o));
  assert.equal(outletLabel({ ...o, provisionalLocation: true }), `[27BFI · NF-H2SQ-KIOSK9.2627.001] NF RO POS BIKAJI · ${PROVISIONAL_TEXT}`);
});
