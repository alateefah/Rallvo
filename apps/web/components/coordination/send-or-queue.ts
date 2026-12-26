import type { CoordinationResponse } from '@rallvo/shared';
import { isAnsweredError } from '@/lib/coordination-api';
import type { OutboxItem } from '@/lib/outbox';
import type { CoordinationCtx } from './coordination-context';

/**
 * Sends an ordinary report or reply. If it fails without an answer (network, timeout, 408, 5xx)
 * it goes on the waiting list with the same tap and this resolves to `null`. An answered error
 * (4xx) is thrown, as is any failure of an urgent write (about a child with an open alert,
 * including one that opened while this was in flight): those are never queued.
 */
export async function sendOrQueue(
  ctx: CoordinationCtx,
  urgent: boolean,
  item: OutboxItem,
  send: () => Promise<CoordinationResponse>,
): Promise<CoordinationResponse | null> {
  try {
    return await send();
  } catch (e) {
    // An alert may have opened for this child while the send was in flight: ask again now.
    if (
      urgent ||
      isAnsweredError(e) ||
      (item.childId !== null && ctx.hasOpenAlertNow(item.childId))
    )
      throw e;
    ctx.enqueue(item);
    return null;
  }
}
