// Resolves the axios baseURL from VITE_API_URL. Every backend route is mounted under /api, so the
// value may be either the backend origin ("https://api.example.com") or already include the /api
// prefix ("https://api.example.com/api"); both resolve to the same base without doubling /api.
// Unset or blank keeps the same-origin "/api" path that the Vite dev proxy forwards to the backend.
export const DEFAULT_API_BASE = '/api';

export const resolveApiBaseUrl = (raw) => {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return DEFAULT_API_BASE;

  if (!/^https?:\/\//i.test(value) && !value.startsWith('/')) {
    throw new Error(`VITE_API_URL must be an absolute http(s) URL or a path starting with "/", got "${value}"`);
  }

  const base = value.replace(/\/+$/, '');
  return /\/api$/i.test(base) ? base : `${base}/api`;
};
