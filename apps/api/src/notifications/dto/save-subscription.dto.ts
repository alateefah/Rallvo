import { Type } from 'class-transformer';
import { IsDefined, IsString, ValidateNested } from 'class-validator';

export class SubscriptionKeysDto {
  @IsString()
  p256dh!: string;

  @IsString()
  auth!: string;
}

/** The browser's `PushSubscription.toJSON()`; the shape and host are checked in the service. */
export class SaveSubscriptionDto {
  @IsString()
  endpoint!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => SubscriptionKeysDto)
  keys!: SubscriptionKeysDto;
}
