import { Logger } from '@nestjs/common';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import * as nodemailer from 'nodemailer';
import { FakeEmailProvider } from './fake-email.provider';
import { SesEmailProvider } from './ses-email.provider';
import { SmtpEmailProvider } from './smtp-email.provider';
import { signInEmail } from './email-templates';

jest.mock('nodemailer');
jest.mock('@aws-sdk/client-sesv2', () => {
  const actual = jest.requireActual('@aws-sdk/client-sesv2');
  return { ...actual, SESv2Client: jest.fn() };
});

const LINK = 'https://app.example.test/auth/verify?token=secret-token-value';
const TO = 'person@example.test';
const REPLY_TO = 'pilot@example.com';
const PLAIN = { to: TO, subject: 'New enquiry', text: 'Plain body', replyTo: REPLY_TO };
const msg = () => ({ to: TO, ...signInEmail(LINK) });

describe('email providers', () => {
  const logged: unknown[] = [];
  const capture = (...args: unknown[]) => void logged.push(args);

  beforeEach(() => {
    logged.length = 0;
    for (const m of ['log', 'warn', 'error', 'debug', 'verbose']) {
      jest.spyOn(Logger.prototype, m as 'log').mockImplementation(capture);
    }
  });
  afterEach(() => jest.restoreAllMocks());

  const expectNothingSensitiveLogged = () => {
    const out = JSON.stringify(logged);
    expect(out).not.toContain('secret-token-value');
    expect(out).not.toContain(TO);
    expect(out).not.toContain('sign-in link');
    expect(out).not.toContain(REPLY_TO);
  };

  it('SMTP sends through nodemailer using smtpUrl and from, without logging content', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    const provider = new SmtpEmailProvider({
      smtpUrl: 'smtp://127.0.0.1:1025',
      from: 'Rallvo <no-reply@example.test>',
    });
    await provider.send(msg());
    expect(sendMail.mock.calls[0][0]).toHaveProperty('html', expect.stringContaining('15 minutes'));
    expect(nodemailer.createTransport).toHaveBeenCalledWith('smtp://127.0.0.1:1025');
    expect(sendMail).toHaveBeenCalledWith({
      from: 'Rallvo <no-reply@example.test>',
      to: TO,
      subject: 'Your Rallvo sign-in link',
      text: expect.stringContaining(LINK),
      html: expect.stringContaining('15 minutes'),
    });
    expectNothingSensitiveLogged();
  });

  it('SES sends a SendEmailCommand through a mocked client, without logging content', async () => {
    const send = jest.fn().mockResolvedValue({});
    (SESv2Client as unknown as jest.Mock).mockImplementation(() => ({ send }));
    const provider = new SesEmailProvider({ from: 'no-reply@example.test' });
    await provider.send(msg());
    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0][0] as SendEmailCommand;
    expect(command).toBeInstanceOf(SendEmailCommand);
    expect(command.input.FromEmailAddress).toBe('no-reply@example.test');
    expect(command.input.Destination?.ToAddresses).toEqual([TO]);
    expect(command.input.Content?.Simple?.Subject?.Data).toBe('Your Rallvo sign-in link');
    expect(command.input.Content?.Simple?.Body?.Text?.Data).toContain(LINK);
    expectNothingSensitiveLogged();
  });

  it('SMTP sends text only, with Reply-To, when no html is given', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    const from = 'Rallvo <no-reply@example.test>';
    await new SmtpEmailProvider({ smtpUrl: 'smtp://127.0.0.1:1025', from }).send(PLAIN);
    expect(sendMail).toHaveBeenCalledWith({
      from,
      to: TO,
      subject: 'New enquiry',
      text: 'Plain body',
      replyTo: REPLY_TO,
    });
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty('html');
    expectNothingSensitiveLogged();
  });

  it('SES sends a Text body only, with ReplyToAddresses, when no html is given', async () => {
    const send = jest.fn().mockResolvedValue({});
    (SESv2Client as unknown as jest.Mock).mockImplementation(() => ({ send }));
    await new SesEmailProvider({ from: 'no-reply@example.test' }).send(PLAIN);
    const command = send.mock.calls[0][0] as SendEmailCommand;
    expect(command.input.Content?.Simple?.Body).toEqual({
      Text: { Data: 'Plain body', Charset: 'UTF-8' },
    });
    expect(command.input.Content?.Simple?.Body).not.toHaveProperty('Html');
    expect(command.input.ReplyToAddresses).toEqual([REPLY_TO]);
    expectNothingSensitiveLogged();
  });

  it('sign-in emails carry no Reply-To', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    await new SmtpEmailProvider({ smtpUrl: 'smtp://x', from: 'a@example.test' }).send(msg());
    expect(sendMail.mock.calls[0][0]).not.toHaveProperty('replyTo');
    const send = jest.fn().mockResolvedValue({});
    (SESv2Client as unknown as jest.Mock).mockImplementation(() => ({ send }));
    await new SesEmailProvider({ from: 'a@example.test' }).send(msg());
    const input = (send.mock.calls[0][0] as SendEmailCommand).input;
    expect(input).not.toHaveProperty('ReplyToAddresses');
    expect(input.Content?.Simple?.Body?.Html?.Data).toContain('15 minutes');
  });

  it('Fake does not log content', async () => {
    await new FakeEmailProvider().send(msg());
    expectNothingSensitiveLogged();
  });

  it('SES and SMTP do not log content when sending fails', async () => {
    const boom = new Error('network down');
    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      sendMail: jest.fn().mockRejectedValue(boom),
    });
    (SESv2Client as unknown as jest.Mock).mockImplementation(() => ({
      send: jest.fn().mockRejectedValue(boom),
    }));
    await expect(
      new SmtpEmailProvider({ smtpUrl: 'smtp://x', from: 'a@example.test' }).send(msg()),
    ).rejects.toThrow('network down');
    await expect(new SesEmailProvider({ from: 'a@example.test' }).send(msg())).rejects.toThrow(
      'network down',
    );
    expectNothingSensitiveLogged();
  });
});
