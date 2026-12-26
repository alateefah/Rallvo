import { UPDATE_TEXT_MAX, type UpdateBody } from '@rallvo/shared';
import { IsInt, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { CleanedText } from './clean-text.transform';

export class CreateUpdateDto implements UpdateBody {
  @CleanedText()
  @IsString()
  @MaxLength(UPDATE_TEXT_MAX)
  text!: string;

  @IsInt()
  @Min(0)
  elapsedMs!: number;

  @IsUUID()
  clientRef!: string;
}
