/** Leaves the app for an external page (Stripe Checkout). Wrapped so tests can observe it. */
export function redirectTo(url: string): void {
  window.location.href = url;
}
