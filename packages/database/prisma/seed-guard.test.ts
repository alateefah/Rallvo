import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertSeedAllowed } from './seed-guard';

const LOCAL = {
  APP_ENV: 'local',
  DATABASE_URL: 'postgresql://user:pass@localhost:5433/example',
};

describe('assertSeedAllowed', () => {
  it('allows an explicit local env and a localhost or 127.0.0.1 database', () => {
    assert.doesNotThrow(() => assertSeedAllowed(LOCAL));
    assert.doesNotThrow(() =>
      assertSeedAllowed({ ...LOCAL, DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/example' }),
    );
  });

  it('refuses when APP_ENV is unset, staging, production or anything but local', () => {
    for (const APP_ENV of [undefined, '', 'staging', 'production', 'Local']) {
      assert.throws(() => assertSeedAllowed({ ...LOCAL, APP_ENV }), /APP_ENV=local/);
    }
  });

  it('refuses a remote database host even with APP_ENV=local', () => {
    for (const host of ['db.example.test', '10.0.0.5', 'localhost.example.test']) {
      assert.throws(
        () => assertSeedAllowed({ ...LOCAL, DATABASE_URL: `postgresql://u:p@${host}:5432/x` }),
        /not localhost/,
      );
    }
  });

  it('refuses a missing or malformed DATABASE_URL, and never echoes it', () => {
    assert.throws(() => assertSeedAllowed({ APP_ENV: 'local' }), /DATABASE_URL/);
    assert.throws(
      () => assertSeedAllowed({ APP_ENV: 'local', DATABASE_URL: 'not a url secret-value' }),
      (error: Error) => /DATABASE_URL/.test(error.message) && !/secret-value/.test(error.message),
    );
  });
});
