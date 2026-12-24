import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { HTTP_LOGGER } from './logging/logging.constants';

/**
 * Global HTTP setup shared by `main.ts` and the integration tests, so tests
 * exercise the same CORS, validation and error handling as the running API.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  // Behind a load balancer, req.ip (used by the sign-in rate limit) is the client only if
  // the hop count is right; set explicitly per environment via TRUST_PROXY.
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', config.get<number | false>('trustProxy') ?? false);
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
  app.enableCors({ origin: [config.getOrThrow<string>('frontendUrl')], credentials: true });
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
}

/**
 * The one way to build the app, for `main.ts` and every integration test. `rawBody: true` keeps the
 * unparsed request bytes, which the Stripe webhook signature is computed over. Pass a compiled
 * testing module to build the test app; otherwise the real one is created.
 */
export async function createApp(testingModule?: TestingModule): Promise<INestApplication> {
  const app = testingModule
    ? testingModule.createNestApplication({ logger: false, rawBody: true })
    : await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  configureApp(app);
  return app;
}
