import { Body, Controller, Get, Header, Param, Post, Redirect, UseGuards } from '@nestjs/common';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { FakeCheckoutRequestDto } from './dto/fake-checkout-request.dto';
import { FakeCheckoutEnabledGuard } from './fake-checkout.guard';
import { FakeCheckoutService } from './fake-checkout.service';

/** Local only: the guard answers 404 unless APP_ENV=local and PAYMENTS_PROVIDER=fake. */
@Controller('test-only/fake-checkout')
@UseGuards(FakeCheckoutEnabledGuard, OrganizerAppEnabledGuard, SessionGuard)
export class FakeCheckoutController {
  constructor(private readonly fakeCheckout: FakeCheckoutService) {}

  @Get(':sessionId')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  // helmet's default (no-referrer) makes the browser send `Origin: null` on the form POST, which
  // the API's Origin check rightly refuses. Same-origin keeps the real Origin for this page only.
  @Header('Referrer-Policy', 'same-origin')
  page(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('sessionId') sessionId: string,
  ): Promise<string> {
    return this.fakeCheckout.page(organizer.id, sessionId);
  }

  @Post(':sessionId')
  @Redirect()
  async complete(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('sessionId') sessionId: string,
    @Body() body: FakeCheckoutRequestDto,
  ): Promise<{ url: string; statusCode: number }> {
    const url = await this.fakeCheckout.complete(organizer.id, sessionId, body.outcome);
    return { url, statusCode: 303 };
  }
}
