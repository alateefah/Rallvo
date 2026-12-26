import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SentryModule } from '@sentry/nestjs/setup';
import { AuthModule } from './auth/auth.module';
import { OriginCheckMiddleware } from './common/origin-check.middleware';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { ClosureModule } from './closure/closure.module';
import { ContactModule } from './contact/contact.module';
import { CoordinationModule } from './coordination/coordination.module';
import { GroupModule } from './group/group.module';
import { HealthModule } from './health/health.module';
import { LoggingModule } from './logging/logging.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OutingsModule } from './outings/outings.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    // Names each trace after its route pattern (GET /v1/outings/:id).
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
      validate: validateEnv,
    }),
    LoggingModule,
    PrismaModule,
    HealthModule,
    RateLimitModule,
    AuthModule,
    ContactModule,
    OutingsModule,
    GroupModule,
    CoordinationModule,
    ClosureModule,
    NotificationsModule,
    PaymentsModule,
    ReportsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // CSRF: before every guard, on every route.
    consumer.apply(OriginCheckMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
