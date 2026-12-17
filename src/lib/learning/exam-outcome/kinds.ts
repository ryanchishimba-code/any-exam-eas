/** Self-reported result for one board sitting. Stored values, not button copy. */
export const EXAM_OUTCOME = {
  PASSED: "PASSED",
  FAILED: "FAILED",
  RESCHEDULED: "RESCHEDULED",
  SKIPPED: "SKIPPED",
} as const;

export type ExamOutcomeKind = (typeof EXAM_OUTCOME)[keyof typeof EXAM_OUTCOME];

const OUTCOMES = new Set<string>(Object.values(EXAM_OUTCOME));

export function isExamOutcomeKind(value: unknown): value is ExamOutcomeKind {
  return typeof value === "string" && OUTCOMES.has(value);
}

/** Student-facing labels. Admin counts use the same words. */
export const EXAM_OUTCOME_LABEL: Record<ExamOutcomeKind, string> = {
  PASSED: "Passed",
  FAILED: "Didn't pass",
  RESCHEDULED: "Rescheduled",
  SKIPPED: "Not now",
};

/** Optional note length. Enforced in validation and the column width. */
export const EXAM_OUTCOME_NOTE_MAX = 280;

/** Dashboard check-in opens this many calendar days after the saved exam date. */
export const EXAM_OUTCOME_DAYS_AFTER = 1;

export const EXAM_OUTCOME_SOURCE = {
  checkIn: "check-in",
  settings: "settings",
} as const;

export type ExamOutcomeSource = (typeof EXAM_OUTCOME_SOURCE)[keyof typeof EXAM_OUTCOME_SOURCE];
