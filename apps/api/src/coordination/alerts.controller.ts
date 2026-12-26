import { Body, Controller, Param, ParseUUIDPipe, Post, Res, UseGuards } from '@nestjs/common';
import type { CoordinationResponse } from '@rallvo/shared';
import type { Response } from 'express';
import { OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard } from '../common/feature-flag.guard';
import { AlertsService } from './alerts.service';
import { CoordinationPushService } from './coordination-push.service';
import { CloseAlertDto } from './dto/close-alert.dto';
import { CreateAlertResponseDto } from './dto/create-alert-response.dto';
import { CreateAlertDto } from './dto/create-alert.dto';
import type { Participant } from './dto/participant.dto';
import type { WriteResult } from './dto/write-result.dto';
import { CurrentParticipant } from './participant.decorator';
import { ParticipantGuard } from './participant.guard';

@Controller('outings/:id/coordination/alerts')
@UseGuards(OrganizerAppEnabledGuard, UrgentAlertsEnabledGuard, ParticipantGuard)
export class AlertsController {
  constructor(
    private readonly alerts: AlertsService,
    private readonly push: CoordinationPushService,
  ) {}

  @Post()
  async raise(
    @CurrentParticipant() participant: Participant,
    @Body() dto: CreateAlertDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.finish(res, participant, await this.alerts.raise(participant, dto));
  }

  @Post(':alertId/responses')
  async respond(
    @CurrentParticipant() participant: Participant,
    @Param('alertId', ParseUUIDPipe) alertId: string,
    @Body() dto: CreateAlertResponseDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.finish(res, participant, await this.alerts.respond(participant, alertId, dto));
  }

  @Post(':alertId/close')
  async close(
    @CurrentParticipant() participant: Participant,
    @Param('alertId', ParseUUIDPipe) alertId: string,
    @Body() dto: CloseAlertDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.finish(res, participant, await this.alerts.close(participant, alertId, dto));
  }

  private finish(
    res: Response,
    participant: Participant,
    result: WriteResult,
  ): CoordinationResponse {
    res.status(result.status);
    // The transaction has committed; the push is best effort and never delays the response.
    if (result.push && result.pushRecipients?.length) {
      this.push.dispatchAlert(participant.outingId, result.push, result.pushRecipients);
    }
    return result.body;
  }
}
