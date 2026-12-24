import { Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { SmtpEmailOptions } from './dto/email-provider-options.dto';
import type { SendEmail } from './dto/send-email.dto';
import type { EmailProvider } from './email-provider';

/** SMTP via nodemailer. Locally this is Mailpit (smtp://127.0.0.1:1025). */
export class SmtpEmailProvider implements EmailProvider {
  private readonly logger = new Logger(SmtpEmailProvider.name);
  private readonly transport: nodemailer.Transporter;

  constructor(private readonly options: SmtpEmailOptions) {
    this.transport = nodemailer.createTransport(options.smtpUrl);
  }

  async send(msg: SendEmail): Promise<void> {
    await this.transport.sendMail({
      from: this.options.from,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      ...(msg.html !== undefined && { html: msg.html }),
      ...(msg.replyTo !== undefined && { replyTo: msg.replyTo }),
    });
    this.logger.log({ event: 'email_sent', provider: 'smtp' });
  }
}
