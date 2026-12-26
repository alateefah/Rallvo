import { Logger } from '@nestjs/common';
import { ClosureService } from './closure.service';

const NOW = new Date('2030-06-01T12:00:00Z');

function serviceWith(row: Record<string, unknown> | null) {
  const send = jest.fn().mockResolvedValue(undefined);
  const findUnique = jest.fn().mockResolvedValue(row);
  const service = new ClosureService(
    { outing: { findUnique } } as never,
    {} as never,
    {} as never,
    { getOrThrow: () => 'https://rallvo.test' } as never,
    { send } as never,
    () => NOW,
  );
  return { service, send, findUnique };
}

const base = {
  closedAt: new Date('2030-06-01T11:00:00Z'),
  purgedAt: null,
  reportDeletedEarly: false,
  organizer: { email: 'o@example.test' },
};

describe('ClosureService.afterClose', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends the report email while the report is available', async () => {
    const { service, send } = serviceWith(base);
    await service.afterClose('o1');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends nothing once the outing was purged', async () => {
    const { service, send } = serviceWith({ ...base, purgedAt: new Date('2030-06-01T11:30:00Z') });
    await service.afterClose('o1');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends nothing after the report was deleted early', async () => {
    const { service, send } = serviceWith({ ...base, reportDeletedEarly: true });
    await service.afterClose('o1');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends nothing for an unclosed outing or past the report window', async () => {
    const open = serviceWith({ ...base, closedAt: null });
    await open.service.afterClose('o1');
    expect(open.send).not.toHaveBeenCalled();
    const late = serviceWith({ ...base, closedAt: new Date('2030-05-30T00:00:00Z') });
    await late.service.afterClose('o1');
    expect(late.send).not.toHaveBeenCalled();
  });
});
