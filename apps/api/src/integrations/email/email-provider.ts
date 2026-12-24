import type { SendEmail } from './dto/send-email.dto';

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export interface EmailProvider {
  send(msg: SendEmail): Promise<void>;
}
