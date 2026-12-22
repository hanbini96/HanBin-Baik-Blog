/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}'],
  theme: {
    extend: {
      // Horizon design tokens. Values live in src/styles/global.css and switch
      // between Day and Night there, so components never need `dark:` variants.
      colors: {
        surface: {
          DEFAULT: 'var(--surface)',
          raised: 'var(--surface-raised)',
          sunken: 'var(--surface-sunken)',
        },
        border: 'var(--border)',
        ink: { DEFAULT: 'var(--ink)', muted: 'var(--ink-muted)' },
        primary: { DEFAULT: 'var(--primary)', on: 'var(--on-primary)' },
        accent: { DEFAULT: 'var(--accent)', on: 'var(--on-accent)', text: 'var(--accent-text)' },
        teal: 'var(--teal-text)',
        link: 'var(--link)',
        success: 'var(--success)',
        danger: 'var(--danger)',
      },
      borderColor: { DEFAULT: 'var(--border)' },
      fontFamily: {
        display: ['"Space Grotesk Variable"', '"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        'display-xl': ['56px', { lineHeight: '60px', fontWeight: '600', letterSpacing: '-0.02em' }],
        'display-lg': ['40px', { lineHeight: '46px', fontWeight: '600', letterSpacing: '-0.01em' }],
        heading: ['28px', { lineHeight: '34px', fontWeight: '600' }],
        title: ['20px', { lineHeight: '28px', fontWeight: '600' }],
      },
      typography: {
        DEFAULT: {
          css: {
            '--tw-prose-body': 'var(--ink)',
            '--tw-prose-headings': 'var(--ink)',
            '--tw-prose-lead': 'var(--ink-muted)',
            '--tw-prose-links': 'var(--link)',
            '--tw-prose-bold': 'var(--ink)',
            '--tw-prose-counters': 'var(--ink-muted)',
            '--tw-prose-bullets': 'var(--teal-text)',
            '--tw-prose-hr': 'var(--border)',
            '--tw-prose-quotes': 'var(--ink)',
            '--tw-prose-quote-borders': 'var(--teal-text)',
            '--tw-prose-captions': 'var(--ink-muted)',
            '--tw-prose-kbd': 'var(--ink)',
            '--tw-prose-code': 'var(--ink)',
            '--tw-prose-pre-code': 'var(--ink)',
            '--tw-prose-pre-bg': 'var(--surface-sunken)',
            '--tw-prose-th-borders': 'var(--ink-muted)',
            '--tw-prose-td-borders': 'var(--border)',
            'h1, h2, h3, h4': { fontFamily: '"Space Grotesk Variable", system-ui, sans-serif', fontWeight: '600' },
            pre: { border: '1px solid var(--border)', borderRadius: '8px' },
          },
        },
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};
