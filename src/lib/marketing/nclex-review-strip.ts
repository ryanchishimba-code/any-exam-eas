import { clinicalReviewerForExam } from "@/lib/marketing/company";

export const NCLEX_REVIEW_HEADING = "How questions are reviewed";

export const NCLEX_REVIEW_GUIDELINE_LINE =
  "Each answer key is checked against current clinical guidelines.";

export const NCLEX_REVIEW_CHECKS_LINE =
  "Two independent checks come before a question is shown.";

/** Named reviewer only when the public reviewer list already includes one. */
export function nclexReviewerLine(): string | null {
  const reviewer = clinicalReviewerForExam("nclex");
  if (!reviewer) return null;
  return `Nursing review is led by ${reviewer.displayName}.`;
}

export function nclexReviewLines(): string[] {
  const named = nclexReviewerLine();
  return named
    ? [NCLEX_REVIEW_GUIDELINE_LINE, NCLEX_REVIEW_CHECKS_LINE, named]
    : [NCLEX_REVIEW_GUIDELINE_LINE, NCLEX_REVIEW_CHECKS_LINE];
}
