import { createHash } from 'node:crypto';
import { hashToken, newToken } from './tokens';

describe('tokens', () => {
  it('newToken().raw decodes to 32 random bytes', () => {
    const { raw } = newToken();
    expect(Buffer.from(raw, 'base64url')).toHaveLength(32);
    expect(raw).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newToken().raw).not.toBe(raw);
  });

  it('newToken().hash is the SHA-256 hex of raw', () => {
    const { raw, hash } = newToken();
    expect(hash).toBe(hashToken(raw));
    expect(hash).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(raw);
  });
});
