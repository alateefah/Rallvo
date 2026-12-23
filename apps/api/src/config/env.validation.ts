const SENTRY_ENVIRONMENTS = ['local', 'staging', 'production'];

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

/**
 * Validates the environment once at start-up (ConfigModule `validate`).
 * Fails fast instead of starting with a value that silently breaks the API.
 */
export function validateEnv(env: Record<string, unknown>): Record<string, unknown> {
  const problems: string[] = [];

  const port = env.PORT;
  if (port !== undefined && port !== '') {
    // Digits only: configuration.ts uses parseInt, which would read "1e3" as 1.
    const parsed = /^\d+$/.test(String(port)) ? Number(port) : NaN;
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      problems.push('PORT must be an integer between 1 and 65535');
    }
  }

  const frontendUrl = env.FRONTEND_URL;
  if (env.NODE_ENV === 'production' && (typeof frontendUrl !== 'string' || frontendUrl === '')) {
    // Without this, a deployed API would quietly allow only http://localhost:3000 via CORS.
    problems.push('FRONTEND_URL is required in production');
  }
  if (typeof frontendUrl === 'string' && frontendUrl !== '') {
    try {
      const url = new URL(frontendUrl);
      if (url.origin !== frontendUrl) {
        problems.push(
          'FRONTEND_URL must be an origin only, e.g. https://rallvo.com (no path or slash)',
        );
      }
    } catch {
      problems.push('FRONTEND_URL must be a valid URL');
    }
  }

  const logLevel = env.LOG_LEVEL;
  if (logLevel !== undefined && logLevel !== '' && !LOG_LEVELS.includes(String(logLevel))) {
    // pino would otherwise crash at boot with a less obvious error.
    problems.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);
  }

  const sentryDsn = env.SENTRY_DSN;
  if (env.NODE_ENV === 'production' && (typeof sentryDsn !== 'string' || sentryDsn === '')) {
    // Founder rule: nothing is deployed without error monitoring.
    problems.push('SENTRY_DSN is required in production');
  } else if (
    typeof sentryDsn === 'string' &&
    sentryDsn !== '' &&
    !/^https?:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(sentryDsn)
  ) {
    problems.push(
      'SENTRY_DSN must be a Sentry DSN, e.g. https://<key>@o<org>.ingest.sentry.io/<project>',
    );
  }

  const sentryEnvironment = env.SENTRY_ENVIRONMENT;
  if (
    env.NODE_ENV === 'production' &&
    sentryEnvironment !== 'staging' &&
    sentryEnvironment !== 'production'
  ) {
    // Without it, deployed errors would be filed as "local" and every trace sampled.
    problems.push('SENTRY_ENVIRONMENT must be staging or production when NODE_ENV=production');
  } else if (
    sentryEnvironment !== undefined &&
    sentryEnvironment !== '' &&
    !SENTRY_ENVIRONMENTS.includes(String(sentryEnvironment))
  ) {
    problems.push(`SENTRY_ENVIRONMENT must be one of ${SENTRY_ENVIRONMENTS.join(', ')}`);
  }

  if (problems.length > 0) {
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }
  return env;
}
