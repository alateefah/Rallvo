import { ApiError, apiFetch } from './api';

const fetchMock = jest.fn();

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

function jsonResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('apiFetch', () => {
  it('prefixes /v1, sends credentials and parses JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { organizer: { id: 'o1' } }));
    const result = await apiFetch<{ organizer: { id: string } }>('/auth/me');
    expect(result).toEqual({ organizer: { id: 'o1' } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/auth/me');
    expect(init.credentials).toBe('include');
  });

  it('sends a JSON content type when a body is given', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { status: 'sent' }));
    await apiFetch('/auth/sign-in', {
      method: 'POST',
      body: JSON.stringify({ email: 'a@b.test' }),
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('returns undefined for 204', async () => {
    fetchMock.mockResolvedValue(jsonResponse(204));
    await expect(apiFetch('/auth/sign-out', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('throws ApiError with status, code and message from the body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { statusCode: 400, message: 'Link expired', code: 'TOKEN_EXPIRED' }),
    );
    const err = await apiFetch('/auth/verify').catch((e) => e as ApiError);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'TOKEN_EXPIRED', message: 'Link expired' });
  });

  it('carries the field of a validation error', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { message: 'm', code: 'too_long', field: 'end' }),
    );
    const err = (await apiFetch('/x').catch((e) => e)) as ApiError;
    expect(err).toMatchObject({ code: 'too_long', field: 'end' });
  });

  it('throws ApiError without code when the body is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('bad json');
      },
    } as unknown as Response);
    const err = (await apiFetch('/x').catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
    expect(err.code).toBeUndefined();
  });

  it('lets network failures propagate as-is', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(apiFetch('/x')).rejects.toBeInstanceOf(TypeError);
  });
});
