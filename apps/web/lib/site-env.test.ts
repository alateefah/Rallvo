import { assertSiteEnvConsistent, getSiteEnv, getSiteUrl, isIndexable } from './site-env';

describe('site environment', () => {
  it('indexes an explicit production build', () => {
    expect(isIndexable(getSiteEnv('production', undefined))).toBe(true);
  });

  it('indexes a Vercel production build even if NEXT_PUBLIC_SITE_ENV was never set', () => {
    expect(isIndexable(getSiteEnv(undefined, 'production'))).toBe(true);
    expect(isIndexable(getSiteEnv('', 'production'))).toBe(true);
  });

  it('never indexes staging, previews or local builds', () => {
    expect(isIndexable(getSiteEnv('staging', undefined))).toBe(false);
    expect(isIndexable(getSiteEnv(undefined, 'preview'))).toBe(false);
    expect(isIndexable(getSiteEnv(undefined, 'development'))).toBe(false);
    expect(isIndexable(getSiteEnv(undefined, undefined))).toBe(false);
    expect(isIndexable(getSiteEnv('Production', undefined))).toBe(false);
  });

  it('fails the build when a Vercel production build is labelled as another environment', () => {
    expect(() => assertSiteEnvConsistent('staging', 'production')).toThrow(/NEXT_PUBLIC_SITE_ENV/);
    expect(() => assertSiteEnvConsistent('production', 'production')).not.toThrow();
    expect(() => assertSiteEnvConsistent(undefined, 'production')).not.toThrow();
    expect(() => assertSiteEnvConsistent('staging', 'preview')).not.toThrow();
  });

  it('falls back to the public site URL', () => {
    expect(getSiteUrl(undefined)).toBe('https://rallvo.com');
    expect(getSiteUrl('https://staging.rallvo.com')).toBe('https://staging.rallvo.com');
  });
});
