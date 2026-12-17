/** Prisma missing-table / missing-column. Callers hide the check-in and do not throw. */
export function isExamOutcomeSchemaGap(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  if (code === "P2021" || code === "P2022") return true;
  const message = "message" in error ? String((error as { message: unknown }).message) : "";
  return /ExamOutcomeReport/i.test(message) && /does not exist/i.test(message);
}
