import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { HTTP_LOGGER } from './logging/logging.constants';

/**
 * Global HTTP setup shared by `main.ts` and the integration tests, so tests
 * exercise the same CORS, validation and error handling as the running API.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  // First middleware: every request gets an id and a log line, even one that never
  // reaches a route (unknown path, body that fails to parse).
  app.use(app.get<HttpLogger>(HTTP_LOGGER));
  // Nest's own logs (and every `new Logger()`) go through the same pino logger as JSON.
  app.useLogger(app.get(Logger));
  // Every application route is versioned (/v1/...). /health stays at the root so
  // container and load-balancer probes never depend on the API version.
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  // Standard security headers; also removes Express's X-Powered-By.
  app.use(helmet());
  app.enableCors({ origin: config.getOrThrow<string>('frontendUrl') });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
}
