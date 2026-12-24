import { Body, Controller, HttpCode, Logger, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { reportContactHoneypot } from './contact-alerts';
import { CONTACT_THROTTLE } from './contact.constants';
import { ContactService } from './contact.service';
import { isHoneypotFilled } from './domain/is-honeypot-filled';
import type { ContactResponse } from './dto/contact-response.dto';
import { parseContactRequest } from './parse-contact-request';

@Controller('contact')
export class ContactController {
  private readonly logger = new Logger(ContactController.name);

  constructor(private readonly contact: ContactService) {}

  /** Public. The body is typed loosely so the global ValidationPipe skips it; see parseContactRequest. */
  @Post()
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  @Throttle(CONTACT_THROTTLE)
  async submit(@Body() body: Record<string, unknown>): Promise<ContactResponse> {
    if (isHoneypotFilled(body)) {
      this.logger.log({ event: 'contact_honeypot' });
      reportContactHoneypot();
      return { status: 'received' };
    }
    await this.contact.submit(parseContactRequest(body));
    return { status: 'received' };
  }
}
