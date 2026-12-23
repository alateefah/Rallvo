/** One outgoing email. Providers never log any of these fields. */
export interface SendEmail {
  to: string;
  subject: string;
  text: string;
  /** Omit for a plain-text message. */
  html?: string;
  /** Where a reply goes. Omit for none. */
  replyTo?: string;
}
