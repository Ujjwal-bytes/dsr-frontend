// Test-only harness (imported by *.test.js, never by the app): bundles a JSX entry with esbuild and renders it to static markup in Node.
// The real AuthContext (localStorage + API) is replaced by a stub serving globalThis.__user with the real permission rule, and App's
// BrowserRouter by a MemoryRouter at globalThis.__path, so the real routes, guards, sidebar, header and dashboards can be rendered.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
export const fwd = (f) => JSON.stringify(path.join(here, '..', f).split(path.sep).join('/'));

const AUTH_STUB = `import React from 'react';
import { roleHasPermission } from ${fwd('lib/access.js')};
export const AuthProvider = ({ children }) => children;
export const useAuth = () => {
  const user = globalThis.__user;
  return { user, loading: false, token: 't', selectedOutlet: null, logout: () => {}, switchOutlet: () => {}, hasPermission: (p) => roleHasPermission(user, p) };
};`;
const ROUTER_SHIM = `import React from 'react';
import { MemoryRouter } from 'react-router-dom';
export * from 'react-router-dom';
export const BrowserRouter = ({ children }) => <MemoryRouter initialEntries={[globalThis.__path]}>{children}</MemoryRouter>;`;

export const bundle = async (source) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rma-'));
  fs.writeFileSync(path.join(dir, 'auth.jsx'), AUTH_STUB);
  fs.writeFileSync(path.join(dir, 'router.jsx'), ROUTER_SHIM);
  fs.writeFileSync(path.join(dir, 'entry.jsx'), source);
  const stubs = {
    name: 'stubs',
    setup(b) {
      b.onResolve({ filter: /context\/AuthContext(\.jsx)?$/ }, () => ({ path: path.join(dir, 'auth.jsx') }));
      b.onResolve({ filter: /^react-router-dom$/ }, (args) => (/App\.jsx$/.test(args.importer) ? { path: path.join(dir, 'router.jsx') } : undefined));
    },
  };
  const out = path.join(dir, 'out.cjs');
  await build({
    entryPoints: [path.join(dir, 'entry.jsx')], outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', logLevel: 'silent',
    nodePaths: [path.join(here, '../../node_modules')], loader: { '.jsx': 'jsx', '.css': 'empty' }, plugins: [stubs],
    define: { 'import.meta.env': '{"DEV":false}' }, // Vite-only object (read by Login.jsx)
  });
  const mod = require(out);
  fs.rmSync(dir, { recursive: true, force: true });
  return mod;
};

// The whole application (App.jsx) rendered for `user` at `path`.
export const appRenderer = async () => {
  const mod = await bundle(`import React from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport App from ${fwd('App.jsx')};\nexport const html = () => renderToStaticMarkup(<App />);\n`);
  return (user, at) => { globalThis.__user = user; globalThis.__path = at; return mod.html(); };
};

export const DENIED = /You do not have access to this page/;
