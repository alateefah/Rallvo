import { EntitlementsService } from './entitlements.service';

const startsAt = new Date('2030-06-03T12:00:00Z');
const endsAt = new Date('2030-06-03T18:00:00Z');

const serviceWith = (row: object | null) => {
  const findUnique = jest.fn().mockResolvedValue(row);
  const service = new EntitlementsService({ entitlement: { findUnique } } as never);
  return { service, findUnique };
};

describe('EntitlementsService.hasActiveEntitlement', () => {
  const row = { startsAt, endsAt, suspendedAt: null, revokedAt: null };

  it('is true inside the window', async () => {
    const { service } = serviceWith(row);
    expect(await service.hasActiveEntitlement('o1', new Date('2030-06-03T13:00:00Z'))).toBe(true);
    expect(await service.hasActiveEntitlement('o1', startsAt)).toBe(true);
  });

  it('is false before the start, at or after the end', async () => {
    const { service } = serviceWith(row);
    expect(await service.hasActiveEntitlement('o1', new Date('2030-06-03T11:59:59Z'))).toBe(false);
    expect(await service.hasActiveEntitlement('o1', endsAt)).toBe(false);
  });

  it('is false when suspended or revoked, or when there is none', async () => {
    const at = new Date('2030-06-03T13:00:00Z');
    expect(
      await serviceWith({ ...row, suspendedAt: new Date() }).service.hasActiveEntitlement('o1', at),
    ).toBe(false);
    expect(
      await serviceWith({ ...row, revokedAt: new Date() }).service.hasActiveEntitlement('o1', at),
    ).toBe(false);
    expect(await serviceWith(null).service.hasActiveEntitlement('o1', at)).toBe(false);
  });
});

describe('EntitlementsService.grant', () => {
  it('creates a purchase entitlement for the Group Pass inside the given transaction', async () => {
    const create = jest.fn().mockResolvedValue({});
    const { service } = serviceWith(null);
    await service.grant({ entitlement: { create } } as never, {
      outingId: 'o1',
      paymentId: 'pay1',
      startsAt,
      endsAt,
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        outingId: 'o1',
        productCode: 'GROUP_PASS_7D',
        source: 'purchase',
        sourceRef: 'pay1',
        startsAt,
        endsAt,
      },
    });
  });
});
