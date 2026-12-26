import { hashReceiptToken, isReceiptToken, newReceiptToken } from './receipt-token';

describe('receipt token', () => {
  it('accepts a generated token and hashes it to the stored value', () => {
    const { token, hash } = newReceiptToken();
    expect(isReceiptToken(token)).toBe(true);
    expect(hashReceiptToken(token)).toBe(hash);
  });

  it.each([undefined, null, 42, {}, '', 'a'.repeat(42), 'a'.repeat(44), `${'a'.repeat(42)}+`])(
    'rejects %j',
    (v) => expect(isReceiptToken(v)).toBe(false),
  );
});
