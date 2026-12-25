export interface PushConfig {
  provider: 'webpush' | 'fake';
  vapidPublicKey: string | undefined;
  vapidPrivateKey: string | undefined;
  vapidSubject: string | undefined;
}
