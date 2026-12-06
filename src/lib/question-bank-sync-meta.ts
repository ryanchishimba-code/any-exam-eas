import { stripNul } from "@/lib/postgres-text";
import { prisma } from "@/lib/prisma";

/** Latest bank sync row. Split from the generator so practice start does not load it. */
export async function getLastQuestionBankSync() {
  return prisma.questionBankSync.findFirst({
    orderBy: { finishedAt: "desc" },
  });
}

/**
 * Serve-ready count for a (field, subject).
 * The cron snapshot already applied active, qaPassed, eligibility, and the
 * Step 2 / Step 3 split. Practice start must not count QuestionBankItem.
 */
export async function getSubjectQuestionCount(fieldId: string, subjectId: string) {
  const { sqlQuery } = await import("@/lib/db");
  const rows = (await sqlQuery(
    `
    SELECT COALESCE(SUM("count"), 0)::int AS count
    FROM "ActiveInventoryCount"
    WHERE "fieldId" = $1
      AND "subjectId" = $2
    `,
    [stripNul(fieldId), stripNul(subjectId)],
    { timeoutMs: 5_000 }
  )) as Array<{ count: number }>;
  return Number(rows[0]?.count ?? 0);
}
