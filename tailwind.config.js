/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: '#101820',      // deepest
        slate: '#354B60',
        steel: '#7394AC',
        mist: '#B8D0DE',
        frost: '#F0F5F7',
        bg: 'rgb(var(--bg) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        fg: 'rgb(var(--fg) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['"Helvetica Neue"', 'Helvetica', '-apple-system', 'BlinkMacSystemFont', 'Inter', 'Arial', 'sans-serif'],
      },
      letterSpacing: { tightest: '-0.045em' },
      borderRadius: { pill: '999px' },
    },
  },
  plugins: [],
};
