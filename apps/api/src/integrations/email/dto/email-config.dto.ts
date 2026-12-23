export interface EmailConfig {
  provider: 'smtp' | 'ses' | 'fake';
  from: string | undefined;
  smtpUrl: string | undefined;
}
