import type { PushResult } from './dto/push-result.dto';
import type { PushTarget } from './dto/push-target.dto';

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushProvider {
  send(target: PushTarget, payload: string): Promise<PushResult>;
  /** The VAPID application server public key the browser subscribes with. */
  publicKey(): string;
}
