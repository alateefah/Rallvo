import { getOptionsToken, ThrottlerModuleOptions } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { RateLimitModule } from './rate-limit.module';

describe('RateLimitModule', () => {
  it('registers the ip and email throttlers with the sign-in limits', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [RateLimitModule] }).compile();
    const opts = moduleRef.get<Exclude<ThrottlerModuleOptions, unknown[]>>(getOptionsToken());
    const throttlers = opts.throttlers;

    expect(throttlers.map((t) => [t.name, t.ttl, t.limit])).toEqual([
      ['ip', 15 * 60 * 1000, 20],
      ['email', 15 * 60 * 1000, 5],
    ]);

    const ctx = {} as never;
    const ip = throttlers[0]!.getTracker as (
      req: Record<string, unknown>,
      c: never,
    ) => Promise<string>;
    const email = throttlers[1]!.getTracker as (
      req: Record<string, unknown>,
      c: never,
    ) => Promise<string>;
    expect(await ip({ body: {}, ip: '10.0.0.1' }, ctx)).toBe('10.0.0.1');
    expect(await email({ body: { email: ' A@Example.com ' }, ip: '10.0.0.1' }, ctx)).toBe(
      'a@example.com',
    );
    expect(await email({ body: { email: 'not-an-email' }, ip: '10.0.0.1' }, ctx)).toBe('10.0.0.1');
    expect(await email({ body: {}, ip: '10.0.0.1' }, ctx)).toBe('10.0.0.1');
  });
});
