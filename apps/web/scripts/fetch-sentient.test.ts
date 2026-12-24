/** @jest-environment node */
/* eslint-disable @typescript-eslint/no-require-imports */
import { spawnSync } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { zipSync } from 'fflate';

type Result = 'ok' | 'skipped' | 'failed';
const mod = require('./fetch-sentient.cjs') as {
  fetchSentient: (opts: {
    fetchImpl: typeof fetch;
    destDir: string;
    isProduction: boolean;
    log: { warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void };
    files?: Record<string, string>;
  }) => Promise<Result>;
  isProductionEnv: (env: Record<string, string | undefined>) => boolean;
};
const { fetchSentient, isProductionEnv } = mod;

const script = path.join(__dirname, 'fetch-sentient.cjs');
const repoRoot = path.resolve(__dirname, '../../..');
const PREFIX = 'Sentient_Complete/Fonts/WEB/fonts/';
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

const light = new Uint8Array([1, 2, 3, 4]);
const regular = new Uint8Array([5, 6, 7, 8, 9]);
const FILES = { 'Sentient-Light.woff2': sha(light), 'Sentient-Regular.woff2': sha(regular) };
const names = Object.keys(FILES).sort();
const zip = zipSync({
  [`${PREFIX}Sentient-Light.woff2`]: light,
  [`${PREFIX}Sentient-Regular.woff2`]: regular,
});
const log = { warn: jest.fn(), error: jest.fn() };
const okFetch = () =>
  jest.fn(async () => new Response(zip, { status: 200 })) as unknown as jest.MockedFunction<
    typeof fetch
  >;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sentient-'));

describe('fetchSentient', () => {
  it('writes exactly the two pinned files on a good download', async () => {
    const destDir = tmp();
    const r = await fetchSentient({
      fetchImpl: okFetch(),
      destDir,
      isProduction: false,
      log,
      files: FILES,
    });
    expect(r).toBe('ok');
    expect(fs.readdirSync(destDir).sort()).toEqual(names);
  });

  it('skips when both files are already present and match', async () => {
    const destDir = tmp();
    const fetchImpl = okFetch();
    const args = { fetchImpl, destDir, isProduction: false, log, files: FILES };
    await fetchSentient(args);
    expect(await fetchSentient(args)).toBe('skipped');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('writes nothing on a checksum mismatch', async () => {
    const destDir = tmp();
    const r = await fetchSentient({
      fetchImpl: okFetch(),
      destDir,
      isProduction: false,
      log,
      files: { ...FILES, 'Sentient-Light.woff2': '0'.repeat(64) },
    });
    expect(r).toBe('failed');
    expect(fs.readdirSync(destDir)).toEqual([]);
  });

  it('writes nothing when the network fails', async () => {
    const destDir = tmp();
    const r = await fetchSentient({
      fetchImpl: jest.fn(async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch,
      destDir,
      isProduction: false,
      log,
      files: FILES,
    });
    expect(r).toBe('failed');
    expect(fs.readdirSync(destDir)).toEqual([]);
  });

  it('writes nothing when the request times out', async () => {
    const destDir = tmp();
    const r = await fetchSentient({
      fetchImpl: jest.fn(async () => {
        throw Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
      }) as unknown as typeof fetch,
      destDir,
      isProduction: false,
      log,
      files: FILES,
    });
    expect(r).toBe('failed');
    expect(fs.readdirSync(destDir)).toEqual([]);
  });

  it('writes nothing on a non-2xx response', async () => {
    const destDir = tmp();
    const r = await fetchSentient({
      fetchImpl: jest.fn(
        async () => new Response('no', { status: 500 }),
      ) as unknown as typeof fetch,
      destDir,
      isProduction: false,
      log,
      files: FILES,
    });
    expect(r).toBe('failed');
    expect(fs.readdirSync(destDir)).toEqual([]);
  });
});

describe('runner exit code', () => {
  const run = (extra: Record<string, string>) => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.VERCEL_ENV;
    delete env.NEXT_PUBLIC_SITE_ENV;
    return spawnSync(process.execPath, [script], {
      env: { ...env, SENTIENT_URL: 'http://127.0.0.1:9/', SENTIENT_DEST: tmp(), ...extra },
      timeout: 30000,
    });
  };

  it('exits non-zero only in production', () => {
    expect(run({ VERCEL_ENV: 'production' }).status).toBe(1);
    expect(run({ NEXT_PUBLIC_SITE_ENV: 'production' }).status).toBe(1);
    expect(run({}).status).toBe(0);
  });

  it('continues in production only when SENTIENT_ALLOW_FALLBACK is exactly 1', () => {
    const ok = run({ VERCEL_ENV: 'production', SENTIENT_ALLOW_FALLBACK: '1' });
    expect(ok.status).toBe(0);
    expect(ok.stderr.toString()).toContain(
      'Sentient fonts missing: SENTIENT_ALLOW_FALLBACK=1 is set, so this production build continues with the Georgia fallback.',
    );
    expect(run({ VERCEL_ENV: 'production', SENTIENT_ALLOW_FALLBACK: 'true' }).status).toBe(1);
    expect(run({ VERCEL_ENV: 'production', SENTIENT_ALLOW_FALLBACK: '0' }).status).toBe(1);
  });
});

describe('isProductionEnv', () => {
  it('matches lib/site-env', () => {
    expect(isProductionEnv({ NEXT_PUBLIC_SITE_ENV: 'production' })).toBe(true);
    expect(isProductionEnv({ VERCEL_ENV: 'production' })).toBe(true);
    expect(isProductionEnv({ VERCEL_ENV: 'production', NEXT_PUBLIC_SITE_ENV: 'staging' })).toBe(
      false,
    );
    expect(isProductionEnv({ VERCEL_ENV: 'preview' })).toBe(false);
    expect(isProductionEnv({})).toBe(false);
    expect(isProductionEnv({ NEXT_PUBLIC_SITE_ENV: 'prod', VERCEL_ENV: 'production' })).toBe(true);
    expect(isProductionEnv({ NEXT_PUBLIC_SITE_ENV: 'prod' })).toBe(false);
  });
});

describe('repo wiring', () => {
  it('the font folder is git-ignored', () => {
    const r = spawnSync('git', ['check-ignore', 'apps/web/public/fonts/sentient/x.woff2'], {
      cwd: repoRoot,
    });
    expect(r.status).toBe(0);
  });

  it('build depends on the uncached fonts task', () => {
    const turbo = JSON.parse(fs.readFileSync(path.join(repoRoot, 'turbo.json'), 'utf8'));
    expect(turbo.tasks.fonts.cache).toBe(false);
    expect(turbo.tasks.build.dependsOn).toContain('fonts');
  });
});
