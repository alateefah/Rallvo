import { assertApiUrlConfigured, getApiUrl, isOrganizerAppEnabledClient } from './organizer-app';

describe('organizer-app', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
    delete process.env.NEXT_PUBLIC_ORGANIZER_APP_ENABLED;
  });

  it('reads the API URL and strips a trailing slash', () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3001/';
    expect(getApiUrl()).toBe('http://localhost:3001');
  });

  it('falls back to the local API when unset', () => {
    expect(getApiUrl()).toBe('http://localhost:3001');
  });

  it('is enabled only for the exact string "true"', () => {
    process.env.NEXT_PUBLIC_ORGANIZER_APP_ENABLED = 'true';
    expect(isOrganizerAppEnabledClient()).toBe(true);
    process.env.NEXT_PUBLIC_ORGANIZER_APP_ENABLED = '1';
    expect(isOrganizerAppEnabledClient()).toBe(false);
  });
});

describe('assertApiUrlConfigured', () => {
  it('throws when the organizer app is on, the build is not local and the URL is unset', () => {
    expect(() => assertApiUrlConfigured(undefined, 'staging', 'true')).toThrow(
      /NEXT_PUBLIC_API_URL/,
    );
    expect(() => assertApiUrlConfigured('', 'production', 'true')).toThrow(/NEXT_PUBLIC_API_URL/);
  });

  it('passes in production with the flag off and no URL', () => {
    expect(() => assertApiUrlConfigured(undefined, 'production', undefined)).not.toThrow();
    expect(() => assertApiUrlConfigured(undefined, 'production', 'false')).not.toThrow();
  });

  it('passes on a preview (site env staging) with the flag off and no URL', () => {
    expect(() => assertApiUrlConfigured(undefined, 'staging', 'false')).not.toThrow();
  });

  it('passes locally with the flag on and no URL', () => {
    expect(() => assertApiUrlConfigured(undefined, 'local', 'true')).not.toThrow();
  });

  it('passes when the URL is set', () => {
    expect(() =>
      assertApiUrlConfigured('https://api.example.test', 'staging', 'true'),
    ).not.toThrow();
  });

  it('reads its defaults from the environment, as next.config calls it', () => {
    const env = process.env as Record<string, string | undefined>;
    const saved = { ...env };
    try {
      delete env.NEXT_PUBLIC_API_URL;
      env.NEXT_PUBLIC_SITE_ENV = 'production';
      delete env.ORGANIZER_APP_ENABLED;
      expect(() => assertApiUrlConfigured()).not.toThrow();
      env.ORGANIZER_APP_ENABLED = 'true';
      expect(() => assertApiUrlConfigured()).toThrow(/NEXT_PUBLIC_API_URL/);
    } finally {
      for (const k of ['NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_SITE_ENV', 'ORGANIZER_APP_ENABLED']) {
        if (saved[k] === undefined) delete env[k];
        else env[k] = saved[k];
      }
    }
  });
});
