import { signInEmail } from './email-templates';

describe('signInEmail', () => {
  const link = 'https://app.example.test/auth/verify?token=abc123';

  it('has the agreed subject and contains the link and the expiry wording', () => {
    const mail = signInEmail(link);
    expect(mail.subject).toBe('Your Rallvo sign-in link');
    expect(mail.text).toContain(link);
    expect(mail.text).toContain('15 minutes');
    expect(mail.text).toContain('once');
    expect(mail.html).toContain('15 minutes');
  });

  it('escapes the link in the HTML', () => {
    const mail = signInEmail('https://app.example.test/x?a=1&b="2"<script>');
    expect(mail.html).toContain('a=1&amp;b=&quot;2&quot;&lt;script&gt;');
    expect(mail.html).not.toContain('<script>');
  });
});
