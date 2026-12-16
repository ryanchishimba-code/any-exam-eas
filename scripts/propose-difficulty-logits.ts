#!/usr/bin/env node
/**
 * Propose QuestionBankItem.difficultyLogit from scored attempts.
 *
 * Dry-run only. This script never writes.
 *   npx tsx scripts/propose-difficulty-logits.ts --field nursing
 *
 * A logit is proposed only after 20 scored attempts, then shrunk toward zero.
 * The 1–5 difficulty tag is not changed.
 */
import { loadEnvFiles, ensureDatabaseUrlEnv } from "./resolve-database-url.mjs";

loadEnvFiles();
ensureDatabaseUrlEnv();

import { PrismaClient } from "@prisma/client";
import { proposeDifficultyLogits } from "../src/lib/exam-prep/difficulty-logit";

function arg(name: string): string | null {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

async function main() {
  if (process.argv.includes("--apply") || process.argv.includes("--undo")) {
    console.error("This script is dry-run only. It does not write difficultyLogit.");
    process.exit(1);
  }

  const fieldId = arg("--field") ?? "nursing";
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRaw<
      { id: string; answered: number; correct: number }[]
    >`
      SELECT qbi.id,
        COUNT(qa.id)::int AS answered,
        COALESCE(SUM(CASE WHEN qa.correct THEN 1 ELSE 0 END), 0)::int AS correct
      FROM "QuestionBankItem" qbi
      JOIN "QuestionAttempt" qa ON qa."bankItemId" = qbi.id
      WHERE qbi."fieldId" = ${fieldId}
        AND qbi.active = true
        AND qbi."qaPassed" = true
      GROUP BY qbi.id
    `;
    const proposals = proposeDifficultyLogits(rows);
    console.log(
      `${fieldId}: ${rows.length} served items with attempts, ${proposals.length} logits proposed. Nothing was written.`
    );
    for (const proposal of proposals.slice(0, 20)) {
      console.log(
        `${proposal.id}  logit ${proposal.logit.toFixed(3)}  (${proposal.correct}/${proposal.answered})`
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
