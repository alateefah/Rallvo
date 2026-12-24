import { Injectable } from '@nestjs/common';
import type { Prisma } from '@rallvo/database';
import { GROUP_PASS } from '@rallvo/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { GrantEntitlementInput } from './dto/grant-entitlement.dto';

@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates the purchase entitlement inside the caller's transaction. The unique `outingId` makes a
   * second one fail with P2002, which the webhook turns into a `duplicate_payment` review.
   */
  async grant(tx: Prisma.TransactionClient, input: GrantEntitlementInput): Promise<void> {
    await tx.entitlement.create({
      data: {
        outingId: input.outingId,
        productCode: GROUP_PASS.code,
        source: 'purchase',
        sourceRef: input.paymentId,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      },
    });
  }

  /** True while the outing's pass is in its window and neither suspended nor revoked. */
  async hasActiveEntitlement(outingId: string, now: Date): Promise<boolean> {
    const e = await this.prisma.entitlement.findUnique({ where: { outingId } });
    if (!e || e.suspendedAt !== null || e.revokedAt !== null) return false;
    return e.startsAt.getTime() <= now.getTime() && now.getTime() < e.endsAt.getTime();
  }
}
