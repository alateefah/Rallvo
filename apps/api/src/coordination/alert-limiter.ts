import { Injectable } from '@nestjs/common';
import { ALERT_ACTION_LIMIT, ALERT_ACTION_WINDOW_MS } from './coordination.constants';

/**
 * At most 20 alert writes per participant per minute, in memory per API instance, separate from
 * the Phase 3 ActionLimiter so a backlog of ordinary writes never blocks an urgent one. The key is
 * `<outingId>:<participantId>`. Refused attempts are not counted.
 */
@Injectable()
export class AlertLimiter {
  private readonly uses = new Map<string, number[]>();

  tryConsume(key: string, now: Date): boolean {
    const at = now.getTime();
    const recent = (this.uses.get(key) ?? []).filter((t) => at - t < ALERT_ACTION_WINDOW_MS);
    if (recent.length >= ALERT_ACTION_LIMIT) {
      this.uses.set(key, recent);
      return false;
    }
    recent.push(at);
    this.uses.set(key, recent);
    return true;
  }
}
