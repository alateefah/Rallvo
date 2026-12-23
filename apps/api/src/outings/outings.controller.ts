import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { CreateOutingDto } from './dto/create-outing.dto';
import type { OutingResponse } from './dto/outing-response.dto';
import { UpdateOutingDto } from './dto/update-outing.dto';
import { OutingsService } from './outings.service';

@Controller('outings')
@UseGuards(OrganizerAppEnabledGuard, SessionGuard)
export class OutingsController {
  constructor(private readonly outings: OutingsService) {}

  @Get()
  list(@CurrentOrganizer() organizer: OrganizerSummary): Promise<OutingResponse[]> {
    return this.outings.list(organizer.id);
  }

  @Post()
  create(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Body() dto: CreateOutingDto,
  ): Promise<OutingResponse> {
    return this.outings.create(organizer.id, dto);
  }

  @Get(':id')
  get(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<OutingResponse> {
    return this.outings.get(organizer.id, id);
  }

  @Patch(':id')
  update(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Body() dto: UpdateOutingDto,
  ): Promise<OutingResponse> {
    return this.outings.update(organizer.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
  ): Promise<void> {
    await this.outings.remove(organizer.id, id);
  }
}
