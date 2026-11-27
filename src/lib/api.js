import axios from 'axios';
import { resolveApiBaseUrl } from './apiBaseUrl';

// VITE_API_URL is baked into the public bundle at build time; it must only ever hold the API URL.
// `?.` because component tests bundle this file with plain esbuild, where import.meta.env is absent.
const API = axios.create({
  baseURL: resolveApiBaseUrl(import.meta.env?.VITE_API_URL),
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach JWT token
API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('dsr_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for session expiration handling
API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('dsr_token');
      localStorage.removeItem('dsr_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default API;
