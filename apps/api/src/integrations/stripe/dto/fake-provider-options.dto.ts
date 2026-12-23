/** How a locally running FakePaymentProvider differs from the plain one used in unit tests. */
export interface FakeProviderOptions {
  /** Where the browser is sent to "pay". Defaults to a Stripe-looking URL that nothing serves. */
  checkoutUrl?: (sessionId: string) => string;
  /**
   * Prefix for session ids. A local database outlives the API process, so a prefix that differs
   * on every start keeps ids unique across restarts. Defaults to `cs_test_fake_`.
   */
  sessionPrefix?: string;
}
