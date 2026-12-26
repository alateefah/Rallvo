-- CreateEnum
CREATE TYPE "FeedbackRating" AS ENUM ('went_well', 'mixed', 'did_not_work');

-- AlterTable
ALTER TABLE "Outing" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "closingWarnedAt" TIMESTAMP(3),
ADD COLUMN     "endedAt" TIMESTAMP(3),
ADD COLUMN     "purgedAt" TIMESTAMP(3),
ADD COLUMN     "reportDeletedEarly" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "OrganizerFeedback" (
    "id" TEXT NOT NULL,
    "organizerId" TEXT NOT NULL,
    "rating" "FeedbackRating" NOT NULL,
    "comment" TEXT,
    "outingRef" TEXT,
    "outingEndedOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizerFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrganizerFeedback_organizerId_outingRef_key" ON "OrganizerFeedback"("organizerId", "outingRef");

-- CreateIndex
CREATE INDEX "Outing_closedAt_purgedAt_idx" ON "Outing"("closedAt", "purgedAt");

-- CreateIndex
CREATE INDEX "Outing_endsAt_closedAt_idx" ON "Outing"("endsAt", "closedAt");

-- AddForeignKey
ALTER TABLE "OrganizerFeedback" ADD CONSTRAINT "OrganizerFeedback_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "Organizer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
