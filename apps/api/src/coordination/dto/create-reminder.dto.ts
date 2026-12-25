import type { ReminderBody } from '@rallvo/shared';
import { IsUUID } from 'class-validator';

export class CreateReminderDto implements ReminderBody {
  @IsUUID()
  clientRef!: string;
}
