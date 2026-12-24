import { IBM_Plex_Mono, Manrope, Prata } from 'next/font/google';

const display = Prata({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-home-display',
  fallback: ['Georgia', 'serif'],
});

const sans = Manrope({
  weight: ['400', '500', '700'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-home-sans',
  fallback: ['system-ui', 'sans-serif'],
});

const mono = IBM_Plex_Mono({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-home-mono',
  fallback: ['ui-monospace', 'monospace'],
});

export const homeFontVariables = [display.variable, sans.variable, mono.variable].join(' ');
