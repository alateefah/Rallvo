import { act, renderHook } from '@testing-library/react';
import type { ActivityEntry, CoordinationResponse } from '@rallvo/shared';
import { ApiError } from './api';
import { useActivity, useCoordination } from './use-coordination';

const T0 = Date.parse('2026-12-25T10:00:00.000Z');

function resp(over: Partial<CoordinationResponse> & { tag?: string } = {}): CoordinationResponse {
  const { tag, ...rest } = over;
  return {
    serverNow: new Date(Date.now()).toISOString(),
    open: true,
    closedReason: null,
    viewer: { participantId: tag ?? 'p', displayName: 'P', canCancelAny: false },
    participants: [],
    children: [],
    questions: [],
    alertsEnabled: false,
    alerts: [],
    update: null,
    people: [],
    activity: [],
    activityCursor: null,
    ...rest,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(T0);
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});
afterEach(() => jest.useRealTimers());

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

describe('useCoordination', () => {
  it('loads at once and polls every 5 s', async () => {
    const call = jest.fn().mockResolvedValue(resp({ tag: 'a' }));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    expect(call).toHaveBeenCalledTimes(1);
    expect(result.current.data?.viewer.participantId).toBe('a');
    expect(result.current.connected).toBe(true);
    expect(result.current.lastUpdated).not.toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('skips a tick while a read is in flight', async () => {
    const d = deferred<CoordinationResponse>();
    const call = jest.fn().mockReturnValue(d.promise);
    renderHook(() => useCoordination(call, 'o1'));
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(9000); // under the 10 s request timeout
    });
    expect(call).toHaveBeenCalledTimes(1);
    await act(async () => {
      d.resolve(resp());
    });
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('drops a read sent before the last applied write', async () => {
    const first = deferred<CoordinationResponse>();
    const call = jest
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(resp({ tag: 'later' }));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    act(() => result.current.apply(resp({ tag: 'write' })));
    await act(async () => {
      first.resolve(resp({ tag: 'stale-read' }));
    });
    expect(result.current.data?.viewer.participantId).toBe('write');
    // A read sent after the write is applied normally.
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.data?.viewer.participantId).toBe('later');
  });

  it('a write response is always applied', async () => {
    const call = jest.fn().mockResolvedValue(resp({ tag: 'read' }));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    act(() => result.current.apply(resp({ tag: 'w1' })));
    act(() => result.current.apply(resp({ tag: 'w2' })));
    expect(result.current.data?.viewer.participantId).toBe('w2');
  });

  it('a read that never settles times out after 10 s: disconnected, and polling reads again', async () => {
    const call = jest
      .fn()
      .mockResolvedValueOnce(resp())
      .mockImplementationOnce(() => new Promise<never>(() => undefined))
      .mockResolvedValue(resp({ tag: 'back' }));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(5000); // the hanging read starts
    });
    expect(call).toHaveBeenCalledTimes(2);
    expect(result.current.connected).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(10_000); // it times out
    });
    expect(result.current.connected).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(call).toHaveBeenCalledTimes(3);
    expect(result.current.connected).toBe(true);
    expect(result.current.data?.viewer.participantId).toBe('back');
  });

  it.each([
    [409, 'group_closed'],
    [403, 'not_a_member'],
  ])('a read answered %i %s marks the board closed, not offline', async (status, code) => {
    const call = jest
      .fn()
      .mockResolvedValueOnce(resp())
      .mockRejectedValue(new ApiError(status, 'closed', code));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    expect(result.current.closed).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.closed).toBe(true);
    expect(result.current.connected).toBe(true);
  });

  it('other read errors are not closed', async () => {
    const call = jest
      .fn()
      .mockResolvedValueOnce(resp())
      .mockRejectedValue(new ApiError(409, 'other', 'question_closed'));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.closed).toBe(false);
  });

  it('connected false after a failed read and true after the next', async () => {
    const call = jest
      .fn()
      .mockResolvedValueOnce(resp())
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(resp({ tag: 'back' }));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    expect(result.current.connected).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.connected).toBe(false);
    expect(result.current.data).not.toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(result.current.connected).toBe(true);
    expect(result.current.data?.viewer.participantId).toBe('back');
  });

  it('now ticks every second while disconnected', async () => {
    const call = jest.fn().mockResolvedValueOnce(resp()).mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    const start = result.current.now;
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(result.current.now - start).toBe(1000);
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(result.current.now - start).toBe(2000);
  });

  it('device clock 1 h off shows the same ages', async () => {
    // The server says it is T0 while the phone's clock is an hour fast.
    jest.setSystemTime(T0 + 3_600_000);
    const call = jest.fn().mockResolvedValue(resp({ serverNow: new Date(T0).toISOString() }));
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    expect(result.current.now).toBe(T0);
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(result.current.now).toBe(T0 + 2000);
  });

  it('refresh reads again', async () => {
    const call = jest.fn().mockResolvedValue(resp());
    const { result } = renderHook(() => useCoordination(call, 'o1'));
    await flush();
    act(() => result.current.refresh());
    await flush();
    expect(call).toHaveBeenCalledTimes(2);
  });

  describe('alert cadence', () => {
    const open = [{ status: 'open' }] as unknown as CoordinationResponse['alerts'];
    const closedAlert = [{ status: 'mistaken' }] as unknown as CoordinationResponse['alerts'];

    it('polls every 2 s while an alert is open', async () => {
      const call = jest.fn().mockResolvedValue(resp({ alerts: open }));
      renderHook(() => useCoordination(call, 'o1'));
      await flush();
      expect(call).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(call).toHaveBeenCalledTimes(2);
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(call).toHaveBeenCalledTimes(3);
    });

    it('polls every 5 s with no open alert, and goes back to 5 s once closed', async () => {
      const call = jest
        .fn()
        .mockResolvedValueOnce(resp({ alerts: open }))
        .mockResolvedValue(resp({ alerts: closedAlert }));
      renderHook(() => useCoordination(call, 'o1'));
      await flush();
      await act(async () => {
        jest.advanceTimersByTime(2000); // reads the closed state
      });
      expect(call).toHaveBeenCalledTimes(2);
      await act(async () => {
        jest.advanceTimersByTime(4000);
      });
      expect(call).toHaveBeenCalledTimes(2);
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(call).toHaveBeenCalledTimes(3);
    });
  });

  describe('offline and online', () => {
    const setOnLine = (value: boolean) =>
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
    afterEach(() => setOnLine(true));

    it('starts offline when the browser says so', async () => {
      setOnLine(false);
      const call = jest.fn().mockResolvedValue(resp());
      const { result } = renderHook(() => useCoordination(call, 'o1'));
      await flush();
      expect(result.current.offline).toBe(true);
    });

    it('offline event: offline true, connected false; online event reads at once', async () => {
      const call = jest.fn().mockResolvedValue(resp());
      const { result } = renderHook(() => useCoordination(call, 'o1'));
      await flush();
      expect(result.current.offline).toBe(false);
      act(() => {
        window.dispatchEvent(new Event('offline'));
      });
      expect(result.current.offline).toBe(true);
      expect(result.current.connected).toBe(false);
      expect(call).toHaveBeenCalledTimes(1);
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      expect(result.current.offline).toBe(false);
      expect(call).toHaveBeenCalledTimes(2);
      await flush();
      expect(result.current.connected).toBe(true);
    });

    it('removes its listeners on unmount', async () => {
      const call = jest.fn().mockResolvedValue(resp());
      const { unmount } = renderHook(() => useCoordination(call, 'o1'));
      await flush();
      unmount();
      window.dispatchEvent(new Event('online'));
      expect(call).toHaveBeenCalledTimes(1);
    });
  });

  describe('onRead', () => {
    it('runs after each successful read, not after a failed one, until unsubscribed', async () => {
      const call = jest
        .fn()
        .mockResolvedValueOnce(resp({ tag: 'a' }))
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(resp({ tag: 'b' }));
      const { result } = renderHook(() => useCoordination(call, 'o1'));
      const seen: string[] = [];
      let off!: () => void;
      act(() => {
        off = result.current.onRead((r) => seen.push(r.viewer.participantId));
      });
      await flush();
      expect(seen).toEqual(['a']);
      await act(async () => {
        jest.advanceTimersByTime(5000); // fails
      });
      expect(seen).toEqual(['a']);
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(seen).toEqual(['a', 'b']);
      off();
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(seen).toEqual(['a', 'b']);
    });

    it('does not run for a read dropped as older than a write', async () => {
      const first = deferred<CoordinationResponse>();
      const call = jest
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockResolvedValue(resp({ tag: 'later' }));
      const { result } = renderHook(() => useCoordination(call, 'o1'));
      const seen: string[] = [];
      act(() => {
        result.current.onRead((r) => seen.push(r.viewer.participantId));
      });
      await flush();
      act(() => result.current.apply(resp({ tag: 'write' })));
      await act(async () => {
        first.resolve(resp({ tag: 'stale-read' }));
      });
      expect(seen).toEqual([]);
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(seen).toEqual(['later']);
    });

    it('a throwing listener does not disconnect the board or skip later listeners', async () => {
      const call = jest.fn().mockResolvedValue(resp({ tag: 'a' }));
      const { result } = renderHook(() => useCoordination(call, 'o1'));
      const seen: string[] = [];
      act(() => {
        result.current.onRead(() => {
          throw new Error('boom');
        });
        result.current.onRead((r) => seen.push(r.viewer.participantId));
      });
      await flush();
      expect(seen).toEqual(['a']);
      expect(result.current.connected).toBe(true);
    });
  });
});

