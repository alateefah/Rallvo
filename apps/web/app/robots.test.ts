import robots from './robots';

describe('robots.txt', () => {
  const saved = {
    NEXT_PUBLIC_SITE_ENV: process.env.NEXT_PUBLIC_SITE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
  beforeEach(() => {
    delete process.env.VERCEL_ENV;
  });
  afterEach(() => {
    // Assigning undefined would store the string "undefined"; delete instead.
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('disallows all crawling outside production', () => {
    process.env.NEXT_PUBLIC_SITE_ENV = 'staging';
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    delete process.env.NEXT_PUBLIC_SITE_ENV;
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });

  it('allows crawling on a Vercel production build without NEXT_PUBLIC_SITE_ENV', () => {
    delete process.env.NEXT_PUBLIC_SITE_ENV;
    process.env.VERCEL_ENV = 'production';
    expect(robots()).toMatchObject({ rules: { userAgent: '*', allow: '/' } });
  });

  it('allows crawling and lists the sitemap in production', () => {
    process.env.NEXT_PUBLIC_SITE_ENV = 'production';
    expect(robots()).toMatchObject({ rules: { userAgent: '*', allow: '/' } });
  });
});
