"use client";

import Link from "next/link";
import { Target } from "lucide-react";
import {
  PRACTICE_PROGRESS_HINT,
  PRACTICE_PROGRESS_LABEL,
  PROGRESS_METRICS_DISCLAIMER,
} from "@/lib/site";
import { nclexCatQuestionRange } from "@/lib/full-exam/nclex-length-label";
import { PRACTICE_LINE_SMALL_PRINT } from "@/lib/questions/adaptive-ability";
import {
  catPracticeProgressPct,
  catStopReasonLabel,
} from "@/lib/questions/cat-select";
import type { FullExamCatOutcome } from "@/types/full-exam";
import { feUi } from "@/lib/study/full-exam-ui";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";

type Props = {
  catOutcome: FullExamCatOutcome;
  action?: { href: string; label: string };
};

export function FullExamCatPracticeBand({ catOutcome, action }: Props) {
  if (catOutcome.call) {
    return (
      <section
        aria-labelledby="cat-practice-band-heading"
        className={cn(feUi.panel, "p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6")}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-500/10">
            <Target className="h-5 w-5 text-teal-700" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
              Practice exam
            </p>
            <h2 id="cat-practice-band-heading" className="mt-1 text-[28px] font-semibold tracking-tight text-[var(--color-ink)]">
              {catOutcome.practiceBand.label}
            </h2>
            <p className={cn(feUi.sectionHint, "mt-2")}>{catOutcome.practiceBand.hint}</p>
            <p className="mt-3 text-[11px] leading-relaxed text-[var(--color-ink-muted)]">
              {PRACTICE_LINE_SMALL_PRINT}
            </p>
          </div>
        </div>
        {action ? (
          <Link
            href={action.href}
            className={cn(feUi.footerBtnPrimary, "mt-5 min-h-12 w-full justify-center px-5")}
          >
            {action.label}
          </Link>
        ) : null}
      </section>
    );
  }

  const practicePct = catPracticeProgressPct(catOutcome);
  const stopLabel = catStopReasonLabel(catOutcome.stopReason);
  const answered = catOutcome.correctCount + catOutcome.incorrectCount;

  return (
    <section
      aria-labelledby="cat-practice-band-heading"
      className={cn(feUi.panel, "p-5 sm:p-6")}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-500/10">
          <Target className="h-5 w-5 text-teal-700" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
            Practice CAT · not a pass predictor
          </p>
          <h2 id="cat-practice-band-heading" className={feUi.sectionTitle}>
            {catOutcome.practiceBand.label}
          </h2>
          <p className={cn(feUi.sectionHint, "mt-1")}>{catOutcome.practiceBand.hint}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-black/[0.06] bg-[var(--color-surface)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
            Length
          </p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--color-ink)]">
            {answered} answered · {nclexCatQuestionRange()}
          </p>
        </div>
        <div className="rounded-xl border border-black/[0.06] bg-[var(--color-surface)] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
            Stop
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[var(--color-ink)]">
            {stopLabel ?? "Session ended"}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--color-ink)]">
            {PRACTICE_PROGRESS_LABEL}
          </p>
          <p className="text-xs font-semibold tabular-nums text-[var(--color-ink)]">
            {practicePct}%
          </p>
        </div>
        <Progress value={practicePct} className="mt-1.5 h-1.5 rounded-full bg-black/[0.06]" />
        <p className="mt-1.5 text-[11px] text-[var(--color-ink-muted)]">{PRACTICE_PROGRESS_HINT}</p>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-[var(--color-ink-muted)]">
        {PROGRESS_METRICS_DISCLAIMER}
      </p>
    </section>
  );
}
