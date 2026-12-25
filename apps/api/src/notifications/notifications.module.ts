import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GroupModule } from '../group/group.module';
import { OutingsModule } from '../outings/outings.module';
import { PushModule } from '../integrations/push/push.module';
import { GuestNotificationsController } from './guest-notifications.controller';
import { NotificationsService } from './notifications.service';
import { OrganizerNotificationsController } from './organizer-notifications.controller';
import { TestLimiter } from './test-limiter';

@Module({
  imports: [AuthModule, GroupModule, OutingsModule, PushModule],
  controllers: [GuestNotificationsController, OrganizerNotificationsController],
  providers: [NotificationsService, TestLimiter],
  exports: [NotificationsService],
})
export class NotificationsModule {}
