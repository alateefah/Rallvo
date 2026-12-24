// Plain printable ASCII only, and none of the characters that mail libraries treat as syntax.
const PLAIN_ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/**
 * Whether an address can go in a Reply-To header as is. SES refuses non-ASCII addresses and
 * nodemailer splits on commas, so anything unusual is left out of the header (it stays in the
 * email body).
 */
export function isReplyToUsable(address: string): boolean {
  return PLAIN_ADDRESS.test(address);
}
