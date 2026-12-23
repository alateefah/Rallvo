import type { SendEmail } from './dto/send-email.dto';

const SIGN_IN_EXPIRY_MINUTES = 15;

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function signInEmail(link: string): Pick<SendEmail, 'subject' | 'text' | 'html'> {
  const safeLink = escapeHtml(link);
  return {
    subject: 'Your Rallvo sign-in link',
    text: [
      'Use this link to sign in to Rallvo:',
      '',
      link,
      '',
      `It expires in ${SIGN_IN_EXPIRY_MINUTES} minutes and works once.`,
      'If you did not ask for it, you can ignore this email.',
    ].join('\n'),
    html: [
      '<p>Use this link to sign in to Rallvo:</p>',
      `<p><a href="${safeLink}">${safeLink}</a></p>`,
      `<p>It expires in ${SIGN_IN_EXPIRY_MINUTES} minutes and works once.</p>`,
      '<p>If you did not ask for it, you can ignore this email.</p>',
    ].join('\n'),
  };
}
