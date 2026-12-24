import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { CheckoutService } from './checkout.service';
import { CheckoutRequestDto } from './dto/checkout-request.dto';
import type { CheckoutResponse } from './dto/checkout-response.dto';
import type { PaymentsModeResponse } from './dto/payments-mode.dto';

@Controller()
@UseGuards(OrganizerAppEnabledGuard)
export class PaymentsController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly config: ConfigService,
  ) {}

  @Post('outings/:id/checkout')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  start(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    // Never read: the pipe rejects any field in it (price, currency, Price ID).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    @Body() _body: CheckoutRequestDto,
  ): Promise<CheckoutResponse> {
    return this.checkout.start(organizer.id, id);
  }

  @Post('outings/:id/checkout/cancel')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  async cancel(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<void> {
    await this.checkout.cancel(organizer.id, id);
  }

  /** Public: lets the web show a "test payments" banner. */
  @Get('payments/mode')
  mode(): PaymentsModeResponse {
    return { mode: this.config.get<string>('stripe.mode') === 'live' ? 'live' : 'test' };
  }
}
