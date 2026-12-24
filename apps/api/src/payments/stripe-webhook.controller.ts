import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Inject,
  Post,
  RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import {
  InvalidSignatureError,
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../integrations/stripe/payment-provider';
import { WebhookService } from './webhook.service';

/** No session guard and no Origin check: the Stripe signature is the authentication. */
@Controller('payments/stripe')
@UseGuards(OrganizerAppEnabledGuard)
export class StripeWebhookController {
  constructor(
    private readonly webhook: WebhookService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ): Promise<void> {
    if (!req.rawBody || !signature) throw new BadRequestException('Invalid webhook');
    let event;
    try {
      event = await this.provider.verifyWebhook(req.rawBody, signature);
    } catch (error) {
      // Any other failure (a PaymentIntent lookup) is a 500, so Stripe retries.
      if (error instanceof InvalidSignatureError) throw new BadRequestException('Invalid webhook');
      throw error;
    }
    await this.webhook.handle(event);
  }
}
