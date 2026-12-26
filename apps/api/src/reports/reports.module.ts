import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClosureModule } from '../closure/closure.module';
import { GroupModule } from '../group/group.module';
import { OutingsModule } from '../outings/outings.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [AuthModule, GroupModule, OutingsModule, ClosureModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
