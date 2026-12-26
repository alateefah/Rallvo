'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoordinationResponse } from '@rallvo/shared';
import { ApiError } from './api';
import { getCoordination, type ApiCall } from './coordination-api';
import { usePolling } from './use-polling';

const POLL_MS = 5000;
const TICK_MS = 1000;

/** A read answered like this means the board is closed to this person, not that we are offline. */
const isClosedAnswer = (e: unknown) =>
  e instanceof ApiError &&
  ((e.status === 409 && e.code === 'group_closed') ||
    (e.status === 403 && e.code === 'not_a_member'));

export interface UseCoordination {
  data: CoordinationResponse | null;
  /** False after a failed read (data is kept); true again after the next success. */
  connected: boolean;
  /**
   * True once a read was answered 409 group_closed or 403 not_a_member (the outing ended, or
   * this guest was removed): treat the board as closed. False again after a successful read.
   */
  closed: boolean;
  /** Server time of the last applied response, or null before the first. */
  lastUpdated: number | null;
  /** Server time in ms, ticking every second: `Date.now() + offset`. */
  now: number;
  /** Apply a write's response at once. */
  apply(r: CoordinationResponse): void;
  refresh(): void;
}

/**
 * The coordination state, refreshed every 5 s. Order is decided without trusting clocks:
 * a read is dropped if a write response was applied after it was sent, and a write response
 * is always applied. `now` is server time (offset taken from each response), so a wrong
 * phone clock changes no age.
 */
export function useCoordination(call: ApiCall, outingId: string): UseCoordination {
  const [data, setData] = useState<CoordinationResponse | null>(null);
  const [connected, setConnected] = useState(true);
  const [closed, setClosed] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const offset = useRef(0);
  const writes = useRef(0);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const callRef = useRef(call);
  callRef.current = call;

  const accept = useCallback((r: CoordinationResponse) => {
    offset.current = Date.parse(r.serverNow) - Date.now();
    const serverNow = Date.now() + offset.current;
    setData(r);
    setLastUpdated(serverNow);
    setNow(serverNow);
  }, []);

  const read = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    const sentAfterWrites = writes.current;
    getCoordination(callRef.current, outingId)
      .then((r) => {
        if (!alive.current) return;
        setConnected(true);
        setClosed(false);
        if (writes.current === sentAfterWrites) accept(r);
      })
      .catch((e: unknown) => {
        if (!alive.current) return;
        if (isClosedAnswer(e)) {
          setConnected(true);
          setClosed(true);
        } else {
          setConnected(false);
        }
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [outingId, accept]);

  const apply = useCallback(
    (r: CoordinationResponse) => {
      writes.current += 1;
      accept(r);
    },
    [accept],
  );

  useEffect(() => {
    alive.current = true;
    inFlight.current = false;
    read();
    return () => {
      alive.current = false;
    };
  }, [read]);

  usePolling(read, POLL_MS);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + offset.current), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return { data, connected, closed, lastUpdated, now, apply, refresh: read };
}
