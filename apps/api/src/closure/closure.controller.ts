import { Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import type { OutingResponse } from '../outings/dto/outing-response.dto';
import { ClosureService } from './closure.service';

@Controller('outings')
@UseGuards(OrganizerAppEnabledGuard, SessionGuard)
export class ClosureController {
  constructor(private readonly closure: ClosureService) {}

  @Post(':id/end')
  @HttpCode(200)
  end(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<OutingResponse> {
    return this.closure.endNow(organizer.id, id);
  }
}
