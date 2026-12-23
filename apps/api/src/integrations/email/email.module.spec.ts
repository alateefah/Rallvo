import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { EMAIL_PROVIDER } from './email-provider';
import { EmailModule } from './email.module';
import { FakeEmailProvider } from './fake-email.provider';
import { SesEmailProvider } from './ses-email.provider';
import { SmtpEmailProvider } from './smtp-email.provider';

jest.mock('nodemailer', () => ({ createTransport: jest.fn(() => ({})) }));
jest.mock('@aws-sdk/client-sesv2', () => ({
  ...jest.requireActual('@aws-sdk/client-sesv2'),
  SESv2Client: jest.fn(() => ({})),
}));

const providerFor = async (provider: 'smtp' | 'ses' | 'fake') => {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        isGlobal: true,
        load: [() => ({ email: { provider, from: 'a@example.test', smtpUrl: 'smtp://x' } })],
      }),
      EmailModule,
    ],
  }).compile();
  return moduleRef.get(EMAIL_PROVIDER);
};

describe('EmailModule', () => {
  it.each([
    ['smtp', SmtpEmailProvider],
    ['ses', SesEmailProvider],
    ['fake', FakeEmailProvider],
  ] as const)('picks the %s provider', async (name, cls) => {
    expect(await providerFor(name)).toBeInstanceOf(cls);
  });
});
