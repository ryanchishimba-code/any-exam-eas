import { calendarDaysUntil } from "@/lib/edtech/exam-date-utils";
import { EXAM_OUTCOME_DAYS_AFTER } from "@/lib/learning/exam-outcome/kinds";

/**
 * True when the saved exam date is at least one calendar day in the past
 * and this sitting has not been answered or dismissed.
 * A missing date stays quiet. The settings form is the path for that case.
 */
export function isExamOutcomeCheckInDue(input: {
  now: Date;
  examDate: string | null;
  reported: boolean;
}): boolean {
  if (input.reported) return false;
  if (!input.examDate) return false;
  const daysUntil = calendarDaysUntil(input.examDate, input.now);
  if (!Number.isFinite(daysUntil)) return false;
  return daysUntil <= -EXAM_OUTCOME_DAYS_AFTER;
}

/** Whole calendar days from a saved exam date until `now`. NaN when the date is not ISO. */
export function daysUntilExam(examDate: string, now: Date): number {
  return calendarDaysUntil(examDate, now);
}
