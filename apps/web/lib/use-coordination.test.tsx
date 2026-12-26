import { act, renderHook } from '@testing-library/react';
import type { CoordinationResponse } from '@rallvo/shared';
import { ApiError } from './api';
import { useCoordination } from './use-coordination';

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
