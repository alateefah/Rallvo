const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

/** The local-only stand-in for Stripe's checkout page: three buttons, one per outcome. */
export function fakeCheckoutPage(sessionId: string, amountLabel: string): string {
  const id = escapeHtml(sessionId);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Test checkout</title>
<style>
body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; max-width: 420px; }
button { display: block; width: 100%; min-height: 44px; margin-top: 12px; font-size: 16px; }
</style>
</head>
<body>
<h1>Test checkout</h1>
<p>Local testing only. No card is charged. Session ${id}, ${escapeHtml(amountLabel)}.</p>
<form method="post" action="">
<button type="submit" name="outcome" value="paid">Pay</button>
<button type="submit" name="outcome" value="declined">Decline the card</button>
<button type="submit" name="outcome" value="cancel">Cancel</button>
</form>
</body>
</html>
`;
}
