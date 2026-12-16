import Link from "next/link";
import { missedQuestionsReviewHref } from "@/lib/learning/missed-item-review-launch";
import { MISSED_QUESTIONS_CARD_LINE } from "@/lib/learning/missed-item-schedule";

/**
 * Home card for missed questions that are due. Hidden when the set is empty.
 * One action, sized for a thumb. The field id is the board the student is on.
 */
export function DashboardMissedQuestions({
  fieldId,
  dueCount,
}: {
  fieldId: string;
  dueCount: number;
}) {
  const due = Math.max(0, Math.floor(dueCount) || 0);
  if (!fieldId.trim() || due < 1) return null;

  const noun = due === 1 ? "question" : "questions";

  return (
    <section
      aria-labelledby="missed-questions-heading"
      className="rounded-2xl border border-[var(--color-border)]/80 bg-[var(--color-surface-elevated)] p-4 shadow-[var(--shadow-apple-sm)] sm:p-5"
    >
      <h2
        id="missed-questions-heading"
        className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--color-ink)]"
      >
        Missed questions
      </h2>
      <p className="mt-1 text-[20px] font-semibold tracking-[-0.03em] text-[var(--color-ink)] sm:text-[22px]">
        {due} missed {noun} {due === 1 ? "is" : "are"} due
      </p>
      <p className="mt-1 text-[13px] leading-relaxed text-[var(--color-ink-muted)]">
        {MISSED_QUESTIONS_CARD_LINE}
      </p>
      <Link
        href={missedQuestionsReviewHref(fieldId)}
        data-testid="start-missed-review"
        className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--color-accent)] px-6 text-[16px] font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] transition hover:opacity-95 active:scale-[0.98]"
      >
        Start review
      </Link>
    </section>
  );
}
