import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { HttpLoggerModule } from './http-logger.module';
import { HTTP_LOGGER } from './logging.constants';

/**
 * Request logging, mounted in two parts:
 *
 * - The pino-http middleware (HTTP_LOGGER) is mounted by configureApp with
 *   `app.use`, so it runs before body parsing and on every path, including
 *   unknown routes and bodies that fail to parse.
 * - nestjs-pino reuses that same logger (`useExisting`) for Nest's own logs and
 *   every `new Logger()`, tagging lines written during a request with its id.
 */
@Module({
  imports: [
    HttpLoggerModule,
    LoggerModule.forRootAsync({
      imports: [HttpLoggerModule],
      inject: [HTTP_LOGGER],
      useFactory: (httpLogger: HttpLogger) => ({
        pinoHttp: { logger: httpLogger.logger },
        useExisting: true,
      }),
    }),
  ],
  exports: [HttpLoggerModule],
})
export class LoggingModule {}
