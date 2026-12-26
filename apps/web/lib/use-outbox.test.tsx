import { act, renderHook } from '@testing-library/react';
import type { CoordinationResponse } from '@rallvo/shared';
import { ApiError } from './api';
import { newTap } from './coordination-api';
import { BANNED_COPY } from './demo/copy-rules';
import {
  answeredMessage,
  outboxKey,
  TOO_OLD_MESSAGE,
  URGENT_MESSAGE,
  type OutboxItem,
} from './outbox';
import { useOutbox } from './use-outbox';

// jsdom has no crypto.randomUUID; use node's.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID } });

const T0 = Date.parse('2026-12-25T10:00:00.000Z');
const KEY = outboxKey('o1');
const RESP = { serverNow: new Date(T0).toISOString() } as CoordinationResponse;

let n = 0;
function make(over: Partial<OutboxItem> = {}): OutboxItem {
  n += 1;
  return {
    id: `i${n}`,
    kind: 'report',
    childId: 'c1',
    questionId: null,
    body: { childId: 'c1', kind: 'with_me' } as OutboxItem['body'],
    tap: newTap(),
    label: `item ${n}`,
    ...over,
  };
}

const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
};

function setup(call: jest.Mock, urgent: (id: string) => boolean = () => false, id = 'o1') {
  const apply = jest.fn();
  const view = renderHook(() => useOutbox(call, id, { apply, isUrgentChild: urgent }));
  return { ...view, apply };
}
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as { id: string }[];
const sentBody = (call: jest.Mock, i: number) => JSON.parse(call.mock.calls[i]![1].body);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(T0);
  localStorage.clear();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useOutbox', () => {
  it('enqueue persists, cancel removes from storage', () => {
    const { result } = setup(jest.fn());
    const a = make();
    const b = make();
    act(() => {
      result.current.enqueue(a);
      result.current.enqueue(b);
    });
    expect(result.current.items.map((i) => i.id)).toEqual([a.id, b.id]);
    expect(stored().map((i) => i.id)).toEqual([a.id, b.id]);
    act(() => result.current.cancel(a.id));
    expect(result.current.items.map((i) => i.id)).toEqual([b.id]);
    expect(stored().map((i) => i.id)).toEqual([b.id]);
    act(() => result.current.cancel(b.id));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('does not send on the online event or on enqueue, only when flush() runs after a read', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const { result } = setup(call);
    act(() => result.current.enqueue(make()));
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await settle();
    expect(call).not.toHaveBeenCalled();
    act(() => result.current.flush());
    await settle();
    expect(call).toHaveBeenCalledTimes(1);
    expect(result.current.items).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('applies the response of a successful send', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const { result, apply } = setup(call);
    act(() => result.current.enqueue(make()));
    act(() => result.current.flush());
    await settle();
    expect(apply).toHaveBeenCalledWith(RESP);
  });

  it('an open alert seen by the first read after reconnect becomes an urgent notice, not a send', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    let urgent = false;
    const { result } = setup(call, () => urgent);
    act(() => result.current.enqueue(make()));
    urgent = true; // the read after reconnect showed an alert
    act(() => result.current.flush());
    await settle();
    expect(call).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([]);
    expect(result.current.notices).toHaveLength(1);
    expect(result.current.notices[0]!.reason).toBe('urgent');
    expect(result.current.notices[0]!.message).toMatch(/tap again/);
    expect(result.current.notices[0]!.message).toMatch(/lifeguard/);
    expect(localStorage.getItem(KEY)).toBeNull();
    act(() => result.current.dismissNotice(result.current.notices[0]!.id));
    expect(result.current.notices).toEqual([]);
  });

  it('restores after a reload using the wall-clock age', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const first = setup(call);
    const item = make();
    act(() => first.result.current.enqueue(item));
    first.unmount();
    jest.setSystemTime(T0 + 5 * 60_000);
    const second = setup(call);
    expect(second.result.current.items).toHaveLength(1);
    expect(Number.isNaN(second.result.current.items[0]!.tap.at)).toBe(true);
    act(() => second.result.current.flush());
    await settle();
    expect(call).toHaveBeenCalledTimes(1);
    expect(sentBody(call, 0).elapsedMs).toBeGreaterThanOrEqual(5 * 60_000);
    expect(sentBody(call, 0).clientRef).toBe(item.tap.clientRef);
  });

  it('a resend reuses the clientRef', async () => {
    const call = jest.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(RESP);
    const { result } = setup(call);
    const item = make();
    act(() => result.current.enqueue(item));
    act(() => result.current.flush());
    await settle();
    expect(result.current.items).toHaveLength(1); // kept
    act(() => result.current.flush());
    await settle();
    expect(call).toHaveBeenCalledTimes(2);
    expect(sentBody(call, 0).clientRef).toBe(item.tap.clientRef);
    expect(sentBody(call, 1).clientRef).toBe(item.tap.clientRef);
    expect(result.current.items).toEqual([]);
  });

  it('sleep: perf clock stopped, wall +25 min, sends elapsedMs of at least 25 minutes', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const { result } = setup(call);
    act(() => result.current.enqueue(make()));
    jest.setSystemTime(T0 + 25 * 60_000); // Date moves, performance.now() does not
    act(() => result.current.flush());
    await settle();
    expect(sentBody(call, 0).elapsedMs).toBeGreaterThanOrEqual(25 * 60_000);
  });

  it('31 minutes old: dropped with a notice, never sent, removed from storage', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const { result } = setup(call);
    act(() => result.current.enqueue(make()));
    jest.setSystemTime(T0 + 31 * 60_000);
    act(() => result.current.flush());
    await settle();
    expect(call).not.toHaveBeenCalled();
    expect(result.current.notices[0]!.reason).toBe('too_old');
    expect(result.current.notices[0]!.message).toBe(TOO_OLD_MESSAGE);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('429 keeps the item and waits for retryAfterSeconds', async () => {
    const err = Object.assign(new ApiError(429, 'slow', 'too_many_actions'), {
      retryAfterSeconds: 30,
    });
    const call = jest.fn().mockRejectedValueOnce(err).mockResolvedValue(RESP);
    const { result } = setup(call);
    act(() => result.current.enqueue(make()));
    act(() => result.current.flush());
    await settle();
    expect(result.current.items).toHaveLength(1);
    expect(result.current.notices).toEqual([]);
    act(() => result.current.flush()); // too soon
    await settle();
    expect(call).toHaveBeenCalledTimes(1);
    jest.setSystemTime(Date.now() + 31_000);
    act(() => result.current.flush());
    await settle();
    expect(call).toHaveBeenCalledTimes(2);
    expect(result.current.items).toEqual([]);
  });

  it('409 question_closed is dropped with a notice', async () => {
    const call = jest.fn().mockRejectedValue(new ApiError(409, 'closed', 'question_closed'));
    const { result } = setup(call);
    act(() => result.current.enqueue(make({ kind: 'reply', questionId: 'q1' })));
    act(() => result.current.flush());
    await settle();
    expect(result.current.items).toEqual([]);
    expect(result.current.notices[0]).toMatchObject({
      reason: 'answered',
      message: 'Not sent: the question was closed.',
    });
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(call.mock.calls[0]![0]).toContain('/questions/q1/replies');
  });

  it.each([
    ['5xx', new ApiError(503, 'down')],
    ['408', new ApiError(408, 'slow')],
    ['network', new TypeError('Failed to fetch')],
  ])('%s keeps the item', async (_n, err) => {
    const call = jest.fn().mockRejectedValue(err);
    const { result } = setup(call);
    act(() => result.current.enqueue(make()));
    act(() => result.current.flush());
    await settle();
    expect(result.current.items).toHaveLength(1);
    expect(result.current.notices).toEqual([]);
    expect(stored()).toHaveLength(1);
  });

  it('an urgent child is dropped; others still send, oldest first', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const { result } = setup(call, (id) => id === 'c-urgent');
    const a = make({ childId: 'c1' });
    const b = make({ childId: 'c-urgent' });
    const c = make({ childId: 'c3' });
    act(() => {
      result.current.enqueue(a);
      result.current.enqueue(b);
      result.current.enqueue(c);
    });
    act(() => result.current.flush());
    await settle();
    expect(call).toHaveBeenCalledTimes(2);
    expect(sentBody(call, 0).clientRef).toBe(a.tap.clientRef);
    expect(sentBody(call, 1).clientRef).toBe(c.tap.clientRef);
    expect(result.current.notices.map((x) => x.id)).toEqual([b.id]);
  });

  it('one in flight: a second flush while sending does not start another send', async () => {
    let resolve!: (r: CoordinationResponse) => void;
    const call = jest.fn().mockImplementation(
      () =>
        new Promise<CoordinationResponse>((res) => {
          resolve = res;
        }),
    );
    const { result } = setup(call);
    act(() => {
      result.current.enqueue(make());
      result.current.enqueue(make());
    });
    act(() => result.current.flush());
    await settle();
    act(() => result.current.flush());
    await settle();
    expect(call).toHaveBeenCalledTimes(1);
    await act(async () => resolve(RESP));
    await settle();
    expect(call).toHaveBeenCalledTimes(2); // the second goes after the first finished
    await act(async () => resolve(RESP));
    await settle();
    expect(result.current.items).toEqual([]);
  });

  it('corrupt storage is ignored and cleared', () => {
    localStorage.setItem(KEY, '{nope');
    const { result } = setup(jest.fn());
    expect(result.current.items).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('storage throwing: works in memory and registers beforeunload while items exist', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const add = jest.spyOn(window, 'addEventListener');
    const remove = jest.spyOn(window, 'removeEventListener');
    const { result } = setup(jest.fn());
    expect(add).not.toHaveBeenCalledWith('beforeunload', expect.anything());
    const item = make();
    act(() => result.current.enqueue(item));
    expect(result.current.items).toHaveLength(1);
    expect(add).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    act(() => result.current.cancel(item.id));
    expect(remove).toHaveBeenCalledWith('beforeunload', expect.any(Function));
  });

  it('does not register beforeunload when storage works', () => {
    const add = jest.spyOn(window, 'addEventListener');
    const { result } = setup(jest.fn());
    act(() => result.current.enqueue(make()));
    expect(add).not.toHaveBeenCalledWith('beforeunload', expect.anything());
  });

  describe('outing switch, unmount, cancel, throwing check', () => {
    const pending = () => {
      let resolve!: (r: CoordinationResponse) => void;
      let reject!: (e: unknown) => void;
      const call = jest.fn().mockImplementation(
        () =>
          new Promise<CoordinationResponse>((res, rej) => {
            resolve = res;
            reject = rej;
          }),
      );
      return {
        call,
        resolve: (r: CoordinationResponse) => resolve(r),
        reject: (e: unknown) => reject(e),
      };
    };

    it('an outingId switch mid-send touches neither the new items nor the old key, and sends nothing more', async () => {
      const p = pending();
      const apply = jest.fn();
      const view = renderHook(
        ({ id }) => useOutbox(p.call, id, { apply, isUrgentChild: () => false }),
        {
          initialProps: { id: 'o1' },
        },
      );
      act(() => {
        view.result.current.enqueue(make());
        view.result.current.enqueue(make());
      });
      const oldStored = localStorage.getItem(KEY);
      const other = make({ label: 'other outing item' });
      localStorage.setItem(
        outboxKey('o2'),
        JSON.stringify([
          { ...other, tap: { clientRef: other.tap.clientRef, wall: other.tap.wall } },
        ]),
      );
      act(() => view.result.current.flush());
      await settle();
      expect(p.call).toHaveBeenCalledTimes(1);
      view.rerender({ id: 'o2' });
      expect(view.result.current.items.map((i) => i.label)).toEqual(['other outing item']); // first render
      await act(async () => p.resolve(RESP));
      await settle();
      expect(p.call).toHaveBeenCalledTimes(1);
      expect(apply).not.toHaveBeenCalled();
      expect(localStorage.getItem(KEY)).toBe(oldStored);
      expect(view.result.current.items.map((i) => i.label)).toEqual(['other outing item']);
      // the new outing can flush: sending was released
      act(() => view.result.current.flush());
      await settle();
      expect(p.call).toHaveBeenCalledTimes(2);
      expect(p.call.mock.calls[1]![0]).toContain('/outings/o2/');
    });

    it('unmount mid-send: no apply, no storage write, no further sends', async () => {
      const p = pending();
      const { result, unmount, apply } = setup(p.call);
      act(() => {
        result.current.enqueue(make());
        result.current.enqueue(make());
      });
      const before = localStorage.getItem(KEY);
      act(() => result.current.flush());
      await settle();
      unmount();
      await act(async () => p.resolve(RESP));
      await settle();
      expect(p.call).toHaveBeenCalledTimes(1);
      expect(apply).not.toHaveBeenCalled();
      expect(localStorage.getItem(KEY)).toBe(before);
    });

    it('a throwing isUrgentChild keeps the item and does not reject', async () => {
      const call = jest.fn().mockResolvedValue(RESP);
      const { result } = setup(call, () => {
        throw new Error('boom');
      });
      act(() => result.current.enqueue(make()));
      act(() => result.current.flush());
      await settle();
      expect(call).not.toHaveBeenCalled();
      expect(result.current.items).toHaveLength(1);
      expect(result.current.notices).toEqual([]);
    });

    it('cancelled while in flight: no "Not sent" notice when the send is answered', async () => {
      const p = pending();
      const { result } = setup(p.call);
      const item = make();
      act(() => result.current.enqueue(item));
      act(() => result.current.flush());
      await settle();
      act(() => result.current.cancel(item.id));
      await act(async () => p.reject(new ApiError(409, 'closed', 'question_closed')));
      await settle();
      expect(result.current.notices).toEqual([]);
      expect(result.current.items).toEqual([]);
    });
  });

  it('notice copy has no banned words', () => {
    const texts = [
      TOO_OLD_MESSAGE,
      URGENT_MESSAGE,
      ...['question_closed', 'group_closed', 'not_with_child', undefined].map(answeredMessage),
    ];
    for (const t of texts) expect(t).not.toMatch(BANNED_COPY);
  });
});

