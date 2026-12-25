import { AGE_RANGES } from '@rallvo/shared';
import { IsBoolean, IsIn, IsOptional, IsString, ValidateIf } from 'class-validator';

const AGE_VALUES = AGE_RANGES.map((a) => a.value);

export class UpdateChildDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @ValidateIf((o: UpdateChildDto) => o.ageRange !== null)
  @IsIn(AGE_VALUES)
  ageRange?: (typeof AGE_VALUES)[number] | null;

  @IsOptional()
  @IsString()
  guardianMemberId?: string | null;

  @IsOptional()
  @IsBoolean()
  guardianConfirmed?: boolean;
}
