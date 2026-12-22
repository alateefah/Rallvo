import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{js,ts,jsx,tsx}', './components/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#17352F',
        cream: '#FBFAF6',
        sand: '#F1E8D5',
        coral: '#EF7658',
        teal: '#2D7869',
        sky: '#DDEFEA',
      },
      boxShadow: {
        soft: '0 18px 50px rgba(23, 53, 47, 0.10)',
      },
    },
  },
  plugins: [],
} satisfies Config;
