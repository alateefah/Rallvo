import { BadRequestException } from '@nestjs/common';
import { isHoneypotFilled } from './domain/is-honeypot-filled';
import { parseContactRequest } from './parse-contact-request';

const valid = { name: 'Pilot Person', email: 'pilot@example.com', organisation: 'Splash Bay' };

function failure(body: unknown): { message: unknown; fields?: Record<string, string> } {
  try {
    parseContactRequest(body);
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse() as never;
  }
  throw new Error('expected parseContactRequest to throw');
}

describe('parseContactRequest', () => {
  it('returns the trimmed fields with a normalised email', () => {
    const dto = parseContactRequest({
      name: '  Pilot Person ',
      email: ' Pilot@Example.com ',
      organisation: ' Splash Bay ',
      message: '  hello  ',
    });
    expect(dto).toMatchObject({
      name: 'Pilot Person',
      email: 'pilot@example.com',
      organisation: 'Splash Bay',
      message: 'hello',
    });
  });

  it('treats a blank message as absent', () => {
    expect(parseContactRequest({ ...valid, message: '   ' }).message).toBeUndefined();
    expect(parseContactRequest({ ...valid }).message).toBeUndefined();
  });

  it.each([
    ['name empty', { ...valid, name: '' }, { name: 'Enter your name.' }],
    ['name blank', { ...valid, name: '   ' }, { name: 'Enter your name.' }],
    ['email empty', { ...valid, email: '' }, { email: 'Enter your email so we can reply.' }],
    ['email invalid', { ...valid, email: 'nope' }, { email: 'Enter a valid email address.' }],
    [
      'organisation empty',
      { ...valid, organisation: '' },
      { organisation: 'Enter your resort or attraction.' },
    ],
    ['name too long', { ...valid, name: 'a'.repeat(81) }, { name: 'Use 80 characters or fewer.' }],
    [
      'email too long',
      { ...valid, email: `${'a'.repeat(250)}@example.com` },
      { email: 'Use 254 characters or fewer.' },
    ],
    [
      'organisation too long',
      { ...valid, organisation: 'a'.repeat(121) },
      { organisation: 'Use 120 characters or fewer.' },
    ],
    [
      'message too long',
      { ...valid, message: 'a'.repeat(2001) },
      { message: 'Use 2000 characters or fewer.' },
    ],
  ])('%s gives its field message', (_label, body, fields) => {
    const res = failure(body);
    expect(res.message).toBe('Check the highlighted fields.');
    expect(res.fields).toEqual(fields);
  });

  it('reports every failing field once', () => {
    expect(failure({}).fields).toEqual({
      name: 'Enter your name.',
      email: 'Enter your email so we can reply.',
      organisation: 'Enter your resort or attraction.',
    });
  });

  it.each([[null], [[]], ['x'], [42], [{ ...valid, extra: 1 }]])(
    'rejects %j without fields',
    (body) => {
      const res = failure(body);
      expect(res.message).toBe('Invalid contact request');
      expect(res.fields).toBeUndefined();
    },
  );

  describe.each(['name', 'email', 'organisation', 'message', 'website'])('%s', (field) => {
    it.each([[42], [{}], [['a']], [null]])('handles non-string %j without a TypeError', (value) => {
      const body = { ...valid, [field]: value };
      if (field === 'website') {
        expect(isHoneypotFilled(body)).toBe(value !== null);
        return;
      }
      if ((field === 'message' && value === null)) {
        expect(parseContactRequest(body).message).toBeUndefined();
        return;
      }
      const res = failure(body);
      if (field !== 'message') {
        expect(res.fields?.[field]).toMatch(/^Enter /);
      }
    });
  });
});
