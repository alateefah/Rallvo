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

  if (problems.length > 0) {
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }
  return env;
}
