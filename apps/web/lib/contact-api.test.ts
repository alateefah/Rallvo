import { getContactApiUrl, submitContactRequest } from './contact-api';
import type { ContactInput } from './contact-validation';

const input: ContactInput = {
  name: '  Sam Lee ',
  email: ' sam@example.com ',
  organisation: ' Example Resort ',
  message: '',
  website: '',
};
const URL_BASE = 'https://api.example.com';

function respond(status: number, body?: unknown, raw?: string) {
  const fetchMock = jest.fn().mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    json: async () => {
      if (raw !== undefined) throw new SyntaxError('bad json');
      return body;
    },
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('submitContactRequest', () => {
  it('returns sent for 202', async () => {
    respond(202, { status: 'received' });
    expect(await submitContactRequest(URL_BASE, input)).toEqual({ kind: 'sent' });
  });

  it('posts trimmed JSON to /v1/contact without credentials and without empty optionals', async () => {
    const fetchMock = respond(202, { status: 'received' });
    await submitContactRequest(URL_BASE, input);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.com/v1/contact');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(init).not.toHaveProperty('credentials');
    expect(init.signal).toBeDefined();
    expect(JSON.parse(init.body)).toEqual({
      name: 'Sam Lee',
      email: 'sam@example.com',
      organisation: 'Example Resort',
    });
  });

  it('includes the message when given, and maps the honeypot to website', async () => {
    const fetchMock = respond(202, { status: 'received' });
    await submitContactRequest(URL_BASE, { ...input, message: ' Hi ', website: 'spam' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: 'Sam Lee',
      email: 'sam@example.com',
      organisation: 'Example Resort',
      message: 'Hi',
      website: 'spam',
    });
  });

  it('returns invalid with the server field messages for 400', async () => {
    respond(400, { fields: { email: 'Enter a valid email address.' } });
    expect(await submitContactRequest(URL_BASE, input)).toEqual({
      kind: 'invalid',
      fields: { email: 'Enter a valid email address.' },
    });
  });

  it.each([
    ['400 without fields', 400, { message: 'bad' }],
    ['403', 403, {}],
    ['500', 500, {}],
  ])('returns failed for %s', async (_label, status, body) => {
    respond(status, body);
    expect(await submitContactRequest(URL_BASE, input)).toEqual({ kind: 'failed' });
  });

  it('returns rate_limited for 429', async () => {
    respond(429, {});
    expect(await submitContactRequest(URL_BASE, input)).toEqual({ kind: 'rate_limited' });
  });

  it('returns failed for a non-JSON body', async () => {
    respond(400, undefined, 'oops');
    expect(await submitContactRequest(URL_BASE, input)).toEqual({ kind: 'failed' });
  });

  it('returns failed when fetch rejects or aborts', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('network')) as unknown as typeof fetch;
    expect(await submitContactRequest(URL_BASE, input)).toEqual({ kind: 'failed' });
    global.fetch = jest
      .fn()
      .mockRejectedValue(new DOMException('timeout', 'TimeoutError')) as unknown as typeof fetch;
    expect(await submitContactRequest(URL_BASE, input, 1)).toEqual({ kind: 'failed' });
  });
});

describe('submitContactRequest timer', () => {
  afterEach(() => jest.useRealTimers());

  it('aborts after the timeout and returns failed', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(
      (_url: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    const pending = submitContactRequest(URL_BASE, input, 15_000);
    await jest.advanceTimersByTimeAsync(14_999);
    expect(jest.getTimerCount()).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ kind: 'failed' });
  });

  it('clears the timer after a fast success', async () => {
    jest.useFakeTimers();
    respond(202, { status: 'received' });
    expect(await submitContactRequest(URL_BASE, input)).toEqual({ kind: 'sent' });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not send a whitespace-only honeypot', async () => {
    const fetchMock = respond(202, { status: 'received' });
    await submitContactRequest(URL_BASE, { ...input, website: '   ' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('website');
  });
});

describe('getContactApiUrl', () => {
  it('returns null when empty or unset, with no localhost fallback', () => {
    expect(getContactApiUrl('')).toBeNull();
    expect(getContactApiUrl(undefined)).toBeNull();
  });

  it('strips trailing slashes', () => {
    expect(getContactApiUrl('https://api.example.com/')).toBe('https://api.example.com');
  });
});
