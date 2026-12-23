import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSentryEnv } from './local-env';

describe('readSentryEnv', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rallvo-env-'));
  const local = join(dir, '.env.local');
  const base = join(dir, '.env');
  writeFileSync(
    base,
    'SENTRY_DSN=https://from-env@o0.ingest.test/1\nSENTRY_ENVIRONMENT=local\nOTHER=x\n',
  );
  writeFileSync(local, 'SENTRY_DSN=https://from-env-local@o0.ingest.test/1\n');

  it('reads SENTRY_* values with the same precedence as ConfigModule', () => {
    expect(readSentryEnv({}, [local, base])).toEqual({
      NODE_ENV: undefined,
      SENTRY_DSN: 'https://from-env-local@o0.ingest.test/1',
      SENTRY_ENVIRONMENT: 'local',
      SENTRY_RELEASE: undefined,
    });
  });

  it('lets real environment variables win over the files', () => {
    const env = readSentryEnv(
      { SENTRY_DSN: 'https://real@o0.ingest.test/1', NODE_ENV: 'production' },
      [local, base],
    );
    expect(env.SENTRY_DSN).toBe('https://real@o0.ingest.test/1');
    expect(env.NODE_ENV).toBe('production');
  });

  it('reads nothing else from the files, and copes with missing files', () => {
    expect(readSentryEnv({}, [local, base])).not.toHaveProperty('OTHER');
    expect(readSentryEnv({}, [join(dir, 'missing.env')]).SENTRY_DSN).toBeUndefined();
  });
});
