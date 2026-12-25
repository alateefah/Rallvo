'use client';

import { useEffect, useRef } from 'react';

/**
 * Calls `fn` every `intervalMs` while the tab is visible, and once when it becomes visible
 * again. Nothing runs while the tab is hidden.
 */
export function usePolling(fn: () => void, intervalMs: number) {
  const latest = useRef(fn);
  latest.current = fn;

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') latest.current();
    };
    const timer = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs]);
}
