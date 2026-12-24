import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../common/clock';
import { EmailModule } from '../integrations/email/email.module';
import { ContactCleanupTimer } from './contact-cleanup.timer';
import { CONTACT_TOTAL_CAP, CONTACT_TOTAL_LIMIT } from './contact.constants';
import { WindowCap } from './domain/window-cap';
import { ContactController } from './contact.controller';
import { ContactService } from './contact.service';

@Module({
  imports: [EmailModule],
  controllers: [ContactController],
  providers: [
    ContactService,
    ContactCleanupTimer,
    { provide: CLOCK, useValue: systemClock },
    {
      provide: CONTACT_TOTAL_CAP,
      inject: [CLOCK],
      useFactory: (now: () => Date) =>
        new WindowCap(CONTACT_TOTAL_LIMIT.limit, CONTACT_TOTAL_LIMIT.ttl, now),
    },
  ],
})
export class ContactModule {}
