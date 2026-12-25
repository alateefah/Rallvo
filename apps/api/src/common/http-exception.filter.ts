import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { inspect } from 'node:util';
import { routeOf } from '../logging/logger-options';
import { captureServerError } from '../observability/capture-server-error';
import { redactError } from '../observability/redact-error';
import { buildQueryRedactor } from './redact-query';

const ERROR_CODE = /^[a-z_]{1,64}$/;
const FIELD_KEY = /^[a-zA-Z]{1,32}$/;
const GENERIC_SERVER_ERROR = 'Internal server error';
/** The one code a 5xx may carry, so the web can say "payments are unavailable" and not "something broke". */
const PAYMENTS_UNAVAILABLE = 'payments_unavailable';
/** The one code a 502 may carry, so the web can say "the test didn't go out" and not "something broke". */
const PUSH_FAILED = 'push_failed';

/**
 * Errors from Express middleware (body-parser: malformed JSON, payload too
 * large) are not HttpExceptions but carry their HTTP status. Nest's default
 * filter honours it; so must this one, or client mistakes become logged 500s.
 */
function middlewareStatus(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null) return undefined;
  const { status, statusCode } = exception as { status?: unknown; statusCode?: unknown };
  const value = typeof status === 'number' ? status : statusCode;
  return typeof value === 'number' && value >= 400 && value <= 599 ? value : undefined;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    // Query strings can carry tokens or personal details: responses carry only
    // the path, and logged errors have query pairs and sensitive values redacted.
    const rawUrl = request.originalUrl ?? request.url;
    const path = request.path ?? rawUrl.split('?')[0];
    const paramValues = Object.values(request.params ?? {}).filter(
      (value): value is string => typeof value === 'string',
    );
    const body: unknown = request.body;
    const bodyValues =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? Object.values(body).filter((value): value is string => typeof value === 'string')
        : [];
    const redactor = buildQueryRedactor(rawUrl, path, paramValues, bodyValues);

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (middlewareStatus(exception) ?? HttpStatus.INTERNAL_SERVER_ERROR);

    // Catching everything replaces Nest's default handler, which is what normally
    // logs server errors. Log every 5xx here so failures are not silently swallowed.
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const detail =
        exception instanceof Error ? (exception.stack ?? exception.message) : inspect(exception);
      // Detail goes in a field: pino drops a second string argument that has no
      // stack-trace shape, which would lose the cause of a thrown non-Error.
      this.logger.error(
        { detail: redactor.redactForLog(detail) },
        // The route pattern, never the path: path values can be emails or names.
        `Server error ${status} on ${request.method} ${routeOf(request)}`,
      );
      // Sentry's own Nest hooks skip every HttpException, 5xx ones included, so
      // the filter reports server errors itself, redacted like the log line.
      // 4xx are the client's mistakes and are not reported.
      captureServerError(redactError(exception, redactor.redactForLog));
    }

    response.status(status).json({
      statusCode: status,
      message: this.clientMessage(exception, status, redactor.replaceUrl),
      ...this.clientCode(exception, status),
      ...this.clientFields(exception, status),
      ...this.clientRetryAfter(exception, status),
      path,
      // Set by the logging middleware; lets a user's error report be matched to its log line.
      requestId: (request as Request & { id?: unknown }).id,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * A machine-readable `code` (and `start`/`end` `field`) from a 4xx exception body. On 5xx only a
   * 503 `payments_unavailable` and a 502 `push_failed` keep their code; every other server error stays fully redacted.
   */
  private clientCode(exception: unknown, status: number): { code?: string; field?: string } {
    if (!(exception instanceof HttpException)) return {};
    const body = exception.getResponse();
    if (typeof body !== 'object' || body === null) return {};
    const { code, field } = body as { code?: unknown; field?: unknown };
    if (typeof code !== 'string' || !ERROR_CODE.test(code)) return {};
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const allowed =
        (status === HttpStatus.SERVICE_UNAVAILABLE && code === PAYMENTS_UNAVAILABLE) ||
        (status === HttpStatus.BAD_GATEWAY && code === PUSH_FAILED);
      return allowed ? { code } : {};
    }
    return field === 'start' || field === 'end' ? { code, field } : { code };
  }

  /** `retryAfterSeconds` (whole seconds, or null for a hard cap) of a 429 `reminder_limit`, and nothing else. */
  private clientRetryAfter(
    exception: unknown,
    status: number,
  ): { retryAfterSeconds?: number | null } {
    if (status !== HttpStatus.TOO_MANY_REQUESTS || !(exception instanceof HttpException)) return {};
    const body = exception.getResponse();
    if (typeof body !== 'object' || body === null) return {};
    const { code, retryAfterSeconds } = body as { code?: unknown; retryAfterSeconds?: unknown };
    if (code !== 'reminder_limit') return {};
    if (retryAfterSeconds === null) return { retryAfterSeconds: null };
    return typeof retryAfterSeconds === 'number' && Number.isInteger(retryAfterSeconds)
      ? { retryAfterSeconds }
      : {};
  }

  /** Per-field messages of a 400 (the contact form), only when it is a plain map of short keys to strings. */
  private clientFields(exception: unknown, status: number): { fields?: Record<string, string> } {
    if (status !== HttpStatus.BAD_REQUEST || !(exception instanceof HttpException)) return {};
    const body = exception.getResponse();
    if (typeof body !== 'object' || body === null) return {};
    const { fields } = body as { fields?: unknown };
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return {};
    const entries = Object.entries(fields);
    const valid = entries.every(([key, value]) => FIELD_KEY.test(key) && typeof value === 'string');
    return valid ? { fields: Object.fromEntries(entries) as Record<string, string> } : {};
  }

  private clientMessage(
    exception: unknown,
    status: number,
    replaceUrl: (text: string) => string,
  ): unknown {
    // Server errors never reveal their internal message (e.g. "db down") to clients.
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) return GENERIC_SERVER_ERROR;

    if (!(exception instanceof HttpException)) {
      // Middleware 4xx: use its message only when it marks it safe to show.
      const { expose, message } = exception as { expose?: unknown; message?: unknown };
      return expose === true && typeof message === 'string'
        ? replaceUrl(message)
        : (STATUS_CODES[status] ?? 'Bad request');
    }

    const body = exception.getResponse();
    // A 4xx without a message field falls back to the exception's own message
    // (e.g. "Conflict"), never to a server-error text.
    const message =
      typeof body === 'string'
        ? body
        : typeof body === 'object' && body !== null && 'message' in body
          ? body.message
          : exception.message;

    // Nest's router 404 ("Cannot GET /x?y") and other echoes get the path instead of the URL.
    if (typeof message === 'string') return replaceUrl(message);
    if (Array.isArray(message)) {
      return message.map((m) => (typeof m === 'string' ? replaceUrl(m) : m));
    }
    return message;
  }
}
