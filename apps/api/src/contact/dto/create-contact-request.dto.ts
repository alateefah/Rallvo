import { CONTACT_LIMITS } from '@rallvo/shared';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  EMAIL_REQUIRED,
  EMAIL_TOO_LONG,
  MESSAGE_INVALID,
  MESSAGE_TOO_LONG,
  NAME_REQUIRED,
  NAME_TOO_LONG,
  ORGANISATION_REQUIRED,
  ORGANISATION_TOO_LONG,
} from '../contact.constants';

/** Trims strings only; any other value is left for `IsString` to reject. */
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
/** A blank or null optional value counts as absent. */
const trimToUndefined = ({ value }: { value: unknown }): unknown => {
  const trimmed = trim({ value });
  return trimmed === '' || trimmed === null ? undefined : trimmed;
};

export class CreateContactRequestDto {
  @Transform(trim)
  @IsString({ message: NAME_REQUIRED })
  @IsNotEmpty({ message: NAME_REQUIRED })
  @MaxLength(CONTACT_LIMITS.name, { message: NAME_TOO_LONG })
  name!: string;

  @Transform(trim)
  @IsString({ message: EMAIL_REQUIRED })
  @IsNotEmpty({ message: EMAIL_REQUIRED })
  @MaxLength(CONTACT_LIMITS.email, { message: EMAIL_TOO_LONG })
  email!: string;

  @Transform(trim)
  @IsString({ message: ORGANISATION_REQUIRED })
  @IsNotEmpty({ message: ORGANISATION_REQUIRED })
  @MaxLength(CONTACT_LIMITS.organisation, { message: ORGANISATION_TOO_LONG })
  organisation!: string;

  @Transform(trimToUndefined)
  @IsOptional()
  @IsString({ message: MESSAGE_INVALID })
  @MaxLength(CONTACT_LIMITS.message, { message: MESSAGE_TOO_LONG })
  message?: string;

  /** Honeypot: a filled value is handled before validation, so this only whitelists the key. */
  @IsOptional()
  @IsString()
  website?: string;
}
