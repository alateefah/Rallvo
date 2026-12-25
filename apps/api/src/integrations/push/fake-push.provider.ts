import { Injectable } from '@nestjs/common';
import type { PushResult } from './dto/push-result.dto';
import type { PushTarget } from './dto/push-target.dto';
import { FAKE_VAPID_PUBLIC_KEY } from './push.constants';
import type { PushProvider } from './push-provider';

/** In-memory provider for tests and local runs. It makes no network call and never logs. */
@Injectable()
export class FakePushProvider implements PushProvider {
  readonly sent: { target: PushTarget; payload: string }[] = [];
  private queued: PushResult[] = [];

  /** The next send returns `r` (queued results are used in order, once each). */
  nextResult(r: PushResult): void {
    this.queued.push(r);
  }

  async send(target: PushTarget, payload: string): Promise<PushResult> {
    this.sent.push({ target, payload });
    return this.queued.shift() ?? { kind: 'sent' };
  }

  publicKey(): string {
    return FAKE_VAPID_PUBLIC_KEY;
  }
}
