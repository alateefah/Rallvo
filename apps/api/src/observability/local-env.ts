import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/**
 * SENTRY_* values from the local env files, for `instrument.ts`. Sentry has to
 * start before Nest (and so before ConfigModule reads .env), so it reads them
 * itself, with the same precedence: real environment, then .env.local, then .env.
 * Deployed containers set real environment variables and have no env files.
 */
export function readSentryEnv(
  env: NodeJS.ProcessEnv,
  files: readonly string[] = ['.env.local', '.env'],
): Record<string, string | undefined> {
  const fromFiles: Record<string, string> = {};
  for (const file of [...files].reverse()) {
    if (!existsSync(file)) continue;
    Object.assign(fromFiles, parseEnv(readFileSync(file, 'utf8')));
  }
  const pick = (key: string) => env[key] ?? fromFiles[key];
  return {
    NODE_ENV: env.NODE_ENV,
    SENTRY_DSN: pick('SENTRY_DSN'),
    SENTRY_ENVIRONMENT: pick('SENTRY_ENVIRONMENT'),
    SENTRY_RELEASE: pick('SENTRY_RELEASE'),
  };
}
