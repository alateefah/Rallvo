import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmailConfig } from './dto/email-config.dto';
import { EMAIL_PROVIDER, type EmailProvider } from './email-provider';
import { FakeEmailProvider } from './fake-email.provider';
import { SesEmailProvider } from './ses-email.provider';
import { SmtpEmailProvider } from './smtp-email.provider';

@Module({
  providers: [
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): EmailProvider => {
        const email = config.getOrThrow<EmailConfig>('email');
        const from = email.from ?? 'Rallvo <no-reply@localhost>';
        switch (email.provider) {
          case 'fake':
            return new FakeEmailProvider();
          case 'ses':
            return new SesEmailProvider({ from });
          case 'smtp':
            return new SmtpEmailProvider({
              smtpUrl: email.smtpUrl ?? 'smtp://127.0.0.1:1025',
              from,
            });
        }
      },
    },
  ],
  exports: [EMAIL_PROVIDER],
})
export class EmailModule {}
