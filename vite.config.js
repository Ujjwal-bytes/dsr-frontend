import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import * as brand from './src/config/brand.js';

// Fills the %BRAND_<NAME>% placeholders in index.html from src/config/brand.js, so the tab title, meta tags and
// favicons follow the one brand file. An unknown placeholder fails the build instead of shipping literally.
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const brandHtml = () => ({
  name: 'brand-html',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replace(/%BRAND_([A-Z0-9_]+)%/g, (_, key) => {
      if (!(key in brand)) throw new Error(`index.html uses %BRAND_${key}%, which src/config/brand.js does not export`);
      return escapeHtml(brand[key]);
    }),
  },
});

export default defineConfig({
  plugins: [react(), brandHtml()],
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
