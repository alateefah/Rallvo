import { AGE_RANGES } from '@rallvo/shared';
import { IsBoolean, IsIn, IsOptional, IsString, ValidateIf } from 'class-validator';

const AGE_VALUES = AGE_RANGES.map((a) => a.value);

export class CreateChildDto {
  /** Rules (trim, 1-40 code points) are applied by parseGroupName in the service. */
  @IsString()
  name!: string;

  @IsOptional()
  @ValidateIf((o: CreateChildDto) => o.ageRange !== null)
  @IsIn(AGE_VALUES)
  ageRange?: (typeof AGE_VALUES)[number] | null;

  /** null = the organizer is the guardian. */
  @ValidateIf((o: CreateChildDto) => o.guardianMemberId !== null)
  @IsString()
  guardianMemberId!: string | null;

  /** Must be true; checked in the service so the error carries its own code. */
  @IsOptional()
  @IsBoolean()
  guardianConfirmed?: boolean;
}
