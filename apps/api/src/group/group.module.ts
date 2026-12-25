import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../integrations/push/push.module';
import { OutingsModule } from '../outings/outings.module';
import { ChildrenController } from './children.controller';
import { ChildrenService } from './children.service';
import { GuestAccessService } from './guest-access.service';
import { GuestController } from './guest.controller';
import { InvitationsController } from './invitations.controller';
import { GroupActorGuard } from './group-actor.guard';
import { GroupController } from './group.controller';
import { GroupService } from './group.service';
import { GuestSessionsService } from './guest-sessions.service';

@Module({
  imports: [AuthModule, OutingsModule, PushModule],
  controllers: [GroupController, ChildrenController, InvitationsController, GuestController],
  providers: [
    GroupService,
    ChildrenService,
    GuestSessionsService,
    GuestAccessService,
    GroupActorGuard,
  ],
  exports: [GroupService, GuestSessionsService, GroupActorGuard],
})
export class GroupModule {}
