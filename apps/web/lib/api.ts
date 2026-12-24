import { getApiUrl } from './organizer-app';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  /** Which input a validation error is about, e.g. "start" or "end". */
  readonly field?: string;

  constructor(status: number, message: string, code?: string, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

/**
 * Calls the Rallvo API. `path` starts with "/", e.g. "/auth/me"; "/v1" is added here.
 * Sends the session cookie, parses JSON, and throws ApiError on a non-2xx response.
 * Network failures are not wrapped: they reject with the browser's TypeError.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(`${getApiUrl()}/v1${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    let body: { message?: unknown; code?: unknown; field?: unknown } = {};
    try {
      body = (await response.json()) ?? {};
    } catch {
      // Not JSON (e.g. a gateway error): fall through with defaults.
    }
    throw new ApiError(
      response.status,
      typeof body.message === 'string' ? body.message : `Request failed (${response.status})`,
      typeof body.code === 'string' ? body.code : undefined,
      typeof body.field === 'string' ? body.field : undefined,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
