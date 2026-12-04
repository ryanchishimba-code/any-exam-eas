import Link from "next/link";
import { cn } from "@/lib/utils";
import { boardAccentPillClass } from "@/lib/marketing/board-accent";
import type { ExamSlug } from "@/types/edtech";

type Props = {
  examSlug: ExamSlug;
  boardName: string;
  href: string;
  cue: string;
};

/**
 * First screen for a trial that has not answered a question.
 * One action, the board's pill, and the trial cue. The rest of the dashboard stays below.
 */
export function TrialDayOneStart({ examSlug, boardName, href, cue }: Props) {
  return (
    <section
      aria-labelledby="trial-day-one-heading"
      className="px-2 py-14 sm:py-20"
    >
      <div className="mx-auto flex max-w-xl flex-col items-center text-center">
        <p className="text-[15px] font-medium tracking-[-0.01em] text-[var(--color-ink-muted)]">
          {boardName}
        </p>
        <h2
          id="trial-day-one-heading"
          className="mt-4 max-w-[14ch] text-[40px] font-semibold leading-[1.05] tracking-[-0.045em] text-[var(--color-ink)] sm:text-[56px]"
        >
          Start your first 10 questions
        </h2>
        <p className="mt-6 text-[15px] tabular-nums text-[var(--color-ink-muted)]">{cue}</p>
        <Link
          href={href}
          className={cn(
            boardAccentPillClass(examSlug),
            "mt-10 inline-flex min-h-12 items-center justify-center rounded-full px-8 py-3 text-[17px] font-semibold text-white"
          )}
        >
          Start your first 10 questions
        </Link>
      </div>
    </section>
  );
}
