import { MIXED_SUBJECT_ID } from "@/lib/edtech/practice-links-core";
import { EXAM_CATALOG, isExamSlug } from "@/lib/edtech/exams";

/** Ten-question bank session for the signed-in board. Count 10 is a real bank size. */
export function firstTenQuestionsHref(examSlug: string | null | undefined): string | null {
  if (!examSlug || !isExamSlug(examSlug)) return null;
  const params = new URLSearchParams({
    field: EXAM_CATALOG[examSlug].fieldId,
    mode: "bank",
    count: "10",
  });
  return `/question-bank?${params.toString()}`;
}

/**
 * The first practice set after signup. Mixed topics, ten questions, and
 * autostart so the session opens without another setup screen.
 */
export function firstPracticeSetHref(examSlug: string | null | undefined): string | null {
  if (!examSlug || !isExamSlug(examSlug)) return null;
  const params = new URLSearchParams({
    field: EXAM_CATALOG[examSlug].fieldId,
    mode: "bank",
    subjectId: MIXED_SUBJECT_ID,
    count: "10",
    autostart: "1",
  });
  return `/question-bank?${params.toString()}`;
}

/** True when the URL is the post-signup ten-question set, not a later bank visit. */
export function isFirstPracticeSetPath(path: string): boolean {
  const query = path.split("?")[1] ?? "";
  if (!path.startsWith("/question-bank")) return false;
  const params = new URLSearchParams(query);
  return (
    params.get("mode") === "bank" &&
    params.get("subjectId") === MIXED_SUBJECT_ID &&
    params.get("count") === "10" &&
    params.get("autostart") === "1"
  );
}
