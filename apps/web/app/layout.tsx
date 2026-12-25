import type { Metadata, Viewport } from 'next';
import { getSiteUrl, isIndexable } from '@/lib/site-env';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  // Staging, previews and local builds must never appear in search results.
  robots: isIndexable() ? undefined : { index: false, follow: false },
  title: {
    default: 'Rallvo — Better experiences, together',
    template: '%s | Rallvo',
  },
  description:
    'Rallvo helps travelling families communicate whereabouts and who is accompanying each child.',
  icons: { apple: '/icons/apple-touch-icon.png' },
  openGraph: {
    title: 'Rallvo — Better experiences, together',
    description: 'A simpler way for travelling families to stay coordinated.',
    url: '/',
    siteName: 'Rallvo',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Rallvo',
    description: 'Better experiences, together.',
  },
};

export const viewport: Viewport = {
  themeColor: '#FBFAF6',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
