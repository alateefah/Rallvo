import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PushConfig } from './dto/push-config.dto';
import { FakePushProvider } from './fake-push.provider';
import { PUSH_PROVIDER, type PushProvider } from './push-provider';
import { WebPushProvider } from './webpush.provider';

@Module({
  providers: [
    {
      provide: PUSH_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): PushProvider => {
        const push = config.getOrThrow<PushConfig>('push');
        if (push.provider === 'fake') return new FakePushProvider();
        if (!push.vapidPublicKey || !push.vapidPrivateKey || !push.vapidSubject) {
          throw new Error(
            'PUSH_PROVIDER=webpush needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT',
          );
        }
        return new WebPushProvider({
          publicKey: push.vapidPublicKey,
          privateKey: push.vapidPrivateKey,
          subject: push.vapidSubject,
        });
      },
    },
  ],
  exports: [PUSH_PROVIDER],
})
export class PushModule {}
