import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { EmailModule } from '../integrations/email/email.module';
import { SIGN_IN_LIMIT_PER_EMAIL, SIGN_IN_LIMIT_PER_IP, SIGN_IN_WINDOW_MS } from './auth.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { normalizeEmail } from './domain/normalize-email';
import { SessionGuard } from './session.guard';

@Module({
  imports: [
    EmailModule,
    // In-memory counters: correct for a single API instance only (move to a shared store to scale out).
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'ip',
          ttl: SIGN_IN_WINDOW_MS,
          limit: SIGN_IN_LIMIT_PER_IP,
          // req.ip honours `trust proxy`, set in configureApp.
          getTracker: (req) => String(req.ip),
        },
        {
          name: 'email',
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
  controllers: [AuthController],
  providers: [AuthService, SessionGuard],
  exports: [AuthService, SessionGuard],
})
export class AuthModule {}
