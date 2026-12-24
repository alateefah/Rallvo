/** The default API version pinned by the installed stripe SDK (v23.4.0). Bump with the SDK. */
export const STRIPE_API_VERSION = '2026-12-16.endive' as const;

/**
 * Cards only. stripe@23 removed `payment_method_types` from Checkout Session params;
 * `allowed_payment_method_types` is its replacement and restricts the offered methods to this list.
 */
export const CHECKOUT_PAYMENT_METHODS: ['card'] = ['card'];
