import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pinoHttp } from 'pino-http';
import { buildHttpLoggerOptions } from './logger-options';
import { HTTP_LOGGER } from './logging.constants';

/** Builds the one pino-http middleware; configureApp mounts it ahead of everything else. */
@Module({
  providers: [
    {
      provide: HTTP_LOGGER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        pinoHttp(
          buildHttpLoggerOptions({
            NODE_ENV: config.get<string>('NODE_ENV'),
            LOG_LEVEL: config.get<string>('LOG_LEVEL'),
          }),
        ),
    },
  ],
  exports: [HTTP_LOGGER],
})
export class HttpLoggerModule {}
