// The product's name and logo, in one place. A rebrand is a change to this file plus the image files it names
// (frontend/public/brand/ and frontend/public/favicon.ico). Only logo.svg is drawn by hand: `npm run brand:icons`
// regenerates the favicons and the Apple touch icon from it. index.html reads these values through the brand plugin in
// vite.config.js, so the tab title, meta tags and favicons follow too. "DSR" stays the business term for the daily
// sales report itself ("New DSR", "DSR List" and so on); only the product name lives here.
// Plain values only (no JSX, no imports): vite.config.js loads this file in Node.

export const APP_NAME = 'SalesTrack';
export const APP_TAGLINE = 'Daily sales reporting';
export const APP_DESCRIPTION = `${APP_NAME}: submit, verify and report daily sales reports (DSRs) across outlets.`;
// The theme green (primary-700 in tailwind.config.js): browser UI colour on mobile.
export const THEME_COLOR = '#17663f';

// Served from frontend/public.
export const LOGO_SRC = '/brand/logo.svg';
export const FAVICON_SVG = '/brand/favicon.svg';
export const FAVICON_PNG_32 = '/brand/favicon-32x32.png';
export const FAVICON_ICO = '/favicon.ico';
export const APPLE_TOUCH_ICON = '/brand/apple-touch-icon.png';
