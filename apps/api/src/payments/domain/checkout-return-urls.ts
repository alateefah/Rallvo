/** Where the payer returns to after checkout. One definition, shared with the fake checkout page. */
export function checkoutReturnUrls(
  webUrl: string,
  outingId: string,
): { successUrl: string; cancelUrl: string } {
  return {
    successUrl: `${webUrl}/outings/${outingId}/checkout/success`,
    cancelUrl: `${webUrl}/outings/${outingId}/checkout/cancelled`,
  };
}
