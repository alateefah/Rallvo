// Import this first: starts Sentry before anything it instruments is loaded.
import './instrument';
import { ConfigService } from '@nestjs/config';
import { createApp } from './app.setup';

async function bootstrap() {
  const app = await createApp();
  await app.listen(app.get(ConfigService).getOrThrow<number>('port'));
}

void bootstrap();
