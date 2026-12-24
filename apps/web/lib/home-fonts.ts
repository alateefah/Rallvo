import { Hanken_Grotesk, IBM_Plex_Mono } from 'next/font/google';

const sans = Hanken_Grotesk({
  weight: ['400', '500'],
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

export const homeFontVariables = [sans.variable, mono.variable].join(' ');
