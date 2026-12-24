import type { Prisma } from '@rallvo/database';
import type { CheckoutSessionDetails } from '../../integrations/stripe/dto/checkout-session.dto';
import type { ApplyResult } from './apply-result.dto';

export type Tx = Prisma.TransactionClient;
export type Work = (tx: Tx) => Promise<ApplyResult>;
export type Settled = ApplyResult | 'duplicate';

export interface EventRef {
  id: string;
  type: string;
}

/** What a paid session carries into the transaction. */
export interface PaidInput {
  details: CheckoutSessionDetails;
  capturedAt: Date | null;
}
