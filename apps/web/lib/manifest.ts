import config from '../tailwind.config';

const colors = config.theme?.extend?.colors as unknown as Record<string, string>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isOutingId = (id: string): boolean => UUID.test(id);

export function buildManifest({ startUrl, scope }: { startUrl: string; scope: string }) {
  return {
    name: 'Rallvo',
    short_name: 'Rallvo',
    start_url: startUrl,
    scope,
    display: 'standalone',
    background_color: colors.cream,
    theme_color: colors.ink,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}

export function manifestResponse(manifest: object): Response {
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json' },
  });
}
