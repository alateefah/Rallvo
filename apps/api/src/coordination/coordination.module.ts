import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GroupModule } from '../group/group.module';
import { PushModule } from '../integrations/push/push.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutingsModule } from '../outings/outings.module';
import { ActionLimiter } from './action-limiter';
import { CoordinationPushService } from './coordination-push.service';
import { CoordinationController } from './coordination.controller';
import { CoordinationService } from './coordination.service';
import { ParticipantGuard } from './participant.guard';

@Module({
  imports: [AuthModule, GroupModule, OutingsModule, NotificationsModule, PushModule],
  controllers: [CoordinationController],
  providers: [CoordinationService, CoordinationPushService, ParticipantGuard, ActionLimiter],
  exports: [CoordinationService],
})
export class CoordinationModule {}
