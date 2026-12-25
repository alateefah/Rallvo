import { Injectable } from '@nestjs/common';
import { TEST_LIMIT, TEST_WINDOW_MS } from './notifications.constants';

/**
 * At most 5 test sends per person per 15 minutes, in memory per API instance (like the 2a
 * throttles). The key is the person, not the subscription, so replacing a subscription does not
 * reset it. Refused attempts are not counted.
 */
@Injectable()
export class TestLimiter {
  private readonly uses = new Map<string, number[]>();

  tryConsume(key: string, now: Date): boolean {
    const at = now.getTime();
    const recent = (this.uses.get(key) ?? []).filter((t) => at - t < TEST_WINDOW_MS);
    if (recent.length >= TEST_LIMIT) {
      this.uses.set(key, recent);
      return false;
    }
    recent.push(at);
    this.uses.set(key, recent);
    return true;
  }
}
