import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { trimString } from './create-outing.dto';

const notUndefined = (_: unknown, value: unknown) => value !== undefined;

/** Every field is optional. `null` clears destination or venue contact. The schedule fields go together. */
export class UpdateOutingDto {
  @ValidateIf(notUndefined)
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ValidateIf(notUndefined)
  @IsString()
  @MaxLength(64)
  timeZone?: string;

  @ValidateIf(notUndefined)
  @IsString()
  @MaxLength(32)
  startLocal?: string;

  @ValidateIf(notUndefined)
  @IsString()
  @MaxLength(32)
  endLocal?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  destination?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  venueContact?: string | null;
}
