import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { OutingReport } from '@rallvo/shared';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { ReportsService } from './reports.service';

/** Owner-only: the organizer's own session. Never the group guards (they admit co-organizers). */
@Controller('outings')
@UseGuards(OrganizerAppEnabledGuard, SessionGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get(':id/report')
  @Header('Cache-Control', 'no-store')
  get(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<OutingReport> {
    return this.reports.getReport(organizer.id, id);
  }

  @Get(':id/report.pdf')
  @Header('Cache-Control', 'no-store')
  async pdf(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<StreamableFile> {
    // The type and disposition are set by StreamableFile, so only a successful response carries
    // them; an error answer stays JSON.
    return new StreamableFile(await this.reports.getPdf(organizer.id, id), {
      type: 'application/pdf',
      disposition: 'attachment; filename="rallvo-report.pdf"',
    });
  }

  @Delete(':id/report')
  @HttpCode(204)
  async remove(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<void> {
    await this.reports.deleteNow(organizer.id, id);
  }

  @Post(':id/feedback')
  @HttpCode(204)
  async feedback(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Body() dto: CreateFeedbackDto,
  ): Promise<void> {
    await this.reports.submitFeedback(organizer.id, id, dto);
  }
}
