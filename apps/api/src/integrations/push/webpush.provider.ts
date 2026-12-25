import { Injectable } from '@nestjs/common';
import * as webpush from 'web-push';
import type { PushResult } from './dto/push-result.dto';
import type { PushTarget } from './dto/push-target.dto';
import type { WebPushOptions } from './dto/webpush-options.dto';
import { PUSH_TIMEOUT_MS, PUSH_TTL_SECONDS } from './push.constants';
import type { PushProvider } from './push-provider';

const statusOf = (err: unknown): number | null => {
  const code = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof code === 'number' ? code : null;
};

const toResult = (statusCode: number | null): PushResult => {
  if (statusCode === 200 || statusCode === 201 || statusCode === 202) return { kind: 'sent' };
  // 401/403: the push service rejected our VAPID key, so the subscription was made with another key.
  if ([401, 403, 404, 410].includes(statusCode ?? 0)) return { kind: 'gone' };
  return { kind: 'failed', statusCode };
};

/** Sends through the browser push service. It never logs the endpoint, keys or payload. */
@Injectable()
export class WebPushProvider implements PushProvider {
  constructor(private readonly options: WebPushOptions) {}

  async send(target: PushTarget, payload: string): Promise<PushResult> {
    try {
      const res = await webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        payload,
        {
          vapidDetails: {
            subject: this.options.subject,
            publicKey: this.options.publicKey,
            privateKey: this.options.privateKey,
          },
          TTL: PUSH_TTL_SECONDS,
          urgency: 'high',
          contentEncoding: 'aes128gcm',
          timeout: PUSH_TIMEOUT_MS,
        },
      );
      return toResult(res.statusCode);
    } catch (err) {
      return toResult(statusOf(err));
    }
  }

  publicKey(): string {
    return this.options.publicKey;
  }
}
