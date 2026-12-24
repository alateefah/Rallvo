import { ArgumentsHost, Logger } from '@nestjs/common';
import { Logger as PinoNestLogger, Params, PinoLogger } from 'nestjs-pino';
import pino from 'pino';
import { HttpExceptionFilter } from './http-exception.filter';

/**
 * The filter's other tests spy on Nest's Logger. This one sends its log through
 * the real nestjs-pino + pino pipeline the API runs in production, so a call
 * shape that pino silently drops would fail here.
 */
function capturePinoLines(): { lines: Record<string, unknown>[] } {
  const lines: Record<string, unknown>[] = [];
  // A plain synchronous sink: pino writes each line straight to it.
  const stream = { write: (line: string) => lines.push(JSON.parse(line)) };
  const params = {
    pinoHttp: { logger: pino({ level: 'info' }, stream as never) },
    useExisting: true,
  } as unknown as Params;
  Logger.overrideLogger(new PinoNestLogger(new PinoLogger(params), params));
  return { lines };
}

function hostFor(url = '/x', body?: unknown): ArgumentsHost {
  const response = { status: () => ({ json: jest.fn() }) };
  const request = {
    method: 'GET',
    url,
    originalUrl: url,
    path: url.split('?')[0],
    route: { path: '/x' },
    params: {},
    body,
  };
  return {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }),
  } as unknown as ArgumentsHost;
}

describe('HttpExceptionFilter logging through pino', () => {
  // nestjs-pino keeps one root logger per process, so the sink is set up once.
  let lines: Record<string, unknown>[];
  beforeAll(() => ({ lines } = capturePinoLines()));
  beforeEach(() => lines.splice(0));
  afterAll(() => Logger.overrideLogger(['log', 'error', 'warn', 'debug', 'verbose', 'fatal']));

  it('keeps the detail of a thrown value that has no stack', () => {
    new HttpExceptionFilter().catch({ code: 'E_DB', retryable: false }, hostFor());

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 50, msg: 'Server error 500 on GET /x' });
    expect(JSON.stringify(lines[0])).toContain('E_DB');
  });

  it('keeps the stack of a thrown Error, with query values redacted', () => {
    new HttpExceptionFilter().catch(
      new Error('lookup failed for token=secret'),
      hostFor('/x?token=secret'),
    );

    const line = JSON.stringify(lines[0]);
    expect(line).toContain('lookup failed');
    expect(line).toContain('[redacted]');
    expect(line).not.toContain('secret');
  });

  it('logs no submitted body value, plain or JSON-escaped, from an error that echoes them', () => {
    const body = { name: 'Leaky Larry', email: 'larry@example.com', message: 'Line "one"\ntwo' };
    const echoed = `failed for ${body.name} <${body.email}> ${JSON.stringify(body.message).slice(1, -1)}`;
    new HttpExceptionFilter().catch(new Error(echoed), hostFor('/v1/contact', body));

    expect(lines).toHaveLength(1);
    const line = JSON.stringify(lines[0]);
    for (const secret of [body.name, body.email, JSON.stringify(body.message).slice(1, -1)]) {
      expect(line).not.toContain(secret);
    }
    expect(line).toContain('[redacted]');
  });
});
