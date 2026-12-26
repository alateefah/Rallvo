import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GroupModule } from '../group/group.module';
import { PushModule } from '../integrations/push/push.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutingsModule } from '../outings/outings.module';
import { ActionLimiter } from './action-limiter';
import { AlertLimiter } from './alert-limiter';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';
import { CoordinationPushService } from './coordination-push.service';
import { CoordinationController } from './coordination.controller';
import { CoordinationService } from './coordination.service';
import { ParticipantGuard } from './participant.guard';
import { PushReceiptsController } from './push-receipts.controller';
import { PushReceiptsService } from './push-receipts.service';
import { ReceiptLimiter } from './receipt-limiter';

@Module({
  imports: [AuthModule, GroupModule, OutingsModule, NotificationsModule, PushModule],
  controllers: [CoordinationController, AlertsController, PushReceiptsController],
  providers: [
    CoordinationService,
    AlertsService,
    CoordinationPushService,
    ParticipantGuard,
    ActionLimiter,
    AlertLimiter,
    ReceiptLimiter,
    PushReceiptsService,
  ],
  exports: [CoordinationService, CoordinationPushService],
})
export class CoordinationModule {}
