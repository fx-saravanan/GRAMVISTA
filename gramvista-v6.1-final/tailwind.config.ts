import type { Config } from 'tailwindcss';

// GRAMVISTA dark intelligence theme.
// night-*  : deep navy surfaces used behind panels, sidebar and popups
// paper-*  : page background and border tones
// ink-*    : text tones (light on dark)
// saffron-*: restrained gold highlights
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: {
          50: '#F5F7FB',
          100: '#E7ECF5',
          200: '#C9D2E0',
          300: '#98A4B8',
          500: '#6b6b6b',
          600: '#3a3a3a',
          700: '#242424',
          800: '#181818',
          900: '#0f0f0f',
          950: '#050505',
        },
        surface: '#141414',
        paper: {
          50: '#080808',
          100: '#161616',
          200: '#262626',
          300: '#363636',
        },
        ink: {
          950: '#FFFFFF',
          900: '#F3F6FB',
          800: '#DCE3EE',
          700: '#c4c0b8',
          600: '#9a958c',
        },
        saffron: {
          50: '#2A2213',
          100: '#3B3019',
          200: '#6A5623',
          300: '#F2C55C',
          400: '#F5C451',
          500: '#E9AE33',
          600: '#F4C560',
        },
        teal: {
          50: '#0D2A2D',
          100: '#164049',
          300: '#7DEBE2',
          400: '#5EEAD4',
          500: '#2DD4BF',
          600: '#5EEAD4',
          700: '#99F6E4',
        },
        clay: {
          50: '#2E1517',
          100: '#4A1F22',
          300: '#FCA5A5',
          400: '#F87171',
          500: '#EF4444',
          600: '#FCA5A5',
        },
        moss: {
          50: '#10261A',
          100: '#1A3A28',
          300: '#86EFAC',
          400: '#4ADE80',
          500: '#22C55E',
          600: '#86EFAC',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 rgba(255,255,255,0.03) inset, 0 12px 32px -18px rgba(0,0,0,0.75)',
        lift: '0 2px 4px rgba(0,0,0,0.4), 0 24px 48px -20px rgba(0,0,0,0.8)',
        glow: '0 0 0 1px rgba(245,196,81,0.25), 0 10px 30px -12px rgba(245,196,81,0.25)',
      },
      borderRadius: {
        xl2: '1.125rem',
      },
    },
  },
  plugins: [],
};

export default config;
