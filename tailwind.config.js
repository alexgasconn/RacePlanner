import colors from 'tailwindcss/colors';

export default {
  content: ['./index.html', './App.tsx', './components/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: { slate: colors.zinc, blue: colors.emerald, indigo: colors.teal },
    fontFamily: { sans: ['"IBM Plex Sans"', '"Segoe UI"', 'sans-serif'], mono: ['"IBM Plex Mono"', 'Consolas', 'monospace'] },
    borderRadius: { xl: '8px', '2xl': '8px' },
    letterSpacing: { tight: '0', wide: '0', wider: '0', widest: '0' },
  } },
  plugins: [],
};