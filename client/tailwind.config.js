/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: 'var(--ivory)',
        surface: 'var(--surface)',
        surface2: 'var(--surface-2)',
        ink: 'var(--ink)',
        inksoft: 'var(--ink-soft)',
        muted: 'var(--muted)',
        hair: 'var(--hair)',
        hairstrong: 'var(--hair-strong)',
        brass: 'var(--brass)',
        brassdeep: 'var(--brass-deep)',
        brasstint: 'var(--brass-tint)',
        danger: 'var(--danger)',
      },
      borderRadius: { DEFAULT: '2px', sm: '2px', md: '2px', lg: '2px' },
      boxShadow: { s1: 'var(--shadow-1)', s2: 'var(--shadow-2)' },
      fontFamily: {
        serif: ['"Noto Serif SC"', '"Songti SC"', 'Georgia', 'serif'],
        sans: ['Inter', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
