import { Injectable } from '@nestjs/common';
import type { SendEmail } from './dto/send-email.dto';
import type { EmailProvider } from './email-provider';

/** In-memory provider for tests and local runs. It never logs message content. */
@Injectable()
export class FakeEmailProvider implements EmailProvider {
  readonly sent: SendEmail[] = [];

  async send(msg: SendEmail): Promise<void> {
    this.sent.push(msg);
  }

  /** The first URL in the text of the latest message sent to `email`. */
  lastLinkTo(email: string): string | undefined {
    for (let i = this.sent.length - 1; i >= 0; i--) {
      const m = this.sent[i];
      if (m && m.to === email) return m.text.match(/https?:\/\/\S+/)?.[0];
    }
    return undefined;
  }
}
