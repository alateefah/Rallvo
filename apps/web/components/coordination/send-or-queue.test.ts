import { ApiError } from '@/lib/api';
import type { OutboxItem } from '@/lib/outbox';
import { makeCtx } from '@/testing/coordination';
import { sendOrQueue } from './send-or-queue';

const item = {
  id: 'r1',
  kind: 'report',
  childId: 'c1',
  questionId: null,
  body: { childId: 'c1', kind: 'with_me' },
  tap: { clientRef: 'r1', at: 0, wall: 0 },
  label: 'With me',
} as unknown as OutboxItem;

describe('sendOrQueue', () => {
  it('queues an ordinary send that fails without an answer', async () => {
    const ctx = makeCtx();
    const r = await sendOrQueue(ctx, false, item, () => Promise.reject(new TypeError('network')));
    expect(r).toBeNull();
    expect(ctx.enqueue).toHaveBeenCalledWith(item);
  });

  it('throws, and does not queue, when an alert opened for the child while the send was in flight', async () => {
    let open = false;
    const ctx = makeCtx({ hasOpenAlertNow: () => open });
    const failure = new TypeError('network');
    const send = () => {
      open = true;
      return Promise.reject(failure);
    };
    await expect(sendOrQueue(ctx, false, item, send)).rejects.toBe(failure);
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('throws an answered error and an urgent failure without queueing', async () => {
    const ctx = makeCtx();
    const answered = new ApiError(409, 'Closed.', 'group_closed');
    await expect(sendOrQueue(ctx, false, item, () => Promise.reject(answered))).rejects.toBe(
      answered,
    );
    await expect(
      sendOrQueue(ctx, true, item, () => Promise.reject(new TypeError('x'))),
    ).rejects.toBeInstanceOf(TypeError);
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });
});
