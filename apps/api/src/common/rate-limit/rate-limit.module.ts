import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  SIGN_IN_LIMIT_PER_EMAIL,
  SIGN_IN_LIMIT_PER_IP,
  SIGN_IN_WINDOW_MS,
} from '../../auth/auth.constants';
import { normalizeEmail } from '../../auth/domain/normalize-email';
import { THROTTLER_EMAIL, THROTTLER_IP } from './rate-limit.constants';

/**
 * The API's one rate limiter. ThrottlerModule is global, so `@UseGuards(ThrottlerGuard)` works in
 * any module. In-memory counters: correct for a single API instance only (move to a shared store
 * to scale out).
 */
@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: THROTTLER_IP,
          ttl: SIGN_IN_WINDOW_MS,
          limit: SIGN_IN_LIMIT_PER_IP,
          // req.ip honours `trust proxy`, set in configureApp.
          getTracker: (req) => String(req.ip),
        },
        {
          name: THROTTLER_EMAIL,
          ttl: SIGN_IN_WINDOW_MS,
          limit: SIGN_IN_LIMIT_PER_EMAIL,
          getTracker: (req) => {
            const raw: unknown = req.body?.email;
            try {
              return typeof raw === 'string' ? normalizeEmail(raw) : String(req.ip);
            } catch {
              return String(req.ip);
            }
          },
        },
      ],
    }),
  ],
})
export class RateLimitModule {}
