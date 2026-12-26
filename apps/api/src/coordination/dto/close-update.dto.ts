import type { UpdateCloseBody } from '@rallvo/shared';
import { IsUUID } from 'class-validator';

export class CloseUpdateDto implements UpdateCloseBody {
  @IsUUID()
  clientRef!: string;
}
