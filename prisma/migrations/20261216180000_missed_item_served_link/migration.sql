-- Link a served sibling back to the retired schedule row.
-- Additive. Apply with `prisma migrate deploy` on the database you intend to update.
-- Do not run this against production from the pull request.

ALTER TABLE "MissedItemReview" ADD COLUMN "servedItemId" TEXT;

CREATE INDEX "MissedItemReview_userId_fieldId_servedItemId_idx" ON "MissedItemReview"("userId", "fieldId", "servedItemId");
