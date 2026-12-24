import { CONTACT_LIMITS } from '@rallvo/shared';
import { validateContact, type ContactInput } from './contact-validation';

const valid: ContactInput = {
  name: 'Sam Lee',
  email: 'sam@example.com',
  organisation: 'Example Resort',
  message: '',
  website: '',
};

describe('validateContact', () => {
  it('requires name, email and organisation', () => {
    const expected = {
      name: 'Enter your name.',
      email: 'Enter your email so we can reply.',
      organisation: 'Enter your resort or attraction.',
    };
    expect(validateContact({ ...valid, name: '', email: '', organisation: '' })).toEqual(expected);
    expect(validateContact({ ...valid, name: '   ', email: '   ', organisation: '   ' })).toEqual(
      expected,
    );
  });

  it('rejects an invalid email', () => {
    expect(validateContact({ ...valid, email: 'a@b' })).toEqual({
      email: 'Enter a valid email address.',
    });
  });

  it('accepts valid input, with or without a message', () => {
    expect(validateContact(valid)).toEqual({});
    expect(validateContact({ ...valid, message: 'Hello' })).toEqual({});
  });

  it('reports values over the length limits', () => {
    const errors = validateContact({
      name: 'a'.repeat(CONTACT_LIMITS.name + 1),
      email: 'a@example.com',
      organisation: 'b'.repeat(CONTACT_LIMITS.organisation + 1),
      message: 'c'.repeat(CONTACT_LIMITS.message + 1),
      website: '',
    });
    expect(errors).toEqual({
      name: `Use ${CONTACT_LIMITS.name} characters or fewer.`,
      organisation: `Use ${CONTACT_LIMITS.organisation} characters or fewer.`,
      message: `Use ${CONTACT_LIMITS.message} characters or fewer.`,
    });
  });
});
