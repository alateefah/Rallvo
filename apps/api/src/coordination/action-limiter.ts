import { Injectable } from '@nestjs/common';
import { ACTION_LIMIT, ACTION_WINDOW_MS } from './coordination.constants';

/**
 * At most 30 coordination writes per participant per minute, in memory per API instance. The key
 * is `<outingId>:<participantId>`. Refused attempts are not counted.
 */
@Injectable()
export class ActionLimiter {
  private readonly uses = new Map<string, number[]>();

  tryConsume(key: string, now: Date): boolean {
    const at = now.getTime();
    const recent = (this.uses.get(key) ?? []).filter((t) => at - t < ACTION_WINDOW_MS);
    if (recent.length >= ACTION_LIMIT) {
      this.uses.set(key, recent);
      return false;
    }
    recent.push(at);
    this.uses.set(key, recent);
    return true;
  }
}
