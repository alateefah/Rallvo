/** One outgoing email. Providers never log any of these fields. */
export interface SendEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
