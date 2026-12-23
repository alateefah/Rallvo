import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateOutingDto {
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  /** IANA name; the shape and existence are checked by the schedule rules, so errors carry a code. */
  @IsString()
  @MaxLength(64)
  timeZone!: string;

  /** Wall-clock time in `timeZone`, `YYYY-MM-DDTHH:mm`. */
  @IsString()
  @MaxLength(32)
  startLocal!: string;

  @IsString()
  @MaxLength(32)
  endLocal!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  destination?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  venueContact?: string;
}
