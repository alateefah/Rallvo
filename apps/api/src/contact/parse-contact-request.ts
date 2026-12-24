import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { normalizeEmail } from '../auth/domain/normalize-email';
import {
  CONTACT_FIELDS_MESSAGE,
  CONTACT_INVALID_MESSAGE,
  EMAIL_INVALID,
} from './contact.constants';
import type { ContactFieldErrors } from './dto/contact-field-errors.dto';
import { CreateContactRequestDto } from './dto/create-contact-request.dto';

const FIELDS = ['name', 'email', 'organisation', 'message'] as const;
const KNOWN_KEYS: readonly string[] = [...FIELDS, 'website'];
/** Which failed rule to show first when a field breaks several. */
const RULE_ORDER = ['isString', 'isNotEmpty', 'maxLength'];

function firstMessage(error: ValidationError): string | undefined {
  const constraints = error.constraints ?? {};
  const rule = RULE_ORDER.find((r) => r in constraints) ?? Object.keys(constraints)[0];
  return rule === undefined ? undefined : constraints[rule];
}

/**
 * Validates a contact body by hand, so the honeypot check can run before it and so errors come
 * back per field. Throws 400 `{ message, fields }`; a body of the wrong shape gets a plain 400.
 */
export function parseContactRequest(body: unknown): CreateContactRequestDto {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException(CONTACT_INVALID_MESSAGE);
  }
  const dto = plainToInstance(CreateContactRequestDto, body);
  const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.some((e) => !KNOWN_KEYS.includes(e.property))) {
    throw new BadRequestException(CONTACT_INVALID_MESSAGE);
  }
  const fields: ContactFieldErrors = {};
  for (const error of errors) {
    const field = FIELDS.find((f) => f === error.property);
    const message = firstMessage(error);
    if (field && message) fields[field] = message;
  }
  // Only a string that passed IsString / IsNotEmpty / MaxLength reaches normalizeEmail.
  if (fields.email === undefined) {
    try {
      dto.email = normalizeEmail(dto.email);
    } catch {
      fields.email = EMAIL_INVALID;
    }
  }
  if (errors.length > 0 || Object.keys(fields).length > 0) {
    throw new BadRequestException({ message: CONTACT_FIELDS_MESSAGE, fields });
  }
  return dto;
}
