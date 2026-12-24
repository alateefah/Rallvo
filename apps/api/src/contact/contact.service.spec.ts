import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { ContactService } from './contact.service';
import { CONTACT_NOTIFY_TIMEOUT_MS } from './contact.constants';

jest.mock('@sentry/nestjs');

const dto = { name: 'Pilot Person', email: 'pilot@example.com', organisation: 'Splash Bay' };
const ID = 'req-1';

function build(opts: { send: jest.Mock; notifyTo?: string | undefined; email?: string }) {
  const create = jest
    .fn()
    .mockResolvedValue({ id: ID, ...dto, email: opts.email ?? dto.email, message: null });
  const update = jest.fn().mockResolvedValue({});
  const prisma = { contactRequest: { create, update } };
  const config = { get: jest.fn().mockReturnValue(opts.notifyTo) } as unknown as ConfigService;
  const service = new ContactService(prisma as never, config, { send: opts.send });
  return { service, create, update };
}

describe('ContactService', () => {
  const lines: string[] = [];
  const record = (m: unknown) => void lines.push(JSON.stringify(m));

  beforeEach(() => {
    lines.length = 0;
    jest.spyOn(Logger.prototype, 'log').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(record);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.mocked(Sentry.captureMessage).mockClear();
  });

  it('sends one plain-text notification with replyTo, then marks it notified', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const { service, update } = build({ send, notifyTo: 'pilots@example.com' });
    await service.submit(dto);
    expect(send).toHaveBeenCalledTimes(1);
    const msg = send.mock.calls[0][0];
    expect(msg).toMatchObject({ to: 'pilots@example.com', replyTo: 'pilot@example.com' });
    expect(msg.html).toBeUndefined();
    await new Promise((r) => setImmediate(r));
    expect(update).toHaveBeenCalledWith({
      where: { id: ID },
      data: { notifiedAt: expect.any(Date) },
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('a non-ASCII address sends no replyTo, and the body still holds the address', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const email = 'josé@resort.ca';
    const { service } = build({ send, notifyTo: 'pilots@example.com', email });
    await service.submit({ ...dto, email });
    const msg = send.mock.calls[0][0];
    expect(msg).not.toHaveProperty('replyTo');
    expect(msg.text).toContain(email);
  });

  it('a failing send never throws, leaves notifiedAt, alerts once, and logs no PII', async () => {
    const send = jest.fn().mockRejectedValue(new Error('550 <pilot@example.com>'));
    const { service, update } = build({ send, notifyTo: 'pilots@example.com' });
    await expect(service.submit(dto)).resolves.toBeUndefined();
    expect(update).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('Contact notification failed', {
      level: 'error',
      extra: { contactRequestId: ID },
    });
    const logs = lines.join('\n');
    expect(logs).toContain('contact_notify_failed');
    expect(logs).not.toContain('pilot@example.com');
    expect(logs).not.toContain('Pilot Person');
  });

  it('late success: answers at the timeout, then marks notified without alerting', async () => {
    jest.useFakeTimers();
    let resolveSend!: () => void;
    const send = jest.fn().mockReturnValue(new Promise<void>((r) => (resolveSend = r)));
    const { service, update } = build({ send, notifyTo: 'pilots@example.com' });
    const done = service.submit(dto);
    await jest.advanceTimersByTimeAsync(CONTACT_NOTIFY_TIMEOUT_MS);
    await done;
    expect(update).not.toHaveBeenCalled();
    expect(lines.join('\n')).toContain('contact_notify_slow');
    resolveSend();
    await jest.advanceTimersByTimeAsync(0);
    expect(update).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('timeout, then failure: alerts exactly once and keeps notifiedAt null', async () => {
    jest.useFakeTimers();
    let rejectSend!: (e: Error) => void;
    const send = jest.fn().mockReturnValue(new Promise<void>((_, rej) => (rejectSend = rej)));
    const { service, update } = build({ send, notifyTo: 'pilots@example.com' });
    const done = service.submit(dto);
    await jest.advanceTimersByTimeAsync(CONTACT_NOTIFY_TIMEOUT_MS);
    await done;
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    rejectSend(new Error('boom'));
    await jest.advanceTimersByTimeAsync(0);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });

  it('a fast send clears the timer', async () => {
    jest.useFakeTimers();
    const send = jest.fn().mockResolvedValue(undefined);
    const { service } = build({ send, notifyTo: 'pilots@example.com' });
    await service.submit(dto);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('without contactNotifyTo it alerts at once and does not send', async () => {
    const send = jest.fn();
    const { service, update } = build({ send, notifyTo: undefined });
    await expect(service.submit(dto)).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(lines.join('\n')).toContain('contact_notify_failed');
  });

  describe('deleteExpired', () => {
    it('warns and queries nothing while retention is not set (0)', async () => {
      const deleteMany = jest.fn();
      const service = new ContactService(
        { contactRequest: { deleteMany } } as never,
        { get: jest.fn() } as unknown as ConfigService,
        { send: jest.fn() },
      );
      expect(await service.deleteExpired(new Date('2030-06-01T00:00:00Z'), 0)).toBe(0);
      expect(deleteMany).not.toHaveBeenCalled();
      expect(lines).toContain(
        JSON.stringify({ event: 'contact_cleanup_skipped', reason: 'retention_not_set' }),
      );
    });
  });
});
