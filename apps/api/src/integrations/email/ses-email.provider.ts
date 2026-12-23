import { Logger } from '@nestjs/common';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import type { SesEmailOptions } from './dto/email-provider-options.dto';
import type { SendEmail } from './dto/send-email.dto';
import type { EmailProvider } from './email-provider';

/** Amazon SES. Region and credentials come from the default AWS SDK resolution. */
export class SesEmailProvider implements EmailProvider {
  private readonly logger = new Logger(SesEmailProvider.name);
  private readonly client = new SESv2Client({});

  constructor(private readonly options: SesEmailOptions) {}

  async send(msg: SendEmail): Promise<void> {
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: this.options.from,
        Destination: { ToAddresses: [msg.to] },
        ...(msg.replyTo !== undefined && { ReplyToAddresses: [msg.replyTo] }),
        Content: {
          Simple: {
            Subject: { Data: msg.subject, Charset: 'UTF-8' },
            Body: {
              Text: { Data: msg.text, Charset: 'UTF-8' },
              ...(msg.html !== undefined && {
                Html: { Data: msg.html, Charset: 'UTF-8' },
              }),
            },
          },
        },
      }),
    );
    this.logger.log({ event: 'email_sent', provider: 'ses' });
  }
}
