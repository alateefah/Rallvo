-- CreateEnum
CREATE TYPE "NotifyStatus" AS ENUM ('not_confirmed', 'ready', 'unavailable');

-- AlterTable
ALTER TABLE "Outing" ADD COLUMN "organizerNotifyStatus" "NotifyStatus" NOT NULL DEFAULT 'not_confirmed',
ADD COLUMN "organizerNotifyConfirmedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Member" ADD COLUMN "notifyStatus" "NotifyStatus" NOT NULL DEFAULT 'not_confirmed',
ADD COLUMN "notifyConfirmedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "memberId" TEXT,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "testSentAt" TIMESTAMP(3),

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PushSubscription_outingId_idx" ON "PushSubscription"("outingId");

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- HAND-WRITTEN: Prisma cannot model partial unique indexes. One subscription per member per
-- outing, and one for the organizer (memberId IS NULL). test/partial-index.e2e-spec.ts in
-- apps/api fails the build when either is missing.
CREATE UNIQUE INDEX "push_subscription_one_per_member" ON "PushSubscription"("outingId", "memberId") WHERE "memberId" IS NOT NULL;

CREATE UNIQUE INDEX "push_subscription_one_organizer" ON "PushSubscription"("outingId") WHERE "memberId" IS NULL;
