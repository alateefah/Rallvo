import { Body, Controller, Delete, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import type { GroupResponse } from '@rallvo/shared';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { ChildrenService } from './children.service';
import { CreateChildDto } from './dto/create-child.dto';
import { UpdateChildDto } from './dto/update-child.dto';

@Controller('outings/:id/children')
@UseGuards(OrganizerAppEnabledGuard, SessionGuard)
export class ChildrenController {
  constructor(private readonly children: ChildrenService) {}

  @Post()
  create(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Body() dto: CreateChildDto,
  ): Promise<GroupResponse> {
    return this.children.create(organizer.id, id, dto);
  }

  @Patch(':childId')
  update(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Param('childId') childId: string,
    @Body() dto: UpdateChildDto,
  ): Promise<GroupResponse> {
    return this.children.update(organizer.id, id, childId, dto);
  }

  @Delete(':childId')
  @HttpCode(200)
  remove(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Param('childId') childId: string,
  ): Promise<GroupResponse> {
    return this.children.remove(organizer.id, id, childId);
  }
}
