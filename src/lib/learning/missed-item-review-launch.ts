import { MIXED_SUBJECT_ID } from "@/lib/edtech/practice-links-core";
import { ROUTES } from "@/lib/routes";
import { MISSED_REVIEW_SET_LIMIT } from "@/lib/learning/missed-item-schedule";

/**
 * Opens the existing Review incorrect player on today's due missed questions.
 * The field id is whatever board the student is studying. The schedule does not branch on it.
 */
export function missedQuestionsReviewHref(fieldId: string): string {
  const qs = new URLSearchParams({
    field: fieldId,
    mode: "bank",
    subjectId: MIXED_SUBJECT_ID,
    style: "review_incorrect",
    count: String(MISSED_REVIEW_SET_LIMIT),
    autostart: "1",
    missedDue: "1",
  });
  return `${ROUTES.questionBank}?${qs.toString()}`;
}
