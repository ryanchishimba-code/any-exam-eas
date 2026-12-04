import Link from "next/link";
import { boardAccentPillClass } from "@/lib/marketing/board-accent";
import {
  TRIAL_NEXT_PRIMARY_LABEL,
  type TrialNextStepModel,
} from "@/lib/trial/trial-next-step";
import { cn } from "@/lib/utils";

/**
 * One primary action. The upgrade line is a text link, not a second button.
 */
export function TrialNextStepCard({ model }: { model: TrialNextStepModel }) {
  const pillClass = boardAccentPillClass(model.examSlug);

  return (
    <section
      className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)]/95 p-4 backdrop-blur-sm sm:p-5"
      aria-label="Next step"
      data-trial-next-step="true"
    >
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--color-accent)]">
        Next step
      </p>
      <p className="mt-2 text-[15px] leading-snug text-[var(--color-ink)]">{model.usageLine}</p>
      <Link
        href={model.practiceHref}
        data-trial-next-primary="true"
        className={cn(
          pillClass,
          "mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-full px-5 py-2.5 text-center text-[14px] font-semibold text-white shadow-sm sm:w-auto sm:text-[15px]"
        )}
      >
        <span className="whitespace-nowrap">{TRIAL_NEXT_PRIMARY_LABEL}</span>
      </Link>
      <p className="mt-3 text-[13px] leading-snug text-[var(--color-ink-muted)]">
        <Link href={model.upgradeHref} className="font-semibold text-[var(--color-ink)] hover:underline">
          {model.upgradeLabel}
        </Link>
        <span>. {model.cancelLine}</span>
      </p>
    </section>
  );
}
