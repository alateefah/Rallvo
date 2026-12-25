import { Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { WebPushProvider } from './webpush.provider';

// web-push 4 is ESM-only, so Jest cannot load it; the factory mock keeps the real module out.
jest.mock('web-push', () => ({ sendNotification: jest.fn() }));

const send = webpush.sendNotification as jest.MockedFunction<typeof webpush.sendNotification>;
const target = { endpoint: 'https://fcm.googleapis.com/secret-endpoint', p256dh: 'pk', auth: 'ak' };
const cfg = { publicKey: 'PUB', privateKey: 'PRIV', subject: 'mailto:ops@example.test' };

describe('WebPushProvider', () => {
  const logged: unknown[] = [];
  beforeEach(() => {
    logged.length = 0;
    send.mockReset();
    for (const m of ['log', 'warn', 'error', 'debug', 'verbose']) {
      jest
        .spyOn(Logger.prototype, m as 'log')
        .mockImplementation((...a: unknown[]) => void logged.push(a));
    }
  });

  it('sends with the VAPID details and fixed options', async () => {
    send.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    const result = await new WebPushProvider(cfg).send(target, '{"a":1}');
    expect(result).toEqual({ kind: 'sent' });
    expect(send).toHaveBeenCalledWith(
      { endpoint: target.endpoint, keys: { p256dh: 'pk', auth: 'ak' } },
      '{"a":1}',
      {
        vapidDetails: { subject: cfg.subject, publicKey: 'PUB', privateKey: 'PRIV' },
        TTL: 300,
        urgency: 'high',
        contentEncoding: 'aes128gcm',
        timeout: 10000,
      },
    );
  });

  it.each([200, 201, 202])('maps %i to sent', async (statusCode) => {
    send.mockResolvedValue({ statusCode, body: '', headers: {} });
    await expect(new WebPushProvider(cfg).send(target, 'x')).resolves.toEqual({ kind: 'sent' });
  });

  it.each([401, 403, 404, 410])('maps thrown %i to gone', async (statusCode) => {
    send.mockRejectedValue(Object.assign(new Error('x'), { statusCode }));
    await expect(new WebPushProvider(cfg).send(target, 'x')).resolves.toEqual({ kind: 'gone' });
  });

  it('maps other thrown statuses to failed with the code', async () => {
    send.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 429 }));
    await expect(new WebPushProvider(cfg).send(target, 'x')).resolves.toEqual({
      kind: 'failed',
      statusCode: 429,
    });
  });

  it('maps network errors to failed with null', async () => {
    send.mockRejectedValue(new Error('ETIMEDOUT'));
    await expect(new WebPushProvider(cfg).send(target, 'x')).resolves.toEqual({
      kind: 'failed',
      statusCode: null,
    });
  });

  it('maps an unexpected resolved status to failed', async () => {
    send.mockResolvedValue({ statusCode: 500, body: '', headers: {} });
    await expect(new WebPushProvider(cfg).send(target, 'x')).resolves.toEqual({
      kind: 'failed',
      statusCode: 500,
    });
  });

  it('never logs the endpoint', async () => {
    send.mockRejectedValue(new Error(`boom ${target.endpoint}`));
    await new WebPushProvider(cfg).send(target, 'x');
    expect(JSON.stringify(logged)).not.toContain('secret-endpoint');
  });

  it('returns the configured public key', () => {
    expect(new WebPushProvider(cfg).publicKey()).toBe('PUB');
  });
});
