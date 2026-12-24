import { Body, Controller, HttpCode, Inject, Logger, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import { CONTACT_THROTTLE, CONTACT_TOTAL_CAP } from './contact.constants';
import { ContactService } from './contact.service';
import { WindowCap } from './domain/window-cap';
import { isHoneypotFilled } from './domain/is-honeypot-filled';
import type { ContactResponse } from './dto/contact-response.dto';
import { parseContactRequest } from './parse-contact-request';

@Controller('contact')
export class ContactController {
  private readonly logger = new Logger(ContactController.name);

  constructor(
    private readonly contact: ContactService,
    @Inject(CONTACT_TOTAL_CAP) private readonly totalCap: WindowCap,
  ) {}

  /** Public. The body is typed loosely so the global ValidationPipe skips it; see parseContactRequest. */
  @Post()
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  @Throttle(CONTACT_THROTTLE)
  async submit(@Body() body: Record<string, unknown>): Promise<ContactResponse> {
    if (isHoneypotFilled(body)) {
      this.logger.log({ event: 'contact_honeypot' });
      return { status: 'received' };
    }
    const dto = parseContactRequest(body);
    // After the honeypot and validation, so only enquiries that would be stored use the shared cap.
    if (!this.totalCap.tryTake()) throw new ThrottlerException();
    try {
      await this.contact.submit(dto);
    } catch (error) {
      this.totalCap.release();
      throw error;
    }
    return { status: 'received' };
  }
}
