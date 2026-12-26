export type CoordinationPushKind = 'question' | 'reminder';

/** Every kind `notify` can send; `alert_closed` carries the alert id. */
export type NotifyKind = CoordinationPushKind | 'alert_closed';

/** Counts logged for one dispatch. */
export interface PushCounts {
  sent: number;
  gone: number;
  failed: number;
  skipped: number;
}
