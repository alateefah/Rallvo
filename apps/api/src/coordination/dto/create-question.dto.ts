import { QUESTION_TEXT_MAX, type QuestionBody } from '@rallvo/shared';
import { IsInt, ValidateIf, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { CleanedText } from './clean-text.transform';

export class CreateQuestionDto implements QuestionBody {
  @IsUUID()
  childId!: string;

  @ValidateIf((_, v) => v !== undefined)
  @CleanedText()
  @IsString()
  @MaxLength(QUESTION_TEXT_MAX)
  text?: string;

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
