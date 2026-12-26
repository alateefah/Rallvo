import {
  NOTE_MAX,
  OBSERVED_MINUTES,
  PLACE_MAX,
  REPLY_KINDS,
  type ReplyBody,
  type ReplyKindValue,
} from '@rallvo/shared';
import { IsIn, IsInt, ValidateIf, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { isPlaceKind } from '../domain/place-kind';
import { AbsentUnless } from './absent-unless';
import { CleanedText } from './clean-text.transform';

export class CreateReplyDto implements ReplyBody {
  @IsIn(REPLY_KINDS)
  kind!: ReplyKindValue;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(NOTE_MAX)
  note?: string;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(PLACE_MAX)
  @AbsentUnless<CreateReplyDto>((o) => isPlaceKind(o.kind), 'place is not allowed here')
  place?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsIn(OBSERVED_MINUTES)
  @AbsentUnless<CreateReplyDto>(
    (o) => o.kind === 'saw_earlier',
    'observedMinutesAgo is only allowed with saw_earlier',
  )
  observedMinutesAgo?: ReplyBody['observedMinutesAgo'];

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
