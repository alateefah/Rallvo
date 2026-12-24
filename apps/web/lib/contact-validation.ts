import { CONTACT_LIMITS } from '@rallvo/shared';

export type ContactField = 'name' | 'email' | 'organisation' | 'message';

export interface ContactInput {
  name: string;
  email: string;
  organisation: string;
  message: string;
  /** The honeypot. Sent to the API as `website`. */
  website: string;
}

export type ContactErrors = Partial<Record<ContactField, string>>;

/** Same pattern as the API's normalizeEmail. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

const tooLong = (limit: number): string => `Use ${limit} characters or fewer.`;

export function validateContact(input: ContactInput): ContactErrors {
  const errors: ContactErrors = {};
  const name = input.name.trim();
  const email = input.email.trim();
  const organisation = input.organisation.trim();
  const message = input.message.trim();

  if (!name) errors.name = 'Enter your name.';
  else if (name.length > CONTACT_LIMITS.name) errors.name = tooLong(CONTACT_LIMITS.name);

  if (!email) errors.email = 'Enter your email so we can reply.';
  else if (email.length > CONTACT_LIMITS.email) errors.email = tooLong(CONTACT_LIMITS.email);
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'Enter a valid email address.';

  if (!organisation) errors.organisation = 'Enter your resort or attraction.';
  else if (organisation.length > CONTACT_LIMITS.organisation)
    errors.organisation = tooLong(CONTACT_LIMITS.organisation);

  if (message.length > CONTACT_LIMITS.message) errors.message = tooLong(CONTACT_LIMITS.message);

  return errors;
}
