/**
 * A second Start, a few seconds after the first, used to leave the first
 * NCLEX sitting in_progress with no answers. Close those empty rows.
 * A sitting that already has an answer stays in_progress so Continue can
 * resume it. A row started in the last few seconds stays too, so two
 * overlapping start requests cannot abandon each other.
 */
export const PRIOR_EMPTY_EXAM_MIN_AGE_MS = 5_000;

export function shouldClosePriorEmptyExam(input: {
  answerCount: number;
  startedAt: Date;
  now?: Date;
}): boolean {
  if (input.answerCount !== 0) return false;
  const now = input.now ?? new Date();
  return now.getTime() - input.startedAt.getTime() >= PRIOR_EMPTY_EXAM_MIN_AGE_MS;
}
