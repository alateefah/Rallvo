import configuration from './configuration';

describe('configuration payments.reconcileEnabled', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('defaults to off under test and on everywhere else', () => {
    delete process.env.PAYMENTS_RECONCILE_ENABLED;
    process.env.NODE_ENV = 'test';
    expect(configuration().payments.reconcileEnabled).toBe(false);
    process.env.NODE_ENV = 'development';
    expect(configuration().payments.reconcileEnabled).toBe(true);
    delete process.env.NODE_ENV;
    expect(configuration().payments.reconcileEnabled).toBe(true);
  });

  it('an explicit value wins in both directions', () => {
    process.env.NODE_ENV = 'test';
    process.env.PAYMENTS_RECONCILE_ENABLED = 'true';
    expect(configuration().payments.reconcileEnabled).toBe(true);
    process.env.NODE_ENV = 'production';
    process.env.PAYMENTS_RECONCILE_ENABLED = 'false';
    expect(configuration().payments.reconcileEnabled).toBe(false);
  });
});

describe('configuration stripe.automaticTax', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('is off by default and on only for the literal "true"', () => {
    delete process.env.STRIPE_AUTOMATIC_TAX;
    expect(configuration().stripe.automaticTax).toBe(false);
    process.env.STRIPE_AUTOMATIC_TAX = '';
    expect(configuration().stripe.automaticTax).toBe(false);
    process.env.STRIPE_AUTOMATIC_TAX = 'yes';
    expect(configuration().stripe.automaticTax).toBe(false);
    process.env.STRIPE_AUTOMATIC_TAX = 'true';
    expect(configuration().stripe.automaticTax).toBe(true);
  });
});

describe('configuration contact', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('maps CONTACT_NOTIFY_TO to contactNotifyTo', () => {
    delete process.env.CONTACT_NOTIFY_TO;
    expect(configuration().contactNotifyTo).toBeUndefined();
    process.env.CONTACT_NOTIFY_TO = 'founder@example.com';
    expect(configuration().contactNotifyTo).toBe('founder@example.com');
  });

  it('cleanupEnabled defaults to off under test and on everywhere else', () => {
    delete process.env.CONTACT_CLEANUP_ENABLED;
    process.env.NODE_ENV = 'test';
    expect(configuration().contact.cleanupEnabled).toBe(false);
    process.env.NODE_ENV = 'development';
    expect(configuration().contact.cleanupEnabled).toBe(true);
    delete process.env.NODE_ENV;
    expect(configuration().contact.cleanupEnabled).toBe(true);
  });

  it('an explicit CONTACT_CLEANUP_ENABLED wins in both directions', () => {
    process.env.NODE_ENV = 'test';
    process.env.CONTACT_CLEANUP_ENABLED = 'true';
    expect(configuration().contact.cleanupEnabled).toBe(true);
    process.env.NODE_ENV = 'production';
    process.env.CONTACT_CLEANUP_ENABLED = 'false';
    expect(configuration().contact.cleanupEnabled).toBe(false);
  });
});

describe('closure.enabled', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('defaults to off under test and on everywhere else', () => {
    delete process.env.OUTING_CLOSURE_ENABLED;
    process.env.NODE_ENV = 'test';
    expect(configuration().closure.enabled).toBe(false);
    process.env.NODE_ENV = 'development';
    expect(configuration().closure.enabled).toBe(true);
    delete process.env.NODE_ENV;
    expect(configuration().closure.enabled).toBe(true);
  });

  it('an explicit OUTING_CLOSURE_ENABLED wins in both directions', () => {
    process.env.NODE_ENV = 'test';
    process.env.OUTING_CLOSURE_ENABLED = 'true';
    expect(configuration().closure.enabled).toBe(true);
    process.env.NODE_ENV = 'production';
    process.env.OUTING_CLOSURE_ENABLED = 'false';
    expect(configuration().closure.enabled).toBe(false);
  });
});

describe('configuration limits (group)', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('defaults to 50 adults, 20 pending and 30 children', () => {
    delete process.env.GROUP_MAX_ADULTS;
    delete process.env.GROUP_MAX_PENDING;
    delete process.env.GROUP_MAX_CHILDREN;
    const { limits } = configuration();
    expect(limits.groupMaxAdults).toBe(50);
    expect(limits.groupMaxPending).toBe(20);
    expect(limits.groupMaxChildren).toBe(30);
  });

  it('reads overrides', () => {
    process.env.GROUP_MAX_ADULTS = '5';
    process.env.GROUP_MAX_PENDING = '6';
    process.env.GROUP_MAX_CHILDREN = '7';
    const { limits } = configuration();
    expect([limits.groupMaxAdults, limits.groupMaxPending, limits.groupMaxChildren]).toEqual([
      5, 6, 7,
    ]);
  });
});

describe('configuration push', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('defaults to fake locally and webpush elsewhere', () => {
    delete process.env.PUSH_PROVIDER;
    delete process.env.APP_ENV;
    expect(configuration().push.provider).toBe('fake');
    process.env.APP_ENV = 'staging';
    expect(configuration().push.provider).toBe('webpush');
    process.env.PUSH_PROVIDER = 'fake';
    expect(configuration().push.provider).toBe('fake');
  });

  it('maps the three VAPID variables', () => {
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    process.env.VAPID_SUBJECT = 'mailto:ops@example.test';
    expect(configuration().push).toMatchObject({
      vapidPublicKey: 'pub',
      vapidPrivateKey: 'priv',
      vapidSubject: 'mailto:ops@example.test',
    });
    delete process.env.VAPID_PUBLIC_KEY;
    expect(configuration().push.vapidPublicKey).toBeUndefined();
  });
});
