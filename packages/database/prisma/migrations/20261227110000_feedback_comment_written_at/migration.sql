-- AlterTable
ALTER TABLE "OrganizerFeedback" ADD COLUMN     "commentWrittenAt" TIMESTAMP(3);

-- Backfill: existing comments were last written at their row's updatedAt.
UPDATE "OrganizerFeedback" SET "commentWrittenAt" = "updatedAt" WHERE "comment" IS NOT NULL;

-- AlterTable
ALTER TABLE "Outing" ADD COLUMN     "sweepFailedAt" TIMESTAMP(3);
