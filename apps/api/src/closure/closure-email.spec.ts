import { reportReadyEmail } from './closure-email';

describe('reportReadyEmail', () => {
  const mail = reportReadyEmail('https://rallvo.test/outings');

  it('has the exact subject and links to My outings', () => {
    expect(mail.subject).toBe('Your Rallvo outing report is ready');
    expect(mail.text).toContain('https://rallvo.test/outings');
    expect(mail.html).toContain('href="https://rallvo.test/outings"');
  });

  it('says the report stays for 24 hours, then is deleted', () => {
    expect(mail.text).toContain('It stays in the app for 24 hours, then it is deleted.');
  });

  it('carries no outing details and avoids banned words', () => {
    const all = `${mail.subject} ${mail.text} ${mail.html}`.toLowerCase();
    for (const w of ['safe', 'tracked', 'guaranteed', 'found', 'monitor']) {
      expect(all).not.toMatch(new RegExp(`\\b${w}\\b`));
    }
  });

  it('escapes the link in html', () => {
    expect(reportReadyEmail('https://x.test/?a=1&b="2"').html).toContain('a=1&amp;b=&quot;2&quot;');
  });
});
