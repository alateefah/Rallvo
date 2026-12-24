import { Prisma } from '@rallvo/database';
import { WebhookService } from './webhook.service';

const prismaError = (code: string, target?: string[]) =>
  new Prisma.PrismaClientKnownRequestError('x', {
    code,
    clientVersion: 'test',
    ...(target ? { meta: { target } } : {}),
  });

function serviceWith(transaction: jest.Mock) {
  return new WebhookService(
    { $transaction: transaction } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    () => new Date('2030-06-01T12:00:00Z'),
  );
}

type Attempt = (work: () => Promise<unknown>) => Promise<unknown>;
const attemptOf = (service: WebhookService): Attempt =>
  (service as unknown as { attempt: Attempt }).attempt.bind(service);

describe('WebhookService.attempt (retry)', () => {
  const ok = { outcome: 'applied' };

  it('retries a serialization failure and succeeds on the 3rd attempt', async () => {
    const tx = jest
      .fn()
      .mockRejectedValueOnce(prismaError('P2034'))
      .mockRejectedValueOnce(prismaError('P2034'))
      .mockResolvedValueOnce(ok);
    await expect(attemptOf(serviceWith(tx))(jest.fn())).resolves.toBe(ok);
    expect(tx).toHaveBeenCalledTimes(3);
    expect(tx.mock.calls[0]?.[1]).toEqual({ isolationLevel: 'Serializable' });
  });

  it('surfaces the error after 3 failed attempts, so Stripe retries', async () => {
    const tx = jest.fn().mockRejectedValue(prismaError('P2034'));
    await expect(attemptOf(serviceWith(tx))(jest.fn())).rejects.toMatchObject({ code: 'P2034' });
    expect(tx).toHaveBeenCalledTimes(3);
  });

  it('retries a P2002 on providerRefundId (two refund events racing the same refund)', async () => {
    const tx = jest
      .fn()
      .mockRejectedValueOnce(prismaError('P2002', ['providerRefundId']))
      .mockResolvedValueOnce(ok);
    await expect(attemptOf(serviceWith(tx))(jest.fn())).resolves.toBe(ok);
    expect(tx).toHaveBeenCalledTimes(2);
  });

  it('does not retry any other error, including P2002 on another field', async () => {
    const other = jest.fn().mockRejectedValue(prismaError('P2002', ['providerEventId']));
    await expect(attemptOf(serviceWith(other))(jest.fn())).rejects.toMatchObject({ code: 'P2002' });
    expect(other).toHaveBeenCalledTimes(1);
    const plain = jest.fn().mockRejectedValue(new Error('boom'));
    await expect(attemptOf(serviceWith(plain))(jest.fn())).rejects.toThrow('boom');
    expect(plain).toHaveBeenCalledTimes(1);
  });
});

describe('WebhookService.recordDuplicate', () => {
  it('audits the event as ignored_out_of_order when the payment had already settled', async () => {
    const tx = {
      processedWebhookEvent: { create: jest.fn(), update: jest.fn() },
      payment: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({ status: 'paid', checkoutClosedAt: null }),
        update: jest.fn(),
      },
    };
    const service = serviceWith(jest.fn());
    const result = await (
      service as unknown as {
        recordDuplicate: (...a: unknown[]) => Promise<{ outcome: string }>;
      }
    ).recordDuplicate(tx, { id: 'evt_1', type: 'checkout.session.completed' }, 'pay1', {
      details: { paymentIntentId: 'pi', amountTotal: 1499 },
      capturedAt: null,
    });
    expect(result.outcome).toBe('ignored_out_of_order');
    expect(tx.processedWebhookEvent.update).toHaveBeenCalledWith({
      where: { providerEventId: 'evt_1' },
      data: { outcome: 'ignored_out_of_order' },
    });
    expect(tx.payment.update).not.toHaveBeenCalled();
  });
});
