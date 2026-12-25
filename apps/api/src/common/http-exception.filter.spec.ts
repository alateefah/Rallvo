import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { captureServerError } from '../observability/capture-server-error';
import { HttpExceptionFilter } from './http-exception.filter';

jest.mock('../observability/capture-server-error');

function hostFor(json: jest.Mock, url = '/x'): ArgumentsHost {
  const response = { status: jest.fn().mockReturnValue({ json }) };
  const request = {
    method: 'GET',
    url,
    originalUrl: url,
    path: url.split('?')[0],
    route: { path: '/x' },
    params: {},
  };
  return {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }),
  } as unknown as ArgumentsHost;
}

describe('HttpExceptionFilter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.mocked(captureServerError).mockClear();
  });

  it('logs unexpected errors and returns a generic 500', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const json = jest.fn();

    new HttpExceptionFilter().catch(new Error('boom'), hostFor(json));

    expect(logSpy).toHaveBeenCalledWith(
      { detail: expect.stringContaining('Error: boom') },
      'Server error 500 on GET /x',
    );
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500, message: 'Internal server error' }),
    );
  });

  it('logs 5xx HTTP exceptions but never sends their message to the client', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const json = jest.fn();

    new HttpExceptionFilter().catch(new InternalServerErrorException('db down'), hostFor(json));
    new HttpExceptionFilter().catch(
      new ServiceUnavailableException('redis at 10.0.0.5 unreachable'),
      hostFor(json),
    );

    expect(logSpy).toHaveBeenCalledWith(
      { detail: expect.any(String) },
      'Server error 500 on GET /x',
    );
    expect(logSpy).toHaveBeenCalledWith(
      { detail: expect.any(String) },
      'Server error 503 on GET /x',
    );
    expect(json).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ statusCode: 500, message: 'Internal server error' }),
    );
    expect(json).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ statusCode: 503, message: 'Internal server error' }),
    );
    expect(JSON.stringify(json.mock.calls)).not.toMatch(/db down|10\.0\.0\.5/);
  });

  describe('503 payments_unavailable code', () => {
    const body = (code: string) => ({ message: 'Stripe key sk_live_123 is wrong', code });

    it('passes the code through on 503 payments_unavailable, with a generic message', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const json = jest.fn();
      new HttpExceptionFilter().catch(
        new HttpException(body('payments_unavailable'), HttpStatus.SERVICE_UNAVAILABLE),
        hostFor(json),
      );
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 503,
          code: 'payments_unavailable',
          message: 'Internal server error',
        }),
      );
      expect(JSON.stringify(json.mock.calls)).not.toContain('sk_live');
    });

    it('drops any other code on 503', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const json = jest.fn();
      new HttpExceptionFilter().catch(
        new HttpException(body('something_else'), HttpStatus.SERVICE_UNAVAILABLE),
        hostFor(json),
      );
      expect(json.mock.calls[0]?.[0]).not.toHaveProperty('code');
    });

    it('drops the code on 500', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const json = jest.fn();
      new HttpExceptionFilter().catch(
        new HttpException(body('payments_unavailable'), HttpStatus.INTERNAL_SERVER_ERROR),
        hostFor(json),
      );
      expect(json.mock.calls[0]?.[0]).not.toHaveProperty('code');
    });
  });

  describe('502 push_failed code', () => {
    it('passes push_failed through on 502 with a generic message, and drops other codes', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const json = jest.fn();
      const filter = new HttpExceptionFilter();
      filter.catch(
        new HttpException({ message: 'endpoint x', code: 'push_failed' }, HttpStatus.BAD_GATEWAY),
        hostFor(json),
      );
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 502,
          code: 'push_failed',
          message: 'Internal server error',
        }),
      );
      filter.catch(
        new HttpException({ message: 'm', code: 'other_code' }, HttpStatus.BAD_GATEWAY),
        hostFor(json),
      );
      expect(json.mock.calls[1]?.[0]).not.toHaveProperty('code');
      filter.catch(
        new HttpException({ message: 'm', code: 'push_failed' }, HttpStatus.INTERNAL_SERVER_ERROR),
        hostFor(json),
      );
      expect(json.mock.calls[2]?.[0]).not.toHaveProperty('code');
    });
  });

  it('does not log expected 4xx HTTP exceptions and keeps their message', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const json = jest.fn();

    new HttpExceptionFilter().catch(new NotFoundException('missing'), hostFor(json));

    expect(logSpy).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 404, message: 'missing' }),
    );
  });

  it('keeps validation messages as a list', () => {
    const json = jest.fn();

    new HttpExceptionFilter().catch(
      new BadRequestException(['name must be a string']),
      hostFor(json),
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400, message: ['name must be a string'] }),
    );
  });

  it('keeps query strings out of logs, including inside error messages and stacks', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    new HttpExceptionFilter().catch(
      new Error('failed to load /x?token=secret'),
      hostFor(jest.fn(), '/x?token=secret'),
    );
    new HttpExceptionFilter().catch(
      new Error('lookup failed for token=secret'),
      hostFor(jest.fn(), '/x?token=secret'),
    );

    const logged = JSON.stringify(logSpy.mock.calls);
    expect(logged).not.toContain('secret');
    expect(logged).toContain('[redacted]');
  });

  it('logs useful detail for thrown values that are not Errors', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    new HttpExceptionFilter().catch({ code: 'E_DB', retryable: false }, hostFor(jest.fn()));

    const detail = String((logSpy.mock.calls[0]?.[0] as { detail?: unknown })?.detail);
    expect(detail).toContain('E_DB');
    expect(detail).not.toContain('[object Object]');
  });

  it('does not mangle client messages when the query is short', () => {
    const json = jest.fn();

    new HttpExceptionFilter().catch(
      new BadRequestException(['email must be an email']),
      hostFor(json, '/users/abc?e'),
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ message: ['email must be an email'] }),
    );
  });

  it('never reports a 4xx without a message as a server error', () => {
    const json = jest.fn();

    new HttpExceptionFilter().catch(
      new ConflictException({ error: 'duplicate', code: 'X' }),
      hostFor(json),
    );

    expect(json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409 }));
    expect(JSON.stringify(json.mock.calls)).not.toContain('Internal server error');
  });

  it('treats body-parser errors as the 4xx they are, without logging them', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const json = jest.fn();
    const malformed = Object.assign(new SyntaxError('Unexpected token } in JSON'), {
      status: 400,
      statusCode: 400,
      expose: true,
      type: 'entity.parse.failed',
    });
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: false,
    });

    new HttpExceptionFilter().catch(malformed, hostFor(json));
    new HttpExceptionFilter().catch(tooLarge, hostFor(json));

    expect(logSpy).not.toHaveBeenCalled();
    expect(json).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ statusCode: 400, message: 'Unexpected token } in JSON' }),
    );
    expect(json).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ statusCode: 413, message: 'Payload Too Large' }),
    );
  });

  it('keeps client messages readable when they repeat a query value', () => {
    const json = jest.fn();

    new HttpExceptionFilter().catch(
      new BadRequestException(['status must be one of active, archived']),
      hostFor(json, '/items?status=active'),
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ message: ['status must be one of active, archived'] }),
    );
  });

  it('rebuilds the router 404 message from the path', () => {
    const json = jest.fn();

    new HttpExceptionFilter().catch(
      new NotFoundException('Cannot GET /x?token=secret'),
      hostFor(json, '/x?token=secret'),
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Cannot GET /x', path: '/x' }),
    );
  });

  it('reports every server error to Sentry, including 5xx HTTP exceptions', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const crash = new Error('boom');
    const unavailable = new ServiceUnavailableException('redis down');

    new HttpExceptionFilter().catch(crash, hostFor(jest.fn()));
    new HttpExceptionFilter().catch(unavailable, hostFor(jest.fn()));

    expect(captureServerError).toHaveBeenCalledWith(crash);
    expect(captureServerError).toHaveBeenCalledWith(unavailable);
  });

  it('never reports client errors (4xx) to Sentry', () => {
    new HttpExceptionFilter().catch(new NotFoundException('missing'), hostFor(jest.fn()));
    new HttpExceptionFilter().catch(new BadRequestException(['bad']), hostFor(jest.fn()));

    expect(captureServerError).not.toHaveBeenCalled();
  });

  it('sends Sentry a copy with route and query values redacted, like the log line', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: () => ({ json: jest.fn() }) }),
        getRequest: () => ({
          method: 'GET',
          url: '/v1/outings/parent%40example.com?token=supersecret123',
          originalUrl: '/v1/outings/parent%40example.com?token=supersecret123',
          path: '/v1/outings/parent%40example.com',
          route: { path: '/v1/outings/:id' },
          params: { id: 'parent@example.com' },
        }),
      }),
    } as unknown as ArgumentsHost;

    new HttpExceptionFilter().catch(
      new Error('lookup failed for parent@example.com token=supersecret123'),
      host,
    );

    const sent = jest.mocked(captureServerError).mock.calls[0]?.[0] as Error;
    expect(sent.message).toBe('lookup failed for [redacted] [redacted]');
    expect(`${sent.message} ${sent.stack}`).not.toMatch(/example\.com|supersecret/);
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.anything(),
      'Server error 500 on GET /v1/outings/:id',
    );
  });

  describe('retryAfterSeconds', () => {
    const run = (status: number, body: object) => {
      const json = jest.fn();
      new HttpExceptionFilter().catch(new HttpException(body, status), hostFor(json));
      return json.mock.calls[0]?.[0] as Record<string, unknown>;
    };

    it('passes a whole number or null through on a 429 reminder_limit', () => {
      expect(run(429, { message: 'x', code: 'reminder_limit', retryAfterSeconds: 120 })).toEqual(
        expect.objectContaining({ code: 'reminder_limit', retryAfterSeconds: 120 }),
      );
      expect(run(429, { message: 'x', code: 'reminder_limit', retryAfterSeconds: null })).toEqual(
        expect.objectContaining({ retryAfterSeconds: null }),
      );
    });

    it('drops it for other codes, other statuses and non-integers', () => {
      expect(
        run(429, { message: 'x', code: 'too_many_actions', retryAfterSeconds: 5 }),
      ).not.toHaveProperty('retryAfterSeconds');
      expect(
        run(409, { message: 'x', code: 'reminder_limit', retryAfterSeconds: 5 }),
      ).not.toHaveProperty('retryAfterSeconds');
      expect(
        run(429, { message: 'x', code: 'reminder_limit', retryAfterSeconds: '5' }),
      ).not.toHaveProperty('retryAfterSeconds');
    });
  });

  describe('error codes', () => {
    const bodyOf = (json: jest.Mock) => json.mock.calls[0]?.[0] as Record<string, unknown>;

    it('passes a well-formed code and start/end field through on 4xx', () => {
      const json = jest.fn();
      new HttpExceptionFilter().catch(
        new BadRequestException({ message: 'Bad time', code: 'start_too_soon', field: 'start' }),
        hostFor(json),
      );
      expect(bodyOf(json)).toEqual(
        expect.objectContaining({
          statusCode: 400,
          message: 'Bad time',
          code: 'start_too_soon',
          field: 'start',
        }),
      );
    });

    it('drops the code on 5xx', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const json = jest.fn();
      new HttpExceptionFilter().catch(
        new InternalServerErrorException({ message: 'x', code: 'db_down', field: 'start' }),
        hostFor(json),
      );
      expect(bodyOf(json)).not.toHaveProperty('code');
      expect(bodyOf(json)).not.toHaveProperty('field');
    });

    it('drops a code that does not match the allowed pattern, and unknown fields', () => {
      const json = jest.fn();
      const filter = new HttpExceptionFilter();
      filter.catch(new ConflictException({ message: 'x', code: 'Bad Code!' }), hostFor(json));
      filter.catch(new ConflictException({ message: 'x', code: 42 }), hostFor(json));
      filter.catch(
        new ConflictException({ message: 'x', code: 'ok_code', field: 'name' }),
        hostFor(json),
      );
      expect(json.mock.calls[0][0]).not.toHaveProperty('code');
      expect(json.mock.calls[1][0]).not.toHaveProperty('code');
      expect(json.mock.calls[2][0]).toEqual(expect.objectContaining({ code: 'ok_code' }));
      expect(json.mock.calls[2][0]).not.toHaveProperty('field');
    });
  });

  describe('field errors', () => {
    const run = (exception: unknown) => {
      const json = jest.fn();
      new HttpExceptionFilter().catch(exception, hostFor(json));
      return json.mock.calls[0][0] as Record<string, unknown>;
    };

    it('keeps a 400 fields map of strings', () => {
      const body = run(
        new BadRequestException({ message: 'Check', fields: { name: 'Enter your name.' } }),
      );
      expect(body.fields).toEqual({ name: 'Enter your name.' });
    });

    it('drops fields with a bad key or a non-string value', () => {
      expect(
        run(new BadRequestException({ message: 'x', fields: { 'bad key': 'a' } })).fields,
      ).toBeUndefined();
      expect(
        run(new BadRequestException({ message: 'x', fields: { name: 1 } })).fields,
      ).toBeUndefined();
      expect(run(new BadRequestException({ message: 'x', fields: ['a'] })).fields).toBeUndefined();
    });

    it('never puts fields on a 500', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const body = run(
        new InternalServerErrorException({ message: 'x', fields: { name: 'Enter your name.' } }),
      );
      expect(body.fields).toBeUndefined();
    });
  });
});
