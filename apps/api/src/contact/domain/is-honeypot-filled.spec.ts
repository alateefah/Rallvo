import { isHoneypotFilled } from './is-honeypot-filled';

describe('isHoneypotFilled', () => {
  it.each([[{ website: 'x' }], [{ website: 1 }], [{ website: true }], [{ website: {} }]])(
    'is true for %j',
    (body) => expect(isHoneypotFilled(body)).toBe(true),
  );

  it.each([
    [{ website: '  ' }],
    [{ website: '' }],
    [{ website: null }],
    [{}],
    [null],
    [undefined],
    [[]],
    ['str'],
  ])('is false for %j', (body) => expect(isHoneypotFilled(body)).toBe(false));
});
