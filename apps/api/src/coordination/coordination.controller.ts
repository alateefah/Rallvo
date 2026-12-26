import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { ActivityPage, CoordinationResponse } from '@rallvo/shared';
import type { Response } from 'express';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { CoordinationPushService } from './coordination-push.service';
import { CoordinationService } from './coordination.service';
import { CloseQuestionDto } from './dto/close-question.dto';
import { CloseUpdateDto } from './dto/close-update.dto';
import { CreateQuestionDto } from './dto/create-question.dto';
import { CreateReminderDto } from './dto/create-reminder.dto';
import { CreateReplyDto } from './dto/create-reply.dto';
import { CreateReportDto } from './dto/create-report.dto';
import { CreateUpdateReplyDto } from './dto/create-update-reply.dto';
import { CreateUpdateDto } from './dto/create-update.dto';
import type { CoordinationPushKind } from './dto/push-kind.dto';
import type { Participant } from './dto/participant.dto';
import type { WriteResult } from './dto/write-result.dto';
import { CurrentParticipant } from './participant.decorator';
import { ParticipantGuard } from './participant.guard';

@Controller('outings/:id/coordination')
export class CoordinationController {
  constructor(
    private readonly coordination: CoordinationService,
    private readonly push: CoordinationPushService,
  ) {}

  @Get()
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  get(@CurrentParticipant() participant: Participant): Promise<CoordinationResponse> {
    return this.coordination.read(participant);
  }

  @Get('activity')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  activity(
    @CurrentParticipant() participant: Participant,
    @Query('cursor') cursor: unknown,
  ): Promise<ActivityPage> {
    return this.coordination.activityPage(participant, typeof cursor === 'string' ? cursor : '');
  }

  @Post('reports')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async report(
    @CurrentParticipant() participant: Participant,
    @Body() dto: CreateReportDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.respond(res, await this.coordination.report(participant, dto));
  }

  @Post('questions')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async ask(
    @CurrentParticipant() participant: Participant,
    @Body() dto: CreateQuestionDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.respond(
      res,
      await this.coordination.ask(participant, dto),
      participant,
      'question',
    );
  }

  @Post('questions/:questionId/replies')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async reply(
    @CurrentParticipant() participant: Participant,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: CreateReplyDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.respond(res, await this.coordination.reply(participant, questionId, dto));
  }

  @Post('questions/:questionId/reminders')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async remind(
    @CurrentParticipant() participant: Participant,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: CreateReminderDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    const result = await this.coordination.remind(participant, questionId, dto);
    return this.respond(res, result, participant, 'reminder');
  }

  @Post('questions/:questionId/close')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async close(
    @CurrentParticipant() participant: Participant,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: CloseQuestionDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.respond(res, await this.coordination.close(participant, questionId, dto));
  }

  @Post('updates')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async postUpdate(
    @CurrentParticipant() participant: Participant,
    @Body() dto: CreateUpdateDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    const result = await this.coordination.postUpdate(participant, dto);
    return this.respond(res, result, participant, 'update');
  }

  @Post('updates/:updateId/replies')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async replyToUpdate(
    @CurrentParticipant() participant: Participant,
    @Param('updateId', ParseUUIDPipe) updateId: string,
    @Body() dto: CreateUpdateReplyDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.respond(res, await this.coordination.replyToUpdate(participant, updateId, dto));
  }

  @Post('updates/:updateId/close')
  @UseGuards(OrganizerAppEnabledGuard, ParticipantGuard)
  async closeUpdate(
    @CurrentParticipant() participant: Participant,
    @Param('updateId', ParseUUIDPipe) updateId: string,
    @Body() dto: CloseUpdateDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CoordinationResponse> {
    return this.respond(res, await this.coordination.closeUpdate(participant, updateId, dto));
  }

  private respond(
    res: Response,
    result: WriteResult,
    participant?: Participant,
    pushKind?: CoordinationPushKind,
  ): CoordinationResponse {
    res.status(result.status);
    // The transaction has committed; the push is best effort and never delays the response.
    if (participant && pushKind && result.pushRecipients?.length) {
      this.push.dispatch(participant.outingId, pushKind, result.pushRecipients);
    }
    return result.body;
  }
}
