import test from 'node:test';
import assert from 'node:assert';
import { resolveApiBaseUrl, DEFAULT_API_BASE } from './apiBaseUrl.js';

test('unset or blank falls back to the same-origin /api path used by the Vite proxy', () => {
  assert.strictEqual(DEFAULT_API_BASE, '/api');
  assert.strictEqual(resolveApiBaseUrl(undefined), '/api');
  assert.strictEqual(resolveApiBaseUrl(''), '/api');
  assert.strictEqual(resolveApiBaseUrl('   '), '/api');
});

test('a backend origin gets the /api prefix appended', () => {
  assert.strictEqual(resolveApiBaseUrl('https://api.example.com'), 'https://api.example.com/api');
  assert.strictEqual(resolveApiBaseUrl('http://localhost:5000/'), 'http://localhost:5000/api');
  assert.strictEqual(resolveApiBaseUrl('https://example.com/dsr'), 'https://example.com/dsr/api');
});

test('a value that already ends in /api is not doubled', () => {
  assert.strictEqual(resolveApiBaseUrl('https://api.example.com/api'), 'https://api.example.com/api');
  assert.strictEqual(resolveApiBaseUrl('https://api.example.com/api///'), 'https://api.example.com/api');
  assert.strictEqual(resolveApiBaseUrl('/api'), '/api');
  assert.strictEqual(resolveApiBaseUrl('/api/'), '/api');
});

test('a same-origin path prefix is allowed', () => {
  assert.strictEqual(resolveApiBaseUrl('/dsr'), '/dsr/api');
});

test('a scheme-less host is rejected instead of silently becoming a relative path', () => {
  assert.throws(() => resolveApiBaseUrl('api.example.com'), /VITE_API_URL/);
  assert.throws(() => resolveApiBaseUrl('localhost:5000'), /VITE_API_URL/);
});
