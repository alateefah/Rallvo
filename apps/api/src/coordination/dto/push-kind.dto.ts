export type CoordinationPushKind = 'question' | 'reminder' | 'update';

/** Every kind `notify` can send; `alert_closed` carries the alert id; `closing` is the 15-minute warning. */
export type NotifyKind = CoordinationPushKind | 'alert_closed' | 'closing';

/** Counts logged for one dispatch. */
export interface PushCounts {
  sent: number;
  gone: number;
  failed: number;
  skipped: number;
}
