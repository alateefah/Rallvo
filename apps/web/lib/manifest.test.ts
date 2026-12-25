import config from '../tailwind.config';
import { buildManifest, isOutingId } from './manifest';

describe('buildManifest', () => {
  const colors = config.theme?.extend?.colors as unknown as Record<string, string>;

  it('builds a standalone manifest with Gallery colours and PNG icons', () => {
    const m = buildManifest({ startUrl: '/g/abc', scope: '/g/abc' });
    expect(m).toMatchObject({
      name: 'Rallvo',
      short_name: 'Rallvo',
      start_url: '/g/abc',
      scope: '/g/abc',
      display: 'standalone',
      background_color: colors.cream,
      theme_color: colors.ink,
    });
    expect(m.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ]);
  });
});

describe('isOutingId', () => {
  it('accepts UUIDs only', () => {
    expect(isOutingId('0b7e6f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b')).toBe(true);
    expect(isOutingId('../x')).toBe(false);
    expect(isOutingId('abc')).toBe(false);
  });
});
