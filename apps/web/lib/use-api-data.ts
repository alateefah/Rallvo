'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api';
import { useAuthedApi } from './use-authed-api';

/**
 * Loads `path` from the API. A 401 sends the visitor to /sign-in. `reload` fetches again
 * without clearing what is already shown.
 */
export function useApiData<T>(path: string) {
  const call = useAuthedApi();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      try {
        const result = await call<T>(path);
        if (isCancelled()) return;
        setData(result);
        setError(null);
      } catch (e) {
        if (isCancelled()) return;
        // The session is gone and useAuthedApi is already sending the visitor to /sign-in.
        if (e instanceof ApiError && e.status === 401) return;
        setError(e);
      }
      if (!isCancelled()) setLoading(false);
    },
    [path, call],
  );

  useEffect(() => {
    let cancelled = false;
    load(() => cancelled).then(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [load]);

  const reload = useCallback(() => load(), [load]);
  return { data, error, loading: loading && !error, reload };
}
