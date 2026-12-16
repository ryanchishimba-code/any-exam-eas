-- Tie a served sibling to the review sitting that launched it.
-- Additive. Apply with `prisma migrate deploy` on the database you intend to update.
-- Do not run this against production from the pull request.

ALTER TABLE "MissedItemReview" ADD COLUMN "servedSessionId" TEXT;
ALTER TABLE "MissedItemReview" ADD COLUMN "servedAt" TIMESTAMP(3);

CREATE INDEX "MissedItemReview_userId_servedSessionId_idx" ON "MissedItemReview"("userId", "servedSessionId");
