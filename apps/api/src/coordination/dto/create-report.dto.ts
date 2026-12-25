import {
  OBSERVED_MINUTES,
  PLACE_MAX,
  REPORT_KINDS,
  type ReportBody,
  type ReportKindValue,
} from '@rallvo/shared';
import { IsIn, IsInt, ValidateIf, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { isPlaceKind } from '../domain/place-kind';
import { AbsentUnless } from './absent-unless';
import { CleanedText } from './clean-text.transform';

export class CreateReportDto implements ReportBody {
  @IsUUID()
  childId!: string;

  @IsIn(REPORT_KINDS)
  kind!: ReportKindValue;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(PLACE_MAX)
  @AbsentUnless<CreateReportDto>((o) => isPlaceKind(o.kind), 'place is not allowed here')
  place?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsIn(OBSERVED_MINUTES)
  @AbsentUnless<CreateReportDto>(
    (o) => o.kind === 'saw_earlier',
    'observedMinutesAgo is only allowed with saw_earlier',
  )
  observedMinutesAgo?: ReportBody['observedMinutesAgo'];

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
