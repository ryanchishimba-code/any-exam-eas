-- Additive schedule for missed questions (1 day, then 3, then 7).
-- Does not alter QuestionMastery or RemediationMasteryMark.
-- Apply with `prisma migrate deploy` on the database you intend to update.
-- Do not run this against production from the pull request.

CREATE TABLE "MissedItemReview" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "topicKey" TEXT,
    "stage" INTEGER NOT NULL DEFAULT 0,
    "nextDue" TIMESTAMP(3) NOT NULL,
    "lastSessionId" TEXT,
    "lastMissAt" TIMESTAMP(3),
    "lastReviewAt" TIMESTAMP(3),
    "clearedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissedItemReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MissedItemReview_userId_fieldId_itemId_key" ON "MissedItemReview"("userId", "fieldId", "itemId");

CREATE INDEX "MissedItemReview_userId_fieldId_clearedAt_nextDue_idx" ON "MissedItemReview"("userId", "fieldId", "clearedAt", "nextDue");

ALTER TABLE "MissedItemReview" ADD CONSTRAINT "MissedItemReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
