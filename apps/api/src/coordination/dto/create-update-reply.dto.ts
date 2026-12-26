import {
  NOTE_MAX,
  UPDATE_REPLY_KINDS,
  type UpdateReplyBody,
  type UpdateReplyKindValue,
} from '@rallvo/shared';
import { IsIn, IsInt, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator';
import { CleanedText } from './clean-text.transform';

export class CreateUpdateReplyDto implements UpdateReplyBody {
  @IsIn(UPDATE_REPLY_KINDS)
  kind!: UpdateReplyKindValue;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(NOTE_MAX)
  note?: string;

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
