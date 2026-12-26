import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard } from '../common/feature-flag.guard';
import { PushReceiptsService } from './push-receipts.service';

/** No cookie or login: the one-time token is the proof. Always 204. */
@Controller('push/receipts')
@UseGuards(OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard)
export class PushReceiptsController {
  constructor(private readonly receipts: PushReceiptsService) {}

  @Post()
  @HttpCode(204)
  async receive(@Body() body: unknown): Promise<void> {
    await this.receipts.record(body);
  }
}
