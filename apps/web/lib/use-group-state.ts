'use client';

import { useCallback, useRef, useState } from 'react';
import type { GroupResponse } from '@rallvo/shared';
import { ApiError } from './api';

/**
 * Holds the latest group for a screen that both polls and writes. A poll that started before a
 * write finished is dropped when it answers, so it can never put older data back on screen.
 * `load` fetches (use it for the first load and for polling); `onChanged` takes the fresh group
 * a write returned.
 */
export function useGroupState<T = GroupResponse>(fetchGroup: () => Promise<T>) {
  const [group, setGroup] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const writes = useRef(0);

  const onChanged = useCallback((fresh: T) => {
    writes.current += 1;
    setGroup(fresh);
  }, []);

  const load = useCallback(async () => {
    const startedAt = writes.current;
    try {
      const latest = await fetchGroup();
      if (startedAt === writes.current) setGroup(latest);
      setFailed(false);
    } catch (e) {
      // useAuthedApi is already sending a signed-out organizer to /sign-in.
      if (e instanceof ApiError && e.status === 401) return;
      setFailed(true);
    }
  }, [fetchGroup]);

  return { group, failed, load, onChanged };
}
