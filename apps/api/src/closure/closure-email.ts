import type { SendEmail } from '../integrations/email/dto/send-email.dto';

export const REPORT_READY_SUBJECT = 'Your Rallvo outing report is ready';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Holds nothing about the group: no outing name, no details. `link` goes to My outings. */
export function reportReadyEmail(link: string): Pick<SendEmail, 'subject' | 'text' | 'html'> {
  const safeLink = escapeHtml(link);
  return {
    subject: REPORT_READY_SUBJECT,
    text: [
      'The report for your Rallvo outing is ready.',
      'It stays in the app for 24 hours, then it is deleted.',
      '',
      'Open My outings (you will need to sign in):',
      link,
    ].join('\n'),
    html: [
      '<p>The report for your Rallvo outing is ready. It stays in the app for 24 hours, then it is deleted.</p>',
      `<p>Open <a href="${safeLink}">My outings</a> (you will need to sign in).</p>`,
    ].join('\n'),
  };
}
