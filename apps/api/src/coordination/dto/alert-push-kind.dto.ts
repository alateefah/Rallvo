/** What a write tells the dispatcher to push for an alert. Tokens travel in memory only. */
export interface AlertPush {
  kind: 'alert' | 'alert_closed';
  alertId: string;
  deliveries?: { id: string; subscriptionId: string; token: string }[];
}
