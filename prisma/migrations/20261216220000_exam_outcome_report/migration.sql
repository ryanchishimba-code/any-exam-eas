-- Post-exam outcome check-in for one board sitting.
-- outcome: PASSED | FAILED | RESCHEDULED | SKIPPED
-- examDate null means an undated settings log, not a dashboard sitting.
-- Unique (userId, fieldId, examDate) stops a repeat prompt for the same sitting.
-- PostgreSQL treats NULL examDate values as distinct, so undated logs can repeat.
-- Apply with `prisma migrate deploy` on the database you intend to update.
-- Do not run this against production from the pull request.

CREATE TABLE "ExamOutcomeReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "examDate" TEXT,
    "outcome" TEXT NOT NULL,
    "newExamDate" TEXT,
    "notes" VARCHAR(280),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamOutcomeReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ExamOutcomeReport_userId_fieldId_examDate_key" ON "ExamOutcomeReport"("userId", "fieldId", "examDate");

CREATE INDEX "ExamOutcomeReport_fieldId_outcome_idx" ON "ExamOutcomeReport"("fieldId", "outcome");

CREATE INDEX "ExamOutcomeReport_userId_fieldId_updatedAt_idx" ON "ExamOutcomeReport"("userId", "fieldId", "updatedAt");

ALTER TABLE "ExamOutcomeReport" ADD CONSTRAINT "ExamOutcomeReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
