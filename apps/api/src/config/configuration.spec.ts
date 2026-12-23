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
