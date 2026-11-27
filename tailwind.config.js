/** @type {import('tailwindcss').Config} */
// Single source of truth for the design tokens. See docs/UI_DESIGN_SYSTEM.md.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Montserrat is the only font family in the application.
        sans: ['Montserrat', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        // Deep emerald: primary actions, active navigation, positive indicators
        primary: {
          50: '#eef8f2',
          100: '#d9efe2',
          200: '#b3dfc6',
          300: '#7fc8a0',
          400: '#4dae7b',
          500: '#2a9460',
          600: '#1e7b4d',
          700: '#17663f',
          800: '#125233',
          900: '#0e3f28',
          950: '#082a1b',
        },
        // Dark forest green: hero KPI card, promo card, dialog overlay
        forest: {
          600: '#1d5a3b',
          700: '#144a30',
          800: '#0d3b27',
          900: '#08281a',
        },
        // Neutrals with a faint green cast (overrides Tailwind's slate so every slate-* class follows)
        slate: {
          50: '#f7f9f8',
          100: '#f0f3f2',
          200: '#e3e8e6',
          300: '#cdd5d1',
          400: '#9aa7a1',
          500: '#6b7a73',
          600: '#4f5e57',
          700: '#38463f',
          800: '#22302a',
          900: '#12201a',
        },
        // Surfaces
        shell: '#eef1ef', // backdrop of the login screen only
        panel: '#f6f8f7', // very subtle off-white behind the content cards (flat, full-bleed)
      },
      fontSize: {
        // Typography scale (size / line-height)
        caption: ['0.6875rem', { lineHeight: '1rem' }], // 11px
        helper: ['0.75rem', { lineHeight: '1.125rem' }], // 12px
        table: ['0.8125rem', { lineHeight: '1.25rem' }], // 13px
        body: ['0.875rem', { lineHeight: '1.375rem' }], // 14px
        card: ['1rem', { lineHeight: '1.5rem' }], // 16px
        section: ['1.125rem', { lineHeight: '1.625rem' }], // 18px
        page: ['1.75rem', { lineHeight: '2.25rem' }], // 28px
        kpi: ['2.5rem', { lineHeight: '1', letterSpacing: '-0.02em' }], // 40px
      },
      borderRadius: {
        shell: '28px',
        panel: '22px',
        card: '20px',
        control: '12px',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(18 32 26 / 0.04), 0 4px 14px -6px rgb(18 32 26 / 0.07)',
        overlay: '0 20px 50px -12px rgb(8 40 26 / 0.35)',
        shell: '0 10px 40px -18px rgb(18 32 26 / 0.25)',
      },
    },
  },
  plugins: [],
}
