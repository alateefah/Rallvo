
-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('open', 'reunited', 'mistaken', 'unresolved');

-- CreateEnum
CREATE TYPE "AlertResponseKind" AS ENUM ('acknowledge', 'checking', 'can_see', 'saw_earlier', 'with_child', 'staff_contacted');

-- CreateEnum
CREATE TYPE "AlertDeliveryState" AS ENUM ('pending', 'sent', 'failed');

-- AlterTable
ALTER TABLE "ChildReport" ADD COLUMN     "alertId" TEXT;

-- CreateTable
CREATE TABLE "UrgentAlert" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "raisedByMemberId" TEXT,
    "note" TEXT,
    "questionId" TEXT,
    "status" "AlertStatus" NOT NULL DEFAULT 'open',
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "late" BOOLEAN NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedByMemberId" TEXT,
    "closedByOrganizer" BOOLEAN NOT NULL DEFAULT false,
    "reunitedWith" TEXT,

    CONSTRAINT "UrgentAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertResponse" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "memberId" TEXT,
    "kind" "AlertResponseKind" NOT NULL,
    "place" TEXT,
    "observedAt" TIMESTAMP(3),
    "note" TEXT,
    "reportId" TEXT,
    "seq" BIGINT NOT NULL DEFAULT nextval('coordination_statement_seq'::regclass),
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "late" BOOLEAN NOT NULL,

    CONSTRAINT "AlertResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertRecipient" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "memberId" TEXT,

    CONSTRAINT "AlertRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertDelivery" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "memberId" TEXT,
    "subscriptionId" TEXT,
    "state" "AlertDeliveryState" NOT NULL DEFAULT 'pending',
    "sentAt" TIMESTAMP(3),
    "deviceAt" TIMESTAMP(3),
    "receiptHash" TEXT NOT NULL,

    CONSTRAINT "AlertDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UrgentAlert_outingId_idx" ON "UrgentAlert"("outingId");

-- CreateIndex
CREATE UNIQUE INDEX "AlertResponse_seq_key" ON "AlertResponse"("seq");

-- CreateIndex
CREATE INDEX "AlertResponse_alertId_receivedAt_idx" ON "AlertResponse"("alertId", "receivedAt");

-- CreateIndex
CREATE INDEX "AlertRecipient_alertId_idx" ON "AlertRecipient"("alertId");

-- CreateIndex
CREATE UNIQUE INDEX "AlertDelivery_receiptHash_key" ON "AlertDelivery"("receiptHash");

-- CreateIndex
CREATE INDEX "AlertDelivery_alertId_idx" ON "AlertDelivery"("alertId");

-- CreateIndex
CREATE INDEX "ChildReport_alertId_idx" ON "ChildReport"("alertId");

-- AddForeignKey
ALTER TABLE "ChildReport" ADD CONSTRAINT "ChildReport_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "UrgentAlert"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrgentAlert" ADD CONSTRAINT "UrgentAlert_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrgentAlert" ADD CONSTRAINT "UrgentAlert_childId_fkey" FOREIGN KEY ("childId") REFERENCES "Child"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrgentAlert" ADD CONSTRAINT "UrgentAlert_raisedByMemberId_fkey" FOREIGN KEY ("raisedByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrgentAlert" ADD CONSTRAINT "UrgentAlert_closedByMemberId_fkey" FOREIGN KEY ("closedByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrgentAlert" ADD CONSTRAINT "UrgentAlert_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "WhereaboutsQuestion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertResponse" ADD CONSTRAINT "AlertResponse_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "UrgentAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertResponse" ADD CONSTRAINT "AlertResponse_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertResponse" ADD CONSTRAINT "AlertResponse_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "ChildReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertRecipient" ADD CONSTRAINT "AlertRecipient_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "UrgentAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertRecipient" ADD CONSTRAINT "AlertRecipient_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "UrgentAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "PushSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- HAND-WRITTEN: Prisma cannot model partial unique indexes. Allows only one open urgent alert per
-- child. test/partial-index.e2e-spec.ts in apps/api fails the build when it is missing.
CREATE UNIQUE INDEX "urgent_alert_one_open_per_child" ON "UrgentAlert"("childId") WHERE "status" = 'open';
