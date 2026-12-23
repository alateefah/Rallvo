import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

function hostFor(json: jest.Mock, url = '/x'): ArgumentsHost {
  const response = { status: jest.fn().mockReturnValue({ json }) };
  const request = { method: 'GET', url, originalUrl: url, path: url.split('?')[0] };
  return {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }),
  } as unknown as ArgumentsHost;
}

describe('HttpExceptionFilter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('logs unexpected errors and returns a generic 500', () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const json = jest.fn();

    new HttpExceptionFilter().catch(new Error('boom'), hostFor(json));

    expect(logSpy).toHaveBeenCalledWith(
      'Server error 500 on GET /x',
      expect.stringContaining('Error: boom'),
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

    expect(logSpy).toHaveBeenCalledWith('Server error 500 on GET /x', expect.any(String));
    expect(logSpy).toHaveBeenCalledWith('Server error 503 on GET /x', expect.any(String));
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

    const detail = String(logSpy.mock.calls[0]?.[1]);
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
});
