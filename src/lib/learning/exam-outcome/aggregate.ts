import { outcomeBoardForFieldId, EXAM_OUTCOME_BOARDS } from "@/lib/learning/exam-outcome/boards";
import { EXAM_OUTCOME, type ExamOutcomeKind } from "@/lib/learning/exam-outcome/kinds";

export type ExamOutcomeCountRow = {
  fieldId: string;
  outcome: string;
  count: number;
};

export type ExamOutcomeBoardSummary = {
  fieldId: string;
  label: string;
  passed: number;
  failed: number;
  rescheduled: number;
  skipped: number;
  /** Passed / (passed + didn't pass), one decimal percent. Null when neither is reported. */
  passRate: number | null;
};

export function passRatePercent(passed: number, failed: number): number | null {
  const decided = passed + failed;
  if (decided <= 0) return null;
  return Math.round((passed / decided) * 1000) / 10;
}

/**
 * Fold raw group counts onto the six live boards.
 * Step field ids roll into USMLE. Unknown boards are left out.
 * Counts only: no student ids, emails, notes, or quotes.
 */
export function summarizeOutcomeCounts(rows: readonly ExamOutcomeCountRow[]): ExamOutcomeBoardSummary[] {
  const totals = new Map<string, Record<ExamOutcomeKind, number>>();
  for (const board of EXAM_OUTCOME_BOARDS) {
    totals.set(board.fieldId, {
      PASSED: 0,
      FAILED: 0,
      RESCHEDULED: 0,
      SKIPPED: 0,
    });
  }

  for (const row of rows) {
    const board = outcomeBoardForFieldId(row.fieldId);
    if (!board) continue;
    const bucket = totals.get(board.fieldId);
    if (!bucket) continue;
    const count = Number.isFinite(row.count) ? Math.max(0, Math.floor(row.count)) : 0;
    if (row.outcome === EXAM_OUTCOME.PASSED) bucket.PASSED += count;
    else if (row.outcome === EXAM_OUTCOME.FAILED) bucket.FAILED += count;
    else if (row.outcome === EXAM_OUTCOME.RESCHEDULED) bucket.RESCHEDULED += count;
    else if (row.outcome === EXAM_OUTCOME.SKIPPED) bucket.SKIPPED += count;
  }

  return EXAM_OUTCOME_BOARDS.map((board) => {
    const bucket = totals.get(board.fieldId)!;
    return {
      fieldId: board.fieldId,
      label: board.label,
      passed: bucket.PASSED,
      failed: bucket.FAILED,
      rescheduled: bucket.RESCHEDULED,
      skipped: bucket.SKIPPED,
      passRate: passRatePercent(bucket.PASSED, bucket.FAILED),
    };
  });
}
