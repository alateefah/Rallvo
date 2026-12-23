import { redactError } from './redact-error';

const redact = (text: string) => text.split('parent@example.com').join('[redacted]');

describe('redactError', () => {
  it('redacts the message and stack, keeping the error type', () => {
    const original = new TypeError('no outing for parent@example.com');
    const copy = redactError(original, redact);

    expect(copy.name).toBe('TypeError');
    expect(copy.message).toBe('no outing for [redacted]');
    expect(copy.stack).toContain('no outing for [redacted]');
    expect(copy.stack).not.toContain('example.com');
    expect(original.message).toBe('no outing for parent@example.com');
  });

  it('turns a thrown non-Error into a redacted Error', () => {
    const copy = redactError({ code: 'E_DB', user: 'parent@example.com' }, redact);
    expect(copy).toBeInstanceOf(Error);
    expect(copy.message).toContain('E_DB');
    expect(copy.message).not.toContain('example.com');
  });
});
