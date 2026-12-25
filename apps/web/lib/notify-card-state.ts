import type { NotificationsSelf } from '@rallvo/shared';
import type { PushPermission, PushSupport } from './push-client';

export type NotifyCardState =
  | 'ios_home_screen'
  | 'unsupported'
  | 'blocked'
  | 'not_set_up'
  | 'other_device'
  | 'send_test'
  | 'awaiting_answer'
  | 'didnt_arrive'
  | 'ready'
  | 'ready_other_device'
  | 'unavailable';

export interface NotifyCardInput {
  support: PushSupport;
  permission: PushPermission;
  self: Pick<NotificationsSelf, 'status' | 'endpoint' | 'testSent'>;
  /** This browser's own push subscription endpoint, or null. */
  localEndpoint: string | null;
  /** A test was just sent from this screen and the person has not answered. */
  awaitingAnswer: boolean;
  /** The person tapped "It didn't arrive". */
  saidNo: boolean;
}

/** Picks the one card state from what the browser supports and what the server knows. */
export function notifyCardState(input: NotifyCardInput): NotifyCardState {
  const { support, permission, self, localEndpoint, awaitingAnswer, saidNo } = input;
  if (self.status === 'unavailable') return 'unavailable';
  if (support === 'ios_needs_home_screen') return 'ios_home_screen';
  if (support === 'unsupported') return 'unsupported';
  if (permission === 'denied') return 'blocked';

  const here = self.endpoint !== null && self.endpoint === localEndpoint;
  if (self.status === 'ready') {
    if (!here) return 'ready_other_device';
    if (saidNo) return 'didnt_arrive';
    return awaitingAnswer ? 'awaiting_answer' : 'ready';
  }
  if (self.endpoint === null) return 'not_set_up';
  if (!here) return 'other_device';
  if (saidNo) return 'didnt_arrive';
  return awaitingAnswer || self.testSent ? 'awaiting_answer' : 'send_test';
}
