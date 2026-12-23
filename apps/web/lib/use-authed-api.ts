'use client';

import { useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, apiFetch } from './api';

/**
 * `apiFetch` for signed-in screens. A 401 (session expired) sends the visitor to /sign-in,
 * in this one place, for every read and write. The error is still thrown so callers stop.
 */
export function useAuthedApi() {
  const router = useRouter();
  // Held in a ref so a new router object never changes the returned function.
  const routerRef = useRef(router);
  routerRef.current = router;

  return useCallback(async <T>(path: string, init?: RequestInit): Promise<T> => {
    try {
      return await apiFetch<T>(path, init);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        routerRef.current.replace('/sign-in');
      }
      throw error;
    }
  }, []);
}
