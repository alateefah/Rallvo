import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../common/clock';
import { EmailModule } from '../integrations/email/email.module';
import { ContactCleanupTimer } from './contact-cleanup.timer';
import { ContactController } from './contact.controller';
import { ContactService } from './contact.service';

@Module({
  imports: [EmailModule],
  controllers: [ContactController],
  providers: [ContactService, ContactCleanupTimer, { provide: CLOCK, useValue: systemClock }],
})
export class ContactModule {}
