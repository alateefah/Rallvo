import { Logger } from '@nestjs/common';
import { Prisma } from '@rallvo/database';
import { PaymentProviderError } from '../integrations/stripe/payment-provider';
import { CheckoutService } from './checkout.service';

const NOW = new Date('2030-06-01T12:00:00Z');
const payment = {
  id: 'pay1',
  outingId: 'o1',
  providerCheckoutSessionId: 'cs_1',
  checkoutExpiresAt: new Date(NOW.getTime() + 31 * 60_000),
  checkoutClosedAt: null,
  createdAt: NOW,
};
const p2002 = () =>
  new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: 'test' });

function build(
  opts: {
    findMany?: jest.Mock;
    automaticTax?: boolean;
    taxBehavior?: string | null;
    clock?: () => Date;
  } = {},
) {
  const provider = {
    retrieveCheckout: jest.fn().mockResolvedValue({ status: 'open' }),
    getPrice: jest.fn().mockResolvedValue({
      unitAmount: 1499,
      currency: 'cad',
      type: 'one_time',
      active: true,
      livemode: false,
      taxBehavior: opts.taxBehavior === undefined ? 'exclusive' : opts.taxBehavior,
    }),
    createCheckout: jest.fn().mockResolvedValue({ sessionId: 'cs_1', url: 'https://x.test/c' }),
  };
  const competing = { retryPendingExpiries: jest.fn() };
  const prisma = {
    payment: { findMany: opts.findMany ?? jest.fn().mockResolvedValue([]), update: jest.fn() },
  };
  const config = {
    get: (key: string) =>
      ({ 'stripe.priceGroupPass': 'price_x', 'stripe.automaticTax': opts.automaticTax })[key],
    getOrThrow: (key: string) =>
      ({ appEnv: 'local', webUrl: 'https://web.test', 'stripe.priceGroupPass': 'price_x' })[key],
  };
  const service = new CheckoutService(
    prisma as never,
    config as never,
    { getOwned: jest.fn().mockResolvedValue({}) } as never,
    {} as never,
    competing as never,
    provider as never,
    opts.clock ?? (() => NOW),
  );
  const begin = jest.fn();
  (service as unknown as { begin: jest.Mock }).begin = begin;
  return { service, begin, provider, competing };
}

describe('CheckoutService.start', () => {
  it('re-reads once when the pending-per-outing index fires (P2002), and answers from it', async () => {
    const { service, begin, provider } = build();
    begin.mockRejectedValueOnce(p2002()).mockResolvedValueOnce({ payment, reused: true });
    await expect(service.start('org1', 'o1')).resolves.toEqual({ url: 'https://x.test/c' });
    expect(begin).toHaveBeenCalledTimes(2);
    expect(provider.createCheckout).toHaveBeenCalledTimes(1);
  });

  it('does not swallow other errors from the transaction', async () => {
    const { service, begin } = build();
    begin.mockRejectedValue(new Error('db down'));
    await expect(service.start('org1', 'o1')).rejects.toThrow('db down');
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it('a Stripe error while reconciling does not fail the request', async () => {
    const findMany = jest
      .fn()
      .mockRejectedValue(new PaymentProviderError('retrieveCheckout', null, null, 500));
    const { service, begin } = build({ findMany });
    begin.mockResolvedValue({ payment, reused: true });
    await expect(service.start('org1', 'o1')).resolves.toEqual({ url: 'https://x.test/c' });
  });

  it('a database error while reconciling propagates', async () => {
    const findMany = jest.fn().mockRejectedValue(new Error('db down'));
    const { service, begin } = build({ findMany });
    await expect(service.start('org1', 'o1')).rejects.toThrow('db down');
    expect(begin).not.toHaveBeenCalled();
  });

  it.each(['inclusive', 'unspecified', null])(
    'refuses a Price whose tax behavior is %s: 503, no Payment, no session',
    async (taxBehavior) => {
      const { service, begin, provider } = build({ taxBehavior });
      await expect(service.start('org1', 'o1')).rejects.toMatchObject({ status: 503 });
      expect(begin).not.toHaveBeenCalled();
      expect(provider.createCheckout).not.toHaveBeenCalled();
    },
  );

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('automatic tax config %s is passed to the provider as %s', async (config, sent) => {
    const { service, begin, provider } = build({ automaticTax: config });
    begin.mockResolvedValue({ payment, reused: true });
    await service.start('org1', 'o1');
    expect(provider.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ automaticTax: sent }),
    );
  });
});

describe('CheckoutService.reconcile deadline', () => {
  const due = (id: string) => ({ ...payment, id, checkoutExpiresAt: new Date(NOW.getTime() - 1) });
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('a deadline already past processes nothing and logs it', async () => {
    const findMany = jest.fn().mockResolvedValue([due('a'), due('b')]);
    const { service, provider, competing } = build({ findMany });
    await service.reconcile(NOW, new Date(NOW.getTime() - 1));
    expect(provider.retrieveCheckout).not.toHaveBeenCalled();
    expect(competing.retryPendingExpiries).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('reconcile.deadline_reached');
  });

  it('a deadline that passes mid-sweep stops before the next payment', async () => {
    let t = NOW.getTime();
    const findMany = jest.fn().mockResolvedValue([due('a'), due('b'), due('c')]);
    const { service, provider, competing } = build({ findMany, clock: () => new Date(t) });
    provider.retrieveCheckout.mockImplementation(async () => {
      t += 60_000; // each Stripe call takes a minute
      return { status: 'open' };
    });
    await service.reconcile(NOW, new Date(NOW.getTime() + 90_000));
    expect(provider.retrieveCheckout).toHaveBeenCalledTimes(2);
    expect(competing.retryPendingExpiries).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('reconcile.deadline_reached');
  });

  it('with no deadline the whole sweep runs', async () => {
    const findMany = jest.fn().mockResolvedValue([due('a'), due('b')]);
    const { service, provider, competing } = build({ findMany });
    await service.reconcile(NOW);
    expect(provider.retrieveCheckout).toHaveBeenCalledTimes(2);
    expect(competing.retryPendingExpiries).toHaveBeenCalledTimes(1);
  });
});
