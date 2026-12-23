import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  it('accepts local development with defaults', () => {
    expect(() => validateEnv({})).not.toThrow();
    expect(() =>
      validateEnv({ PORT: '3001', FRONTEND_URL: 'http://localhost:3000' }),
    ).not.toThrow();
  });

  it('requires FRONTEND_URL in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow('FRONTEND_URL is required');
    expect(() => validateEnv({ NODE_ENV: 'production', FRONTEND_URL: '' })).toThrow(
      'FRONTEND_URL is required',
    );
    expect(() =>
      validateEnv({ NODE_ENV: 'production', FRONTEND_URL: 'https://rallvo.com' }),
    ).not.toThrow();
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow('PORT must be an integer');
    expect(() => validateEnv({ PORT: '70000' })).toThrow('PORT must be an integer');
    // Forms that Number() accepts but parseInt reads differently.
    expect(() => validateEnv({ PORT: '1e3' })).toThrow('PORT must be an integer');
    expect(() => validateEnv({ PORT: '0x10' })).toThrow('PORT must be an integer');
  });

  it('rejects a FRONTEND_URL that is not a bare origin', () => {
    expect(() => validateEnv({ FRONTEND_URL: 'rallvo.com' })).toThrow('valid URL');
    // A trailing slash would never match the browser's Origin header.
    expect(() => validateEnv({ FRONTEND_URL: 'https://rallvo.com/' })).toThrow('origin only');
  });
});
