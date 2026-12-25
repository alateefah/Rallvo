import { renderHook } from '@testing-library/react';
import { usePolling } from './use-polling';

let visibility: DocumentVisibilityState = 'visible';
beforeEach(() => {
  jest.useFakeTimers();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});
afterEach(() => jest.useRealTimers());

describe('usePolling', () => {
  it('calls fn every interval while the tab is visible', () => {
    const fn = jest.fn();
    renderHook(() => usePolling(fn, 10_000));
    jest.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(20_000);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('skips while hidden and calls once on becoming visible', () => {
    const fn = jest.fn();
    renderHook(() => usePolling(fn, 10_000));
    visibility = 'hidden';
    jest.advanceTimersByTime(30_000);
    expect(fn).not.toHaveBeenCalled();
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stops after unmount and uses the latest fn', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender, unmount } = renderHook(({ fn }) => usePolling(fn, 1000), {
      initialProps: { fn: first },
    });
    rerender({ fn: second });
    jest.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    unmount();
    jest.advanceTimersByTime(5000);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
