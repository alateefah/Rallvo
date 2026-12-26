'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoordinationResponse } from '@rallvo/shared';
import { ApiError } from './api';
import {
  isAnsweredError,
  postReply,
  postReport,
  postUpdateReply,
  type ApiCall,
} from './coordination-api';
import {
  answeredMessage,
  decodeOutbox,
  encodeOutbox,
  nextAction,
  outboxKey,
  TOO_OLD_MESSAGE,
  URGENT_MESSAGE,
  type OutboxItem,
  type OutboxNotice,
} from './outbox';

export interface UseOutbox {
  items: OutboxItem[];
  notices: OutboxNotice[];
  enqueue(item: OutboxItem): void;
  cancel(id: string): void;
  /**
   * Send the waiting items, oldest first, one at a time. Call it only from a successful read
   * (`useCoordination().onRead`), never from the `online` event or while disconnected, so
   * `isUrgentChild` is answered from fresh data.
   */
  flush(): void;
  dismissNotice(id: string): void;
}

interface Options {
  apply: (r: CoordinationResponse) => void;
  isUrgentChild: (childId: string) => boolean;
}

/** `retryAfterSeconds` when the 429 body carried one (ApiError does not expose it today). */
function retryAfterMs(e: unknown): number | null {
  const s = (e as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof s === 'number' && Number.isFinite(s) && s > 0 ? s * 1000 : null;
}

function load(outingId: string): { items: OutboxItem[]; storageOk: boolean } {
  try {
    const raw = localStorage.getItem(outboxKey(outingId));
    const items = decodeOutbox(raw);
    if (raw !== null && (items === null || items.length === 0)) {
      localStorage.removeItem(outboxKey(outingId));
    }
    return { items: items ?? [], storageOk: true };
  } catch {
    return { items: [], storageOk: false };
  }
}

/**
 * The waiting list for ordinary taps (reports and replies that failed without an answer),
 * saved per outing in localStorage so a reload does not lose it. Urgent actions never go here.
 */
export function useOutbox(call: ApiCall, outingId: string, options: Options): UseOutbox {
  const callRef = useRef(call);
  callRef.current = call;
  const optsRef = useRef(options);
  optsRef.current = options;

  const itemsRef = useRef<OutboxItem[]>([]);
  const storageOk = useRef(true);
  const loadedFor = useRef<string | null>(null);
  const sending = useRef(false);
  const retryAt = useRef(0);
  const alive = useRef(true);
  const gen = useRef(0);
  const [items, setItems] = useState<OutboxItem[]>(() => {
    const loaded = load(outingId);
    itemsRef.current = loaded.items;
    storageOk.current = loaded.storageOk;
    loadedFor.current = outingId;
    return loaded.items;
  });
  const [notices, setNotices] = useState<OutboxNotice[]>([]);

  // A different outing: switch lists during this render so the first render already shows it, and
  // retire any send still in flight for the old one (it must not write, apply or send again).
  let shownItems = items;
  if (loadedFor.current !== outingId) {
    const loaded = load(outingId);
    loadedFor.current = outingId;
    itemsRef.current = loaded.items;
    storageOk.current = loaded.storageOk;
    retryAt.current = 0;
    gen.current += 1;
    sending.current = false;
    shownItems = loaded.items;
    setItems(loaded.items);
    setNotices([]);
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      gen.current += 1; // an unmounted page sends nothing more
    };
  }, []);

  const commit = useCallback(
    (next: OutboxItem[]) => {
      itemsRef.current = next;
      try {
        if (next.length === 0) localStorage.removeItem(outboxKey(outingId));
        else localStorage.setItem(outboxKey(outingId), encodeOutbox(next));
      } catch {
        storageOk.current = false;
      }
      setItems(next);
    },
    [outingId],
  );

  const notice = useCallback(
    (item: OutboxItem, reason: OutboxNotice['reason'], message: string) => {
      if (alive.current) {
        setNotices((n) => [...n, { id: item.id, label: item.label, reason, message }]);
      }
    },
    [],
  );

  const remove = useCallback(
    (id: string) => commit(itemsRef.current.filter((i) => i.id !== id)),
    [commit],
  );

  const flush = useCallback(() => {
    if (sending.current) return;
    sending.current = true;
    const mine = gen.current;
    const stale = () => gen.current !== mine;
    void (async () => {
      try {
        for (;;) {
          if (Date.now() < retryAt.current) return;
          const item = itemsRef.current[0];
          if (!item) return;
          let action;
          try {
            const childId = item.childId;
            action = nextAction(item, childId !== null && optsRef.current.isUrgentChild(childId));
          } catch {
            return; // could not tell: keep the item for the next read
          }
          if (action === 'drop_urgent') {
            remove(item.id);
            notice(item, 'urgent', URGENT_MESSAGE);
            continue;
          }
          if (action === 'drop_too_old') {
            remove(item.id);
            notice(item, 'too_old', TOO_OLD_MESSAGE);
            continue;
          }
          try {
            const response =
              item.kind === 'report'
                ? await postReport(
                    callRef.current,
                    outingId,
                    item.body as Parameters<typeof postReport>[2],
                    item.tap,
                  )
                : item.kind === 'update_reply'
                  ? await postUpdateReply(
                      callRef.current,
                      outingId,
                      item.updateId ?? '',
                      item.body as Parameters<typeof postUpdateReply>[3],
                      item.tap,
                    )
                  : await postReply(
                      callRef.current,
                      outingId,
                      item.questionId ?? '',
                      item.body as Parameters<typeof postReply>[3],
                      item.tap,
                    );
            if (stale()) return;
            remove(item.id);
            optsRef.current.apply(response);
          } catch (e) {
            if (stale()) return;
            if (e instanceof ApiError && e.status === 429) {
              retryAt.current = Date.now() + (retryAfterMs(e) ?? 0);
              return;
            }
            if (isAnsweredError(e)) {
              const cancelled = !itemsRef.current.some((i) => i.id === item.id);
              remove(item.id);
              if (!cancelled) notice(item, 'answered', answeredMessage(e.code));
              continue;
            }
            return; // network, timeout, 408 or 5xx: keep it for the next read
          }
        }
      } finally {
        if (!stale()) sending.current = false;
      }
    })();
  }, [outingId, remove, notice]);

  const enqueue = useCallback((item: OutboxItem) => commit([...itemsRef.current, item]), [commit]);
  const cancel = useCallback((id: string) => remove(id), [remove]);
  const dismissNotice = useCallback(
    (id: string) => setNotices((n) => n.filter((x) => x.id !== id)),
    [],
  );

  const unsaved = shownItems.length > 0 && !storageOk.current;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  return { items: shownItems, notices, enqueue, cancel, flush, dismissNotice };
}
