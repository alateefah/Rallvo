import { contactNotificationEmail } from './contact-emails';

const base = {
  id: 'id-1',
  name: 'Test <b>Person</b>\r\nInjected',
  organisation: 'Splash Bay',
  email: 'pilot@example.com',
  message: 'Line 1\nLine 2' as string | null,
};

describe('contactNotificationEmail', () => {
  it('builds a plain-text enquiry email', () => {
    const mail = contactNotificationEmail(base);
    expect(mail.subject).toBe('New pilot enquiry');
    expect(mail.text).toBe(
      [
        'New pilot enquiry',
        '',
        'Name: Test <b>Person</b> Injected',
        'Organisation: Splash Bay',
        'Email: pilot@example.com',
        'Message:',
        'Line 1\nLine 2',
        '',
        'Enquiry id: id-1',
      ].join('\n'),
    );
    expect(mail).not.toHaveProperty('html');
  });

  it('reads (none) with no block when message is null', () => {
    const mail = contactNotificationEmail({ ...base, message: null });
    expect(mail.text).toBe(
      [
        'New pilot enquiry',
        '',
        'Name: Test <b>Person</b> Injected',
        'Organisation: Splash Bay',
        'Email: pilot@example.com',
        'Message: (none)',
        '',
        'Enquiry id: id-1',
      ].join('\n'),
    );
  });

  it('sanitises email and organisation line breaks in the body', () => {
    const mail = contactNotificationEmail({
      ...base,
      organisation: 'Splash\r\nBcc: a@example.com',
      email: 'pilot@example.com\u2028Bcc: b@example.com',
    });
    expect(mail.text).toContain('Organisation: Splash Bcc: a@example.com\n');
    expect(mail.text).toContain('Email: pilot@example.com Bcc: b@example.com\n');
  });
});
