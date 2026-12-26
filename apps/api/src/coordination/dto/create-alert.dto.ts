import { QUESTION_TEXT_MAX, type AlertBody } from '@rallvo/shared';
import { IsInt, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator';
import { CleanedText } from './clean-text.transform';

export class CreateAlertDto implements AlertBody {
  @IsUUID()
  childId!: string;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(QUESTION_TEXT_MAX)
  note?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  questionId?: string;

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
