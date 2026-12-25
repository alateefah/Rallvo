-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('pending', 'approved', 'declined', 'removed', 'left');

-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('guest', 'co_organizer');

-- CreateEnum
CREATE TYPE "AgeRange" AS ENUM ('under_3', 'age_3_5', 'age_6_8', 'age_9_12', 'age_13_plus');

-- CreateTable
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Member" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "status" "MemberStatus" NOT NULL DEFAULT 'pending',
    "role" "MemberRole" NOT NULL DEFAULT 'guest',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Child" (
    "id" TEXT NOT NULL,
    "outingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ageRange" "AgeRange",
    "guardianMemberId" TEXT,
    "guardianConfirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Child_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_token_key" ON "Invitation"("token");

-- CreateIndex
CREATE INDEX "Invitation_outingId_idx" ON "Invitation"("outingId");

-- CreateIndex
CREATE INDEX "Member_outingId_status_idx" ON "Member"("outingId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GuestSession_tokenHash_key" ON "GuestSession"("tokenHash");

-- CreateIndex
CREATE INDEX "GuestSession_memberId_idx" ON "GuestSession"("memberId");

-- CreateIndex
CREATE INDEX "Child_outingId_idx" ON "Child"("outingId");

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestSession" ADD CONSTRAINT "GuestSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Child" ADD CONSTRAINT "Child_outingId_fkey" FOREIGN KEY ("outingId") REFERENCES "Outing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Child" ADD CONSTRAINT "Child_guardianMemberId_fkey" FOREIGN KEY ("guardianMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- HAND-WRITTEN: Prisma cannot model partial unique indexes. This allows only one
-- active (not revoked) Invitation per outing. If a later migration drops it, re-add it
-- (test/partial-index.e2e-spec.ts in apps/api fails the build when it is missing).
CREATE UNIQUE INDEX "invitation_one_active_per_outing" ON "Invitation"("outingId") WHERE "revokedAt" IS NULL;

-- HAND-WRITTEN: allows only one approved co-organizer per outing (same drift guard as above).
CREATE UNIQUE INDEX "member_one_co_organizer_per_outing" ON "Member"("outingId") WHERE "role" = 'co_organizer' AND "status" = 'approved';
