import { Injectable } from '@nestjs/common';
import { RECEIPT_LIMIT, RECEIPT_WINDOW_MS } from './coordination.constants';

/**
 * At most 600 device receipts a minute per API instance, in memory. Not per IP: receipts arrive
 * through the website's server, so every phone would share one address. Refused attempts are not
 * counted.
 */
@Injectable()
export class ReceiptLimiter {
  private uses: number[] = [];

  tryConsume(now: Date): boolean {
    const at = now.getTime();
    this.uses = this.uses.filter((t) => at - t < RECEIPT_WINDOW_MS);
    if (this.uses.length >= RECEIPT_LIMIT) return false;
    this.uses.push(at);
    return true;
  }
}
