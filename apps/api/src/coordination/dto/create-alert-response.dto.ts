import {
  ALERT_RESPONSE_KINDS,
  OBSERVED_MINUTES,
  PLACE_MAX,
  STAFF_NOTE_MAX,
  type AlertResponseBody,
  type AlertResponseKindValue,
} from '@rallvo/shared';
import { IsIn, IsInt, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator';
import { isAlertReportKind } from '../domain/alert-report-kind';
import { AbsentUnless } from './absent-unless';
import { CleanedText } from './clean-text.transform';

export class CreateAlertResponseDto implements AlertResponseBody {
  @IsIn(ALERT_RESPONSE_KINDS)
  kind!: AlertResponseKindValue;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(PLACE_MAX)
  @AbsentUnless<CreateAlertResponseDto>(
    (o) => isAlertReportKind(o.kind),
    'place is not allowed here',
  )
  place?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsIn(OBSERVED_MINUTES)
  @AbsentUnless<CreateAlertResponseDto>(
    (o) => o.kind === 'saw_earlier',
    'observedMinutesAgo is only allowed with saw_earlier',
  )
  observedMinutesAgo?: AlertResponseBody['observedMinutesAgo'];

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(STAFF_NOTE_MAX)
  @AbsentUnless<CreateAlertResponseDto>(
    (o) => o.kind === 'staff_contacted',
    'note is only allowed with staff_contacted',
  )
  note?: string;

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
