import { ALERT_OUTCOMES, type AlertCloseBody, type AlertOutcomeValue } from '@rallvo/shared';
import { IsIn, IsUUID } from 'class-validator';

export class CloseAlertDto implements AlertCloseBody {
  @IsIn(ALERT_OUTCOMES)
  outcome!: AlertOutcomeValue;

  @IsUUID()
  clientRef!: string;
}
