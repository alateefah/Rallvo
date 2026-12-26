import { getStripeMode } from './stripe-mode';

const flag = (value: string | undefined): boolean => value === 'true';

const intOr = (value: string | undefined, fallback: number): number =>
  value !== undefined && value !== '' ? Number.parseInt(value, 10) : fallback;

// validateEnv has already rejected anything but a known value, so these casts are safe.
const oneOf = <T extends string>(value: string | undefined, fallback: T): T =>
  (value !== undefined && value !== '' ? value : fallback) as T;

export default () => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const trustProxy = process.env.TRUST_PROXY;
  return {
    port: Number.parseInt(process.env.PORT || '3001', 10),
    frontendUrl,
    databaseUrl: process.env.DATABASE_URL,
    appEnv: oneOf<'local' | 'staging' | 'production'>(process.env.APP_ENV, 'local'),
    organizerAppEnabled: flag(process.env.ORGANIZER_APP_ENABLED),
    // On by default for local and staging, off for production (validateEnv refuses true there).
    urgentAlertsEnabled:
      process.env.URGENT_ALERTS_ENABLED !== undefined && process.env.URGENT_ALERTS_ENABLED !== ''
        ? flag(process.env.URGENT_ALERTS_ENABLED)
        : process.env.APP_ENV !== 'production',
    stripe: {
      secretKey: process.env.STRIPE_SECRET_KEY,
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
      priceGroupPass: process.env.STRIPE_PRICE_GROUP_PASS,
      mode: getStripeMode(process.env.STRIPE_SECRET_KEY),
      automaticTax: flag(process.env.STRIPE_AUTOMATIC_TAX),
    },
    payments: {
      // The 5-minute reconcile sweep. Off under Jest unless asked for; on everywhere else.
      reconcileEnabled:
        process.env.PAYMENTS_RECONCILE_ENABLED !== undefined &&
        process.env.PAYMENTS_RECONCILE_ENABLED !== ''
          ? flag(process.env.PAYMENTS_RECONCILE_ENABLED)
          : process.env.NODE_ENV !== 'test',
    },
    contactNotifyTo: process.env.CONTACT_NOTIFY_TO || undefined,
    contact: {
      // Hourly deletion of old enquiries. Off under Jest unless asked for; on everywhere else.
      cleanupEnabled:
        process.env.CONTACT_CLEANUP_ENABLED !== undefined &&
        process.env.CONTACT_CLEANUP_ENABLED !== ''
          ? flag(process.env.CONTACT_CLEANUP_ENABLED)
          : process.env.NODE_ENV !== 'test',
    },
    closure: {
      // Closing outings, the closing push, the report email and cleanup. Off under Jest unless asked for; on everywhere else.
      enabled:
        process.env.OUTING_CLOSURE_ENABLED !== undefined &&
        process.env.OUTING_CLOSURE_ENABLED !== ''
          ? flag(process.env.OUTING_CLOSURE_ENABLED)
          : process.env.NODE_ENV !== 'test',
    },
    paymentsLiveEnabled: flag(process.env.PAYMENTS_LIVE_ENABLED),
    paymentsProvider: oneOf<'stripe' | 'fake'>(process.env.PAYMENTS_PROVIDER, 'stripe'),
    email: {
      provider: oneOf<'smtp' | 'ses' | 'fake'>(process.env.EMAIL_PROVIDER, 'smtp'),
      from: process.env.EMAIL_FROM,
      smtpUrl: process.env.SMTP_URL,
    },
    push: {
      provider: oneOf<'webpush' | 'fake'>(
        process.env.PUSH_PROVIDER,
        (process.env.APP_ENV || 'local') === 'local' ? 'fake' : 'webpush',
      ),
      vapidPublicKey: process.env.VAPID_PUBLIC_KEY || undefined,
      vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || undefined,
      vapidSubject: process.env.VAPID_SUBJECT || undefined,
    },
    webUrl: process.env.WEB_URL || frontendUrl,
    trustProxy:
      trustProxy !== undefined && /^\d+$/.test(trustProxy)
        ? Number.parseInt(trustProxy, 10)
        : false,
    limits: {
      maxFutureUnpaidOutings: intOr(process.env.MAX_FUTURE_UNPAID_OUTINGS, 10),
      outingCreatesPerHour: intOr(process.env.OUTING_CREATES_PER_HOUR, 20),
      groupMaxAdults: intOr(process.env.GROUP_MAX_ADULTS, 50),
      groupMaxPending: intOr(process.env.GROUP_MAX_PENDING, 20),
      groupMaxChildren: intOr(process.env.GROUP_MAX_CHILDREN, 30),
    },
  };
};
