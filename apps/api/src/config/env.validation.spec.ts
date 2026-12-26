import configuration from './configuration';
import { validateEnv } from './env.validation';

const DSN = 'https://publickey@o0.ingest.us.sentry.io/0';

// What a deployed API needs besides the Sentry and URL settings, with the organizer app off.
const DEPLOY_EXTRAS = {
  CONTACT_NOTIFY_TO: 'founder@example.com',
  EMAIL_PROVIDER: 'ses',
  EMAIL_FROM: 'Rallvo <noreply@example.com>',
  TRUST_PROXY: '1',
  VAPID_PUBLIC_KEY: 'dummy-public',
  VAPID_PRIVATE_KEY: 'dummy-private',
  VAPID_SUBJECT: 'mailto:ops@example.test',
};

describe('validateEnv', () => {
  it('accepts local development with defaults', () => {
    expect(() => validateEnv({})).not.toThrow();
    expect(() =>
      validateEnv({ PORT: '3001', FRONTEND_URL: 'http://localhost:3000' }),
    ).not.toThrow();
  });

  it('requires FRONTEND_URL in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow('FRONTEND_URL is required');
    expect(() => validateEnv({ NODE_ENV: 'production', FRONTEND_URL: '' })).toThrow(
      'FRONTEND_URL is required',
    );
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        APP_ENV: 'production',
        FRONTEND_URL: 'https://rallvo.com',
        SENTRY_DSN: DSN,
        SENTRY_ENVIRONMENT: 'production',
        ...DEPLOY_EXTRAS,
      }),
    ).not.toThrow();
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow('PORT must be an integer');
    expect(() => validateEnv({ PORT: '70000' })).toThrow('PORT must be an integer');
    // Forms that Number() accepts but parseInt reads differently.
    expect(() => validateEnv({ PORT: '1e3' })).toThrow('PORT must be an integer');
    expect(() => validateEnv({ PORT: '0x10' })).toThrow('PORT must be an integer');
  });

  it('rejects a FRONTEND_URL that is not a bare origin', () => {
    expect(() => validateEnv({ FRONTEND_URL: 'rallvo.com' })).toThrow('valid URL');
    // A trailing slash would never match the browser's Origin header.
    expect(() => validateEnv({ FRONTEND_URL: 'https://rallvo.com/' })).toThrow('origin only');
  });

  it('accepts only log levels the logger understands', () => {
    for (const level of ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']) {
      expect(() => validateEnv({ LOG_LEVEL: level })).not.toThrow();
    }
    // An empty value (a blanked .env line) means "use the default".
    expect(() => validateEnv({ LOG_LEVEL: '' })).not.toThrow();
    expect(() => validateEnv({ LOG_LEVEL: 'verbose' })).toThrow('LOG_LEVEL must be one of');
    expect(() => validateEnv({ LOG_LEVEL: 'INFO' })).toThrow('LOG_LEVEL must be one of');
  });

  it('requires a Sentry DSN in production, so a deploy is never blind', () => {
    const prod = { NODE_ENV: 'production', FRONTEND_URL: 'https://rallvo.com' };
    expect(() => validateEnv(prod)).toThrow('SENTRY_DSN is required in production');
    expect(() => validateEnv({ ...prod, SENTRY_DSN: 'not-a-url' })).toThrow('SENTRY_DSN must be');
    // Optional locally and in tests.
    expect(() => validateEnv({})).not.toThrow();
  });

  it('accepts only known Sentry environments', () => {
    for (const name of ['local', 'staging', 'production']) {
      expect(() => validateEnv({ SENTRY_ENVIRONMENT: name })).not.toThrow();
    }
    expect(() => validateEnv({ SENTRY_ENVIRONMENT: 'prod' })).toThrow(
      'SENTRY_ENVIRONMENT must be one of local, staging, production',
    );
  });

  it('requires staging or production as the Sentry environment of a deployed API', () => {
    const prod = {
      NODE_ENV: 'production',
      APP_ENV: 'production',
      FRONTEND_URL: 'https://rallvo.com',
      SENTRY_DSN: DSN,
      ...DEPLOY_EXTRAS,
    };
    expect(() => validateEnv(prod)).toThrow('SENTRY_ENVIRONMENT must be staging or production');
    expect(() => validateEnv({ ...prod, SENTRY_ENVIRONMENT: 'local' })).toThrow(
      'SENTRY_ENVIRONMENT must be staging or production',
    );
    expect(() => validateEnv({ ...prod, SENTRY_ENVIRONMENT: 'staging' })).not.toThrow();
  });

  describe('organizer app / payments / email guards', () => {
    const stripeOk = {
      STRIPE_SECRET_KEY: 'sk_test_x',
      STRIPE_WEBHOOK_SECRET: 'whsec_x',
      STRIPE_PRICE_GROUP_PASS: 'price_x',
      EMAIL_FROM: 'Rallvo <noreply@example.test>',
      SMTP_URL: 'smtp://localhost:1025',
    };

    it('accepts a fully configured organizer app in staging', () => {
      expect(() =>
        validateEnv({
          APP_ENV: 'staging',
          ORGANIZER_APP_ENABLED: 'true',
          TRUST_PROXY: '1',
          ...stripeOk,
          VAPID_PUBLIC_KEY: 'dummy-public',
          VAPID_PRIVATE_KEY: 'dummy-private',
          VAPID_SUBJECT: 'mailto:ops@example.test',
        }),
      ).not.toThrow();
    });

    it('requires APP_ENV to be staging or production when NODE_ENV=production', () => {
      const deployed = {
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://rallvo.com',
        SENTRY_DSN: DSN,
        SENTRY_ENVIRONMENT: 'staging',
        ...DEPLOY_EXTRAS,
      };
      expect(() => validateEnv(deployed)).toThrow(
        'APP_ENV must be staging or production when NODE_ENV=production',
      );
      expect(() => validateEnv({ ...deployed, APP_ENV: 'local' })).toThrow(
        'APP_ENV must be staging or production when NODE_ENV=production',
      );
      expect(() => validateEnv({ ...deployed, APP_ENV: 'staging' })).not.toThrow();
    });

    describe('contact enquiries and proxy rules (staging and production)', () => {
      const deployed = {
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        FRONTEND_URL: 'https://rallvo.com',
        SENTRY_DSN: DSN,
        SENTRY_ENVIRONMENT: 'staging',
        CONTACT_NOTIFY_TO: 'founder@example.com',
        EMAIL_PROVIDER: 'ses',
        EMAIL_FROM: 'Rallvo <noreply@example.com>',
        TRUST_PROXY: '1',
        VAPID_PUBLIC_KEY: 'dummy-public',
        VAPID_PRIVATE_KEY: 'dummy-private',
        VAPID_SUBJECT: 'mailto:ops@example.test',
      };

      it('accepts a fully configured deploy with the organizer app off', () => {
        expect(() => validateEnv(deployed)).not.toThrow();
      });

      it('requires CONTACT_NOTIFY_TO when NODE_ENV=production', () => {
        const rest = { ...deployed, CONTACT_NOTIFY_TO: undefined };
        expect(() => validateEnv(rest)).toThrow(/CONTACT_NOTIFY_TO is required in production/);
        expect(() => validateEnv({ ...rest, CONTACT_NOTIFY_TO: '' })).toThrow(
          /CONTACT_NOTIFY_TO is required in production/,
        );
      });

      it('CONTACT_NOTIFY_TO must be an email address, and the message never echoes it', () => {
        const bad = 'not-an-email';
        let message = '';
        try {
          validateEnv({ ...deployed, CONTACT_NOTIFY_TO: bad });
        } catch (error) {
          message = (error as Error).message;
        }
        expect(message).toMatch(/CONTACT_NOTIFY_TO must be an email address/);
        expect(message).not.toContain(bad);
        expect(() => validateEnv({ CONTACT_NOTIFY_TO: bad })).toThrow(
          /CONTACT_NOTIFY_TO must be an email address/,
        );
        expect(() => validateEnv({ CONTACT_NOTIFY_TO: 'founder@example.com' })).not.toThrow();
      });

      it('requires EMAIL_FROM (and SMTP_URL for smtp) when NODE_ENV=production, even with the organizer app off', () => {
        const rest = { ...deployed, EMAIL_FROM: undefined };
        expect(() => validateEnv(rest)).toThrow(/EMAIL_FROM is required in production/);
        expect(() => validateEnv({ ...deployed, EMAIL_PROVIDER: 'smtp' })).toThrow(
          /SMTP_URL is required in production/,
        );
        expect(() =>
          validateEnv({ ...deployed, EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://localhost:1025' }),
        ).not.toThrow();
      });

      it('requires TRUST_PROXY on staging and production, even with the organizer app off', () => {
        const rest = { ...deployed, TRUST_PROXY: undefined };
        expect(() => validateEnv(rest)).toThrow(
          /TRUST_PROXY must be set explicitly on staging and production/,
        );
        expect(() => validateEnv({ ...rest, APP_ENV: 'production' })).toThrow(
          /TRUST_PROXY must be set explicitly on staging and production/,
        );
        expect(() => validateEnv({ APP_ENV: 'local' })).not.toThrow();
      });

      it.each(['false', '0', 'true', '', ' ', '-1', '1.5', 'yes'])(
        'refuses TRUST_PROXY=%j on staging and production',
        (value) => {
          for (const appEnv of ['staging', 'production']) {
            expect(() => validateEnv({ ...deployed, APP_ENV: appEnv, TRUST_PROXY: value })).toThrow(
              /TRUST_PROXY/,
            );
          }
        },
      );

      it.each(['1', '2', '10'])('accepts TRUST_PROXY=%s on staging and production', (value) => {
        expect(() => validateEnv({ ...deployed, TRUST_PROXY: value })).not.toThrow();
        expect(() =>
          validateEnv({ ...deployed, APP_ENV: 'production', TRUST_PROXY: value }),
        ).not.toThrow();
      });
    });

    it('rejects an unknown APP_ENV', () => {
      expect(() => validateEnv({ APP_ENV: 'prod' })).toThrow(/APP_ENV must be one of/);
    });

    it('refuses the organizer flag in production', () => {
      expect(() =>
        validateEnv({ APP_ENV: 'production', ORGANIZER_APP_ENABLED: 'true', ...stripeOk }),
      ).toThrow(/not allowed in production/);
    });

    describe('URGENT_ALERTS_ENABLED', () => {
      it('refuses true in production', () => {
        expect(() =>
          validateEnv({ APP_ENV: 'production', URGENT_ALERTS_ENABLED: 'true', ...stripeOk }),
        ).toThrow('URGENT_ALERTS_ENABLED=true is not allowed in production');
      });

      it('accepts false in production and any value on staging and local', () => {
        expect(() =>
          validateEnv({
            APP_ENV: 'production',
            URGENT_ALERTS_ENABLED: 'false',
            ...DEPLOY_EXTRAS,
            ...stripeOk,
          }),
        ).not.toThrow();
        expect(() =>
          validateEnv({
            APP_ENV: 'staging',
            URGENT_ALERTS_ENABLED: 'false',
            ...DEPLOY_EXTRAS,
          }),
        ).not.toThrow();
        expect(() =>
          validateEnv({ APP_ENV: 'local', URGENT_ALERTS_ENABLED: 'true' }),
        ).not.toThrow();
      });

      const configFor = (env: Record<string, string>) => {
        const saved = { ...process.env };
        try {
          delete process.env.URGENT_ALERTS_ENABLED;
          delete process.env.APP_ENV;
          Object.assign(process.env, env);
          return (configuration() as { urgentAlertsEnabled: boolean }).urgentAlertsEnabled;
        } finally {
          process.env = saved;
        }
      };

      it('defaults on for local and staging, off for production', () => {
        expect(configFor({})).toBe(true);
        expect(configFor({ APP_ENV: 'local' })).toBe(true);
        expect(configFor({ APP_ENV: 'staging' })).toBe(true);
        expect(configFor({ APP_ENV: 'production' })).toBe(false);
      });

      it('honours an explicit false on staging', () => {
        expect(configFor({ APP_ENV: 'staging', URGENT_ALERTS_ENABLED: 'false' })).toBe(false);
      });
    });

    it('allows fake payments only locally', () => {
      expect(() => validateEnv({ APP_ENV: 'local', PAYMENTS_PROVIDER: 'fake' })).not.toThrow();
      expect(() => validateEnv({})).not.toThrow();
      for (const APP_ENV of ['staging', 'production']) {
        expect(() => validateEnv({ APP_ENV, PAYMENTS_PROVIDER: 'fake' })).toThrow(
          /fake payments only allowed locally/,
        );
      }
    });

    it('allows the fake email provider only locally', () => {
      expect(() => validateEnv({ APP_ENV: 'local', EMAIL_PROVIDER: 'fake' })).not.toThrow();
      expect(() => validateEnv({ APP_ENV: 'staging', EMAIL_PROVIDER: 'fake' })).toThrow(
        /fake email only allowed locally/,
      );
    });

    it('rejects unknown provider values', () => {
      expect(() => validateEnv({ PAYMENTS_PROVIDER: 'paypal' })).toThrow(/PAYMENTS_PROVIDER/);
      expect(() => validateEnv({ EMAIL_PROVIDER: 'carrier-pigeon' })).toThrow(/EMAIL_PROVIDER/);
    });

    it('refuses a live Stripe key outside production', () => {
      for (const key of ['sk_live_x', 'rk_live_x']) {
        expect(() => validateEnv({ APP_ENV: 'staging', STRIPE_SECRET_KEY: key })).toThrow(
          /live Stripe key/,
        );
      }
    });

    it('refuses a live key in production without PAYMENTS_LIVE_ENABLED=true', () => {
      expect(() =>
        validateEnv({
          APP_ENV: 'production',
          TRUST_PROXY: '1',
          STRIPE_SECRET_KEY: 'sk_live_x',
          VAPID_PUBLIC_KEY: 'dummy-public',
          VAPID_PRIVATE_KEY: 'dummy-private',
          VAPID_SUBJECT: 'mailto:ops@example.test',
        }),
      ).toThrow(/PAYMENTS_LIVE_ENABLED/);
      expect(() =>
        validateEnv({
          APP_ENV: 'production',
          TRUST_PROXY: '1',
          STRIPE_SECRET_KEY: 'sk_live_x',
          PAYMENTS_LIVE_ENABLED: 'true',
          VAPID_PUBLIC_KEY: 'dummy-public',
          VAPID_PRIVATE_KEY: 'dummy-private',
          VAPID_SUBJECT: 'mailto:ops@example.test',
        }),
      ).not.toThrow();
    });

    it('refuses PAYMENTS_LIVE_ENABLED=true with a test key', () => {
      expect(() =>
        validateEnv({
          APP_ENV: 'production',
          STRIPE_SECRET_KEY: 'sk_test_x',
          PAYMENTS_LIVE_ENABLED: 'true',
        }),
      ).toThrow(/PAYMENTS_LIVE_ENABLED/);
    });

    it('refuses an unknown Stripe key prefix', () => {
      expect(() => validateEnv({ STRIPE_SECRET_KEY: 'pk_test_x' })).toThrow(/unknown Stripe key/);
    });

    it('requires Stripe and email settings when the organizer app is on, naming each', () => {
      let message = '';
      try {
        validateEnv({ APP_ENV: 'staging', ORGANIZER_APP_ENABLED: 'true' });
      } catch (e) {
        message = (e as Error).message;
      }
      for (const name of [
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'STRIPE_PRICE_GROUP_PASS',
        'EMAIL_FROM',
        'SMTP_URL',
      ]) {
        expect(message).toContain(name);
      }
    });

    it('does not require Stripe or SMTP settings for the fake providers locally', () => {
      expect(() =>
        validateEnv({
          APP_ENV: 'local',
          ORGANIZER_APP_ENABLED: 'true',
          PAYMENTS_PROVIDER: 'fake',
          EMAIL_PROVIDER: 'fake',
          EMAIL_FROM: 'Rallvo <noreply@example.test>',
        }),
      ).not.toThrow();
    });

    it('validates TRUST_PROXY and the limits', () => {
      expect(() => validateEnv({ TRUST_PROXY: '1' })).not.toThrow();
      expect(() => validateEnv({ TRUST_PROXY: 'false' })).not.toThrow();
      expect(() => validateEnv({ TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
      expect(() => validateEnv({ MAX_FUTURE_UNPAID_OUTINGS: '0' })).toThrow(
        /MAX_FUTURE_UNPAID_OUTINGS/,
      );
      expect(() => validateEnv({ OUTING_CREATES_PER_HOUR: 'x' })).toThrow(
        /OUTING_CREATES_PER_HOUR/,
      );
    });

    it('validates the group limits as positive integers', () => {
      for (const name of ['GROUP_MAX_ADULTS', 'GROUP_MAX_PENDING', 'GROUP_MAX_CHILDREN']) {
        expect(() => validateEnv({ [name]: '12' })).not.toThrow();
        expect(() => validateEnv({ [name]: '0' })).toThrow(new RegExp(name));
        expect(() => validateEnv({ [name]: 'x' })).toThrow(new RegExp(name));
      }
    });

    it('F5: staging with the organizer app on requires TRUST_PROXY, any explicit value', () => {
      const staging = {
        APP_ENV: 'staging',
        ORGANIZER_APP_ENABLED: 'true',
        STRIPE_SECRET_KEY: 'sk_test_example',
        STRIPE_WEBHOOK_SECRET: 'whsec_example',
        STRIPE_PRICE_GROUP_PASS: 'price_example',
        EMAIL_FROM: 'Rallvo <noreply@example.test>',
        SMTP_URL: 'smtp://mail.example.test:25',
        VAPID_PUBLIC_KEY: 'dummy-public',
        VAPID_PRIVATE_KEY: 'dummy-private',
        VAPID_SUBJECT: 'mailto:ops@example.test',
      };
      expect(() => validateEnv(staging)).toThrow(/TRUST_PROXY must be set/);
      expect(() => validateEnv({ ...staging, TRUST_PROXY: '' })).toThrow(/TRUST_PROXY must be set/);
      expect(() => validateEnv({ ...staging, TRUST_PROXY: '1' })).not.toThrow();
      expect(() => validateEnv({ ...staging, TRUST_PROXY: 'false' })).toThrow(/TRUST_PROXY/);
      // Not required locally. Required on staging and production even with the organizer app off.
      expect(() => validateEnv({ ...staging, APP_ENV: 'local' })).not.toThrow();
      expect(() => validateEnv({ ...staging, ORGANIZER_APP_ENABLED: 'false' })).toThrow(
        /TRUST_PROXY must be set/,
      );
    });

    it('never echoes a Stripe key in the error', () => {
      let message: string | undefined;
      try {
        validateEnv({ APP_ENV: 'staging', STRIPE_SECRET_KEY: 'sk_live_topsecret' });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toMatch(/live Stripe key/);
      expect(message).not.toContain('topsecret');
      let unknown: string | undefined;
      try {
        validateEnv({ STRIPE_SECRET_KEY: 'pk_test_topsecret' });
      } catch (e) {
        unknown = (e as Error).message;
      }
      expect(unknown).toMatch(/unknown Stripe key/);
      expect(unknown).not.toContain('topsecret');
    });
  });

  describe('push provider', () => {
    const vapid = {
      TRUST_PROXY: '1',
      VAPID_PUBLIC_KEY: 'dummy-public',
      VAPID_PRIVATE_KEY: 'dummy-private',
      VAPID_SUBJECT: 'mailto:ops@example.test',
    };

    it('defaults to fake locally, so no VAPID keys are needed', () => {
      expect(() => validateEnv({})).not.toThrow();
      expect(() => validateEnv({ APP_ENV: 'local' })).not.toThrow();
    });

    it('rejects an unknown provider', () => {
      expect(() => validateEnv({ PUSH_PROVIDER: 'carrier-pigeon' })).toThrow(
        'PUSH_PROVIDER must be webpush or fake',
      );
    });

    it('allows fake only when APP_ENV=local', () => {
      expect(() => validateEnv({ APP_ENV: 'local', PUSH_PROVIDER: 'fake' })).not.toThrow();
      expect(() => validateEnv({ APP_ENV: 'staging', PUSH_PROVIDER: 'fake', ...vapid })).toThrow(
        'PUSH_PROVIDER=fake is only allowed when APP_ENV=local',
      );
    });

    it('defaults to webpush outside local and then requires all three VAPID values', () => {
      const msg =
        'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are required when PUSH_PROVIDER=webpush';
      expect(() => validateEnv({ APP_ENV: 'staging', TRUST_PROXY: '1' })).toThrow(msg);
      expect(() => validateEnv({ APP_ENV: 'local', PUSH_PROVIDER: 'webpush' })).toThrow(msg);
      expect(() => validateEnv({ APP_ENV: 'staging', ...vapid, VAPID_PRIVATE_KEY: '' })).toThrow(
        msg,
      );
      expect(() => validateEnv({ APP_ENV: 'staging', ...vapid })).not.toThrow();
    });

    it('requires the subject to start with mailto: or https://', () => {
      const msg = 'VAPID_SUBJECT must start with mailto: or https://';
      expect(() => validateEnv({ APP_ENV: 'staging', ...vapid, VAPID_SUBJECT: 'ops' })).toThrow(
        msg,
      );
      expect(() =>
        validateEnv({ APP_ENV: 'staging', ...vapid, VAPID_SUBJECT: 'https://rallvo.com' }),
      ).not.toThrow();
    });
  });
});
