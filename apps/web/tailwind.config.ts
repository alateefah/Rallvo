import type { Config } from 'tailwindcss';

// Every text/background pair below is chosen to meet WCAG AA (4.5:1) for body text.
export default {
  content: ['./app/**/*.{js,ts,jsx,tsx}', './components/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#17352F',
        cream: '#FBFAF6',
        sand: '#F1E8D5',
        // Brand coral. DEFAULT is for decoration only (dots, fills behind ink text):
        // white or coral text on light backgrounds must use `coral-ink` or `coral-deep`.
        coral: {
          DEFAULT: '#EF7658',
          ink: '#C33613', // text on cream/white; button fill under white text
          deep: '#A12E10', // text on sand and on coral tints (sighting badge)
          light: '#F3947D', // coral text on ink / dark cards
          tint: '#FBE7E1',
        },
        teal: {
          DEFAULT: '#2D7869',
          deep: '#1F5A4E',
          tint: '#E3F0EC',
        },
        // "Out of date" state: amber, not a safety colour, always paired with an icon + dashed border.
        stale: {
          DEFAULT: '#6B4700',
          border: '#9A6A12',
          tint: '#F8E6BF',
          bg: '#FDF6E7',
        },
        // Homepage "Day sheet" dark-surface tokens (new names only).
        'ink-2': '#122B26',
        'ink-3': '#1E423B',
        'ink-rule': '#2C4D46',
        'mint-ink': '#D6E2DD',
        sage: '#9FB5AE',
        'stale-dark': { DEFAULT: '#F8E6BF', border: '#C9A04A' },
        // Homepage "Gallery" light tokens.
        card: '#FFFEFB',
        rule: '#DCD5C5',
        'ink-soft': '#2F4943',
        muted: '#5B6B66',
        'on-ink': '#DCE5E1',
        mist: '#E6E8E6',
        // Borders. `line` is for interactive controls (3:1 on white and cream); `line-soft` is
        // decorative only (dividers, cards).
        line: { DEFAULT: '#857F70', soft: '#E4E1D8' },
        slate: '#3F524D',
        sky: '#DDEFEA',
      },
      fontFamily: {
        'home-display': ['Sentient', 'Georgia', 'serif'],
        'home-sans': ['var(--font-home-sans)', 'system-ui', 'sans-serif'],
        'home-mono': ['var(--font-home-mono)', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        soft: '0 18px 50px rgba(23, 53, 47, 0.10)',
        lift: '0 0 0 1px rgb(23 53 47 / 0.05), 0.5px 1px 1px rgb(23 53 47 / 0.07), 3px 8px 14px -6px rgb(23 53 47 / 0.12), 14px 36px 64px -28px rgb(23 53 47 / 0.26)',
      },
    },
  },
  plugins: [],
} satisfies Config;
