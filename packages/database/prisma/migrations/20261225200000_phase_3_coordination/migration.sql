-- CreateEnum
CREATE TYPE "ReportKind" AS ENUM ('with_me', 'can_see', 'saw_earlier', 'no_longer');

-- CreateEnum
CREATE TYPE "ReplyKind" AS ENUM ('with_me', 'can_see', 'saw_earlier', 'not_with_me', 'checking', 'unable');

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('open', 'resolved', 'unresolved', 'canceled');

-- HAND-WRITTEN: one sequence shared by ChildReport and QuestionReply, so statements with the same
-- receivedAt are ordered by insert order (never by random ids).
CREATE SEQUENCE "coordination_statement_seq";

-- CreateTable
CREATE TABLE "ClientTap" (
    "outingId" TEXT NOT NULL,
    "clientRef" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientTap_pkey" PRIMARY KEY ("outingId","clientRef")
);

-- CreateTable
CREATE TABLE "ChildReport" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "memberId" TEXT,
    "kind" "ReportKind" NOT NULL,
    "place" TEXT,
    "observedAt" TIMESTAMP(3),
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "late" BOOLEAN NOT NULL,
    "questionId" TEXT,
    "seq" BIGINT NOT NULL DEFAULT nextval('coordination_statement_seq'::regclass),

    CONSTRAINT "ChildReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhereaboutsQuestion" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "askedByMemberId" TEXT,
    "text" TEXT,
    "status" "QuestionStatus" NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedByMemberId" TEXT,
    "closedByOrganizer" BOOLEAN NOT NULL DEFAULT false,
    "sortedWith" TEXT,

    CONSTRAINT "WhereaboutsQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionReply" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "memberId" TEXT,
    "kind" "ReplyKind" NOT NULL,
    "reportId" TEXT,
    "tappedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "late" BOOLEAN NOT NULL,
    "seq" BIGINT NOT NULL DEFAULT nextval('coordination_statement_seq'::regclass),

    CONSTRAINT "QuestionReply_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionReminder" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "sentByMemberId" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "recipientCount" INTEGER NOT NULL,

    CONSTRAINT "QuestionReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChildReport_seq_key" ON "ChildReport"("seq");

-- CreateIndex
CREATE INDEX "ChildReport_childId_receivedAt_idx" ON "ChildReport"("childId", "receivedAt");

-- CreateIndex
CREATE INDEX "ChildReport_outingId_idx" ON "ChildReport"("outingId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionReply_seq_key" ON "QuestionReply"("seq");

-- CreateIndex
CREATE INDEX "WhereaboutsQuestion_outingId_status_idx" ON "WhereaboutsQuestion"("outingId", "status");

-- CreateIndex
CREATE INDEX "WhereaboutsQuestion_childId_idx" ON "WhereaboutsQuestion"("childId");

-- CreateIndex
CREATE INDEX "QuestionReply_questionId_receivedAt_idx" ON "QuestionReply"("questionId", "receivedAt");

-- CreateIndex
CREATE INDEX "QuestionReminder_questionId_sentAt_idx" ON "QuestionReminder"("questionId", "sentAt");

-- AddForeignKey
ALTER TABLE "ClientTap" ADD CONSTRAINT "ClientTap_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChildReport" ADD CONSTRAINT "ChildReport_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChildReport" ADD CONSTRAINT "ChildReport_childId_fkey" FOREIGN KEY ("childId") REFERENCES "Child"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChildReport" ADD CONSTRAINT "ChildReport_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhereaboutsQuestion" ADD CONSTRAINT "WhereaboutsQuestion_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhereaboutsQuestion" ADD CONSTRAINT "WhereaboutsQuestion_childId_fkey" FOREIGN KEY ("childId") REFERENCES "Child"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhereaboutsQuestion" ADD CONSTRAINT "WhereaboutsQuestion_askedByMemberId_fkey" FOREIGN KEY ("askedByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhereaboutsQuestion" ADD CONSTRAINT "WhereaboutsQuestion_closedByMemberId_fkey" FOREIGN KEY ("closedByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionReply" ADD CONSTRAINT "QuestionReply_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "WhereaboutsQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionReply" ADD CONSTRAINT "QuestionReply_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionReply" ADD CONSTRAINT "QuestionReply_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "ChildReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionReminder" ADD CONSTRAINT "QuestionReminder_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "WhereaboutsQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionReminder" ADD CONSTRAINT "QuestionReminder_sentByMemberId_fkey" FOREIGN KEY ("sentByMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- HAND-WRITTEN: Prisma cannot model partial unique indexes. Allows only one open question per
-- child. test/partial-index.e2e-spec.ts in apps/api fails the build when it is missing.
CREATE UNIQUE INDEX "whereabouts_question_one_open_per_child" ON "WhereaboutsQuestion"("childId") WHERE "status" = 'open';
