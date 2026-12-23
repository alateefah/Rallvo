'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from './api';

export interface Organizer {
  id: string;
  name: string;
  email: string;
}

/** The signed-in organizer, or null when signed out (or the request failed). */
export function useMe(): { organizer: Organizer | null; loading: boolean } {
  const [state, setState] = useState<{ organizer: Organizer | null; loading: boolean }>({
    organizer: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ organizer: Organizer }>('/auth/me')
      .then((data) => !cancelled && setState({ organizer: data.organizer, loading: false }))
      .catch(() => !cancelled && setState({ organizer: null, loading: false }));
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
