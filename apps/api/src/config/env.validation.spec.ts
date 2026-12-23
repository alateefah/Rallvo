import { validateEnv } from './env.validation';

const DSN = 'https://publickey@o0.ingest.us.sentry.io/0';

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
      validateEnv({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://rallvo.com',
        SENTRY_DSN: DSN,
        SENTRY_ENVIRONMENT: 'production',
      }),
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

  it('accepts only log levels the logger understands', () => {
    for (const level of ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']) {
      expect(() => validateEnv({ LOG_LEVEL: level })).not.toThrow();
    }
    // An empty value (a blanked .env line) means "use the default".
    expect(() => validateEnv({ LOG_LEVEL: '' })).not.toThrow();
    expect(() => validateEnv({ LOG_LEVEL: 'verbose' })).toThrow('LOG_LEVEL must be one of');
    expect(() => validateEnv({ LOG_LEVEL: 'INFO' })).toThrow('LOG_LEVEL must be one of');
  });

  it('requires a Sentry DSN in production, so a deploy is never blind', () => {
    const prod = { NODE_ENV: 'production', FRONTEND_URL: 'https://rallvo.com' };
    expect(() => validateEnv(prod)).toThrow('SENTRY_DSN is required in production');
    expect(() => validateEnv({ ...prod, SENTRY_DSN: 'not-a-url' })).toThrow('SENTRY_DSN must be');
    // Optional locally and in tests.
    expect(() => validateEnv({})).not.toThrow();
  });

  it('accepts only known Sentry environments', () => {
    for (const name of ['local', 'staging', 'production']) {
      expect(() => validateEnv({ SENTRY_ENVIRONMENT: name })).not.toThrow();
    }
    expect(() => validateEnv({ SENTRY_ENVIRONMENT: 'prod' })).toThrow(
      'SENTRY_ENVIRONMENT must be one of local, staging, production',
    );
  });

  it('requires staging or production as the Sentry environment of a deployed API', () => {
    const prod = {
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://rallvo.com',
      SENTRY_DSN: DSN,
    };
    expect(() => validateEnv(prod)).toThrow('SENTRY_ENVIRONMENT must be staging or production');
    expect(() => validateEnv({ ...prod, SENTRY_ENVIRONMENT: 'local' })).toThrow(
      'SENTRY_ENVIRONMENT must be staging or production',
    );
    expect(() => validateEnv({ ...prod, SENTRY_ENVIRONMENT: 'staging' })).not.toThrow();
  });
});
