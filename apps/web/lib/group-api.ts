import { useCallback, useState } from 'react';
import type { GroupResponse } from '@rallvo/shared';
import { groupErrorMessage } from './outing-errors';

/**
 * A function that calls the API and returns the parsed body. The organizer page passes
 * `useAuthedApi()`; the guest pages pass plain `apiFetch`.
 */
export type ApiCall = <T>(path: string, init?: RequestInit) => Promise<T>;

export interface GroupViewProps {
  outingId: string;
  group: GroupResponse;
  call: ApiCall;
  onChanged: (group: GroupResponse) => void;
}

/**
 * Runs one group write at a time for a component. `run` resolves true on success (the fresh
 * group has been handed to `onChanged`) and false on failure (`error` holds a plain message).
 */
export function useGroupAction(
  outingId: string,
  call: ApiCall,
  onChanged: (group: GroupResponse) => void,
) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (path: string, method: string, body?: unknown): Promise<boolean> => {
      setPending(true);
      setError(null);
      try {
        const init: RequestInit = { method };
        if (body !== undefined) init.body = JSON.stringify(body);
        const fresh = await call<GroupResponse>(`/outings/${outingId}${path}`, init);
        onChanged(fresh);
        return true;
      } catch (e) {
        setError(groupErrorMessage(e));
        return false;
      } finally {
        setPending(false);
      }
    },
    [outingId, call, onChanged],
  );

  return { run, pending, error, setError };
}
