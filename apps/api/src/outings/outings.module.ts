import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CLOCK, systemClock } from '../common/clock';
import { OutingsController } from './outings.controller';
import { OutingsService } from './outings.service';

@Module({
  imports: [AuthModule],
  controllers: [OutingsController],
  providers: [OutingsService, { provide: CLOCK, useValue: systemClock }],
  exports: [OutingsService, CLOCK],
})
export class OutingsModule {}
