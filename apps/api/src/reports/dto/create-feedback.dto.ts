import { FEEDBACK_COMMENT_MAX, FEEDBACK_RATINGS, type FeedbackRating } from '@rallvo/shared';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateFeedbackDto {
  @IsIn(FEEDBACK_RATINGS)
  rating!: FeedbackRating;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_COMMENT_MAX)
  comment?: string;
}
