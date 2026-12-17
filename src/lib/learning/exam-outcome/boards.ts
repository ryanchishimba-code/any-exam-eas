import { EXAM_CATALOG, SIGNUP_EXAM_SLUGS, examSlugFromFieldId } from "@/lib/edtech/exams";
import type { ExamSlug } from "@/types/edtech";

/**
 * One config row per live signup board.
 * USMLE steps share field id `usmle` because the saved exam date is one date
 * for the exam, not one date per step. Other boards use their bank field id.
 */
export type ExamOutcomeBoard = {
  fieldId: string;
  examSlug: ExamSlug;
  label: string;
};

export const EXAM_OUTCOME_BOARDS: readonly ExamOutcomeBoard[] = SIGNUP_EXAM_SLUGS.map(
  (examSlug) => {
    const exam = EXAM_CATALOG[examSlug];
    return {
      examSlug,
      label: exam.shortName,
      fieldId: examSlug === "usmle" ? "usmle" : exam.fieldId,
    };
  }
);

const BY_SLUG = new Map(EXAM_OUTCOME_BOARDS.map((board) => [board.examSlug, board]));
const BY_FIELD = new Map(EXAM_OUTCOME_BOARDS.map((board) => [board.fieldId, board]));

export function outcomeBoardForExamSlug(examSlug: ExamSlug): ExamOutcomeBoard | null {
  return BY_SLUG.get(examSlug) ?? null;
}

/**
 * Resolve a bank field, a step field, or the stored board field id.
 * MPJE and unknown ids return null. They are not a live outcome board.
 */
export function outcomeBoardForFieldId(fieldId: string): ExamOutcomeBoard | null {
  const trimmed = fieldId.trim();
  const direct = BY_FIELD.get(trimmed);
  if (direct) return direct;
  const slug = examSlugFromFieldId(trimmed);
  if (!slug) return null;
  return outcomeBoardForExamSlug(slug);
}