describe('useOutbox update_reply', () => {
  const upd = (over: Partial<OutboxItem> = {}) =>
    make({
      kind: 'update_reply',
      childId: null,
      updateId: 'u1',
      body: { kind: 'in', note: 'Yes' },
      ...over,
    });

  it('resends to the update replies route with the same clientRef', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const { result, apply } = setup(call);
    const it1 = upd();
    act(() => result.current.enqueue(it1));
    act(() => result.current.flush());
    await settle();
    expect(call.mock.calls[0]![0]).toBe('/outings/o1/coordination/updates/u1/replies');
    expect(sentBody(call, 0)).toMatchObject({
      kind: 'in',
      note: 'Yes',
      clientRef: it1.tap.clientRef,
    });
    expect(apply).toHaveBeenCalledWith(RESP);
    expect(result.current.items).toEqual([]);
  });

  it('never asks isUrgentChild for it', async () => {
    const call = jest.fn().mockResolvedValue(RESP);
    const urgent = jest.fn(() => true);
    const { result } = setup(call, urgent);
    act(() => result.current.enqueue(upd()));
    act(() => result.current.flush());
    await settle();
    expect(urgent).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('drops on 409 update_closed with the replaced-or-closed notice', async () => {
    const call = jest.fn().mockRejectedValue(new ApiError(409, 'x', 'update_closed'));
    const { result } = setup(call);
    act(() => result.current.enqueue(upd()));
    act(() => result.current.flush());
    await settle();
    expect(result.current.items).toEqual([]);
    expect(result.current.notices[0]!.message).toBe(
      'Not sent: that update was replaced or closed.',
    );
    expect(result.current.notices[0]!.reason).toBe('answered');
  });

  it('keeps it after a network failure', async () => {
    const call = jest.fn().mockRejectedValue(new TypeError('offline'));
    const { result } = setup(call);
    act(() => result.current.enqueue(upd()));
    act(() => result.current.flush());
    await settle();
    expect(result.current.items).toHaveLength(1);
  });

  it('drops one that is more than 30 minutes old', async () => {
    const call = jest.fn();
    const { result } = setup(call);
    const old = upd();
    old.tap = { ...old.tap, at: old.tap.at - 31 * 60_000, wall: old.tap.wall - 31 * 60_000 };
    act(() => result.current.enqueue(old));
    act(() => result.current.flush());
    await settle();
    expect(call).not.toHaveBeenCalled();
    expect(result.current.notices[0]!.reason).toBe('too_old');
  });
});
