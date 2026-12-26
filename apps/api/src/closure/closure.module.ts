import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CoordinationModule } from '../coordination/coordination.module';
import { EmailModule } from '../integrations/email/email.module';
import { GroupModule } from '../group/group.module';
import { OutingsModule } from '../outings/outings.module';
import { ClosureController } from './closure.controller';
import { PURGE_RUNNER } from './closure.constants';
import { ClosureService } from './closure.service';
import { PurgeService } from './purge.service';
import { OutingClosureTimer } from './outing-closure.timer';

@Module({
  imports: [AuthModule, GroupModule, OutingsModule, CoordinationModule, EmailModule],
  controllers: [ClosureController],
  providers: [
    ClosureService,
    OutingClosureTimer,
    PurgeService,
    { provide: PURGE_RUNNER, useExisting: PurgeService },
  ],
  exports: [ClosureService, PurgeService],
})
export class ClosureModule {}
