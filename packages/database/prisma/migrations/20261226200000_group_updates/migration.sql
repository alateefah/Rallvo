-- CreateEnum
CREATE TYPE "UpdateReplyKind" AS ENUM ('in', 'not_me', 'on_my_way', 'at_meeting_point');

-- CreateEnum
CREATE TYPE "UpdateStatus" AS ENUM ('open', 'replaced', 'closed');

-- AlterTable
ALTER TABLE "QuestionReply" ADD COLUMN     "note" TEXT;

-- CreateTable
CREATE TABLE "GroupUpdate" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "postedByMemberId" TEXT,
    "text" TEXT NOT NULL,
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "late" BOOLEAN NOT NULL,
    "seq" BIGINT NOT NULL DEFAULT nextval('coordination_statement_seq'::regclass),
    "status" "UpdateStatus" NOT NULL DEFAULT 'open',
    "pushedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closedByMemberId" TEXT,
    "closedByOrganizer" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "GroupUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UpdateReply" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "memberId" TEXT,
    "kind" "UpdateReplyKind" NOT NULL,
    "note" TEXT,
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "late" BOOLEAN NOT NULL,
    "seq" BIGINT NOT NULL DEFAULT nextval('coordination_statement_seq'::regclass),

    CONSTRAINT "UpdateReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupUpdate_seq_key" ON "GroupUpdate"("seq");

-- CreateIndex
CREATE INDEX "GroupUpdate_outingId_receivedAt_idx" ON "GroupUpdate"("outingId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UpdateReply_seq_key" ON "UpdateReply"("seq");

-- CreateIndex
CREATE INDEX "UpdateReply_updateId_receivedAt_idx" ON "UpdateReply"("updateId", "receivedAt");

-- AddForeignKey
ALTER TABLE "GroupUpdate" ADD CONSTRAINT "GroupUpdate_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupUpdate" ADD CONSTRAINT "GroupUpdate_postedByMemberId_fkey" FOREIGN KEY ("postedByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupUpdate" ADD CONSTRAINT "GroupUpdate_closedByMemberId_fkey" FOREIGN KEY ("closedByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UpdateReply" ADD CONSTRAINT "UpdateReply_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "GroupUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UpdateReply" ADD CONSTRAINT "UpdateReply_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- HAND-WRITTEN: Prisma cannot model partial unique indexes. Allows only one open update per
-- outing. test/partial-index.e2e-spec.ts in apps/api fails the build when it is missing.
CREATE UNIQUE INDEX "group_update_one_open_per_outing" ON "GroupUpdate"("outingId") WHERE "status" = 'open';
