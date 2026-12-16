-- Additive calibration columns beside the 1–5 difficulty tag.
-- Nullable. Existing rows stay unchanged. Do not overwrite difficulty.

ALTER TABLE "QuestionBankItem" ADD COLUMN "difficultyLogit" DOUBLE PRECISION;
ALTER TABLE "QuestionBankItem" ADD COLUMN "calibrationN" INTEGER;
ALTER TABLE "QuestionBankItem" ADD COLUMN "calibratedAt" TIMESTAMP(3);