describe('useActivity', () => {
  const ent = (id: string): ActivityEntry =>
    ({
      id,
      at: '2026-12-25T10:00:00.000Z',
      tappedAt: null,
      late: false,
      by: null,
      kind: 'update_closed',
    }) as ActivityEntry;
  const ids = (l: ActivityEntry[]) => l.map((v) => v.id);

  it('merges pages by id (poll page replaces the newest, older pages kept, duplicates once)', async () => {
    const fetchPage = jest.fn().mockResolvedValue({ entries: [ent('d'), ent('c')], cursor: null });
    const { result, rerender } = renderHook(
      ({ entries, cursor }) => useActivity(entries, cursor, fetchPage),
      { initialProps: { entries: [ent('a'), ent('b'), ent('c')], cursor: 'k1' as string | null } },
    );
    expect(ids(result.current.entries)).toEqual(['a', 'b', 'c']);
    expect(result.current.cursor).toBe('k1');
    await act(async () => {
      await result.current.loadMore();
    });
    expect(fetchPage).toHaveBeenCalledWith('k1');
    expect(ids(result.current.entries)).toEqual(['a', 'b', 'c', 'd']);
    expect(result.current.cursor).toBeNull();
    // A later poll: a new entry on top; c has aged out of the poll window but is kept.
    rerender({ entries: [ent('z'), ent('a'), ent('b')], cursor: 'k2' });
    expect(ids(result.current.entries)).toEqual(['z', 'a', 'b', 'c', 'd']);
    expect(result.current.cursor).toBeNull(); // own tail cursor wins once older pages are loaded
  });

  it('follows the poll cursor until older pages are loaded', () => {
    const { result, rerender } = renderHook(
      ({ entries, cursor }) => useActivity(entries, cursor, jest.fn()),
      { initialProps: { entries: [ent('a')], cursor: null as string | null } },
    );
    expect(result.current.cursor).toBeNull();
    rerender({ entries: [ent('a'), ent('b')], cursor: 'k9' });
    expect(result.current.cursor).toBe('k9');
  });

  it('keeps the list and reports an error when a page fails', async () => {
    const fetchPage = jest.fn().mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useActivity([ent('a')], 'k1', fetchPage));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(ids(result.current.entries)).toEqual(['a']);
    expect(result.current.cursor).toBe('k1');
    expect(result.current.error).toBe(true);
  });

  it('reset() releases the older pages and goes back to the poll cursor', async () => {
    const fetchPage = jest.fn().mockResolvedValue({ entries: [ent('d')], cursor: null });
    const { result } = renderHook(() => useActivity([ent('a'), ent('b')], 'k1', fetchPage));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(ids(result.current.entries)).toEqual(['a', 'b', 'd']);
    act(() => result.current.reset());
    expect(ids(result.current.entries)).toEqual(['a', 'b']);
    expect(result.current.cursor).toBe('k1');
  });

  it('drops the kept pages when a new first page does not overlap them', async () => {
    const fetchPage = jest.fn().mockResolvedValue({ entries: [ent('d')], cursor: null });
    const { result, rerender } = renderHook(
      ({ entries, cursor }) => useActivity(entries, cursor, fetchPage),
      { initialProps: { entries: [ent('a'), ent('b')], cursor: 'k1' as string | null } },
    );
    await act(async () => {
      await result.current.loadMore();
    });
    // More than a page arrived between polls: the new page no longer reaches the old one.
    rerender({ entries: [ent('x'), ent('y')], cursor: 'k2' });
    expect(ids(result.current.entries)).toEqual(['x', 'y']);
    expect(result.current.cursor).toBe('k2');
  });
});
