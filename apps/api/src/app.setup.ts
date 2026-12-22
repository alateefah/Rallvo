import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/http-exception.filter';

/**
 * Global HTTP setup shared by `main.ts` and the integration tests, so tests
 * exercise the same CORS, validation and error handling as the running API.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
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
