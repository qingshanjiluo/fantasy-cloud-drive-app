/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0A0A0A',
        accent: '#00E5FF',
        amber: '#D4AF37',
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      borderColor: {
        hair: 'rgba(255,255,255,0.1)',
      },
    },
  },
  plugins: [],
};
