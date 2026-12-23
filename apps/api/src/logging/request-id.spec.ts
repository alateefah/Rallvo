import { REQUEST_ID_HEADER, readClientRequestId } from './request-id';

describe('readClientRequestId', () => {
  it('reads the header proxies and clients send', () => {
    expect(REQUEST_ID_HEADER).toBe('x-request-id');
  });

  it('keeps a well-formed incoming id so it can be logged next to ours', () => {
    expect(readClientRequestId('edge-7f3a9c21')).toBe('edge-7f3a9c21');
    expect(readClientRequestId('0f8b3c2e-1d4a-4b6f-9e7d-2c5a8b1e4f90')).toBe(
      '0f8b3c2e-1d4a-4b6f-9e7d-2c5a8b1e4f90',
    );
  });

  it('returns nothing when no id is sent', () => {
    expect(readClientRequestId(undefined)).toBeUndefined();
    expect(readClientRequestId('')).toBeUndefined();
  });

  it('drops an id that could forge or flood log lines', () => {
    for (const bad of [
      'short',
      'x'.repeat(129),
      'has space here',
      'line\nbreak-injected',
      '{"level":60}',
      '<script>alert(1)</script>',
    ]) {
      expect(readClientRequestId(bad)).toBeUndefined();
    }
  });

  it('uses the first value when a header is repeated', () => {
    expect(readClientRequestId(['edge-7f3a9c21', 'edge-other-value'])).toBe('edge-7f3a9c21');
  });
});
