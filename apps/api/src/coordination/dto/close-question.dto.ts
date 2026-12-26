import { QUESTION_OUTCOMES, type CloseBody, type QuestionOutcomeValue } from '@rallvo/shared';
import { IsIn, IsUUID } from 'class-validator';

export class CloseQuestionDto implements CloseBody {
  @IsIn(QUESTION_OUTCOMES)
  outcome!: QuestionOutcomeValue;

  @IsUUID()
  clientRef!: string;
}
