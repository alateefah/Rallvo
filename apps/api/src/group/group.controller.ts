import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { GroupResponse } from '@rallvo/shared';
import { CurrentOrganizer } from '../auth/current-organizer.decorator';
import type { OrganizerSummary } from '../auth/dto/me-response.dto';
import { SessionGuard } from '../auth/session.guard';
import { OrganizerAppEnabledGuard } from '../common/feature-flag.guard';
import { CurrentGroupActor } from './group-actor.decorator';
import { GroupActorGuard } from './group-actor.guard';
import type { GroupActor } from './dto/group-actor.dto';
import { SetCoOrganizerDto } from './dto/set-co-organizer.dto';
import { GroupService } from './group.service';

@Controller('outings/:id')
export class GroupController {
  constructor(private readonly group: GroupService) {}

  @Get('group')
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  get(@Param('id') id: string, @CurrentGroupActor() actor: GroupActor): Promise<GroupResponse> {
    return this.group.readGroup(id, actor);
  }

  @Post('invitation')
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  createInvitation(
    @Param('id') id: string,
    @CurrentGroupActor() actor: GroupActor,
  ): Promise<GroupResponse> {
    return this.group.createInvitation(id, actor);
  }

  @Delete('invitation')
  @HttpCode(200)
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  revokeInvitation(
    @Param('id') id: string,
    @CurrentGroupActor() actor: GroupActor,
  ): Promise<GroupResponse> {
    return this.group.revokeInvitation(id, actor);
  }

  @Post('members/:memberId/approve')
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  approve(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentGroupActor() actor: GroupActor,
  ): Promise<GroupResponse> {
    return this.group.approve(id, memberId, actor);
  }

  @Post('members/:memberId/decline')
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  decline(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentGroupActor() actor: GroupActor,
  ): Promise<GroupResponse> {
    return this.group.decline(id, memberId, actor);
  }

  @Post('requests/decline-all')
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  declineAll(
    @Param('id') id: string,
    @CurrentGroupActor() actor: GroupActor,
  ): Promise<GroupResponse> {
    return this.group.declineAll(id, actor);
  }

  @Delete('members/:memberId')
  @HttpCode(200)
  @UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)
  remove(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentGroupActor() actor: GroupActor,
  ): Promise<GroupResponse> {
    return this.group.removeMember(id, memberId, actor);
  }

  @Put('co-organizer')
  @UseGuards(OrganizerAppEnabledGuard, SessionGuard)
  setCoOrganizer(
    @CurrentOrganizer() organizer: OrganizerSummary,
    @Param('id') id: string,
    @Body() dto: SetCoOrganizerDto,
  ): Promise<GroupResponse> {
    return this.group.setCoOrganizer(organizer.id, id, dto.memberId);
  }
}
