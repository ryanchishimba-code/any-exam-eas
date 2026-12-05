"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExamOutcomeForm, type OutcomeChoice } from "@/components/readiness/ExamOutcomeForm";
import { PracticeGoalsMenu } from "@/components/dashboard/PracticeGoalsMenu";
import type { GoalDomainBar, GoalTrendPoint } from "@/components/dashboard/PracticeGoalsCharts";
import type { DifficultyMix } from "@/lib/learning/served-bank-stats";
import type { ReadinessCriterion } from "@/lib/learning/exam-day-plan";
import { dbUi } from "@/lib/study/dashboard-ui";
import {
  READINESS_LEVEL_LABEL,
  READINESS_THIN_AREA_LABEL,
  type ReadinessLevel,
} from "@/lib/learning/readiness-check/thresholds";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { ReadinessPageData } from "@/lib/learning/readiness-check/service";
import type { ExamAreaScore, PracticeAreaLevel, PracticeEstimate } from "@/lib/learning/practice-estimate";

/** A future exam date means the student has not recorded a result yet. */
export function displayedExamOutcome(
  result: string | null | undefined,
  examDate: string | null | undefined,
  now = new Date()
): OutcomeChoice | null {
  if (result !== "passed" && result !== "not_yet" && result !== "not_taken") return null;
  if (examDate) {
    const iso = examDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const us = examDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const parsed = iso
      ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
      : us
        ? new Date(Number(us[3]), Number(us[1]) - 1, Number(us[2]))
        : new Date(NaN);
    if (Number.isNaN(parsed.getTime())) return null;
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    if (parsed.getTime() > today.getTime()) return null;
  }
  return result;
}

function levelClass(level: string) {
  if (level === "on_track") return "text-[var(--color-accent)]";
  if (level === "getting_close") return "text-[var(--db-ready-review-text,var(--color-ink))]";
  if (level === "not_yet") return "text-[var(--color-ink)]";
  return "text-[var(--color-ink-muted)]";
}

export type ReadinessPracticeProof = {
  /** Same "n of 3 practice goals met" line as the dashboard. */
  headline: string;
  score: number;
  scoreReleased?: boolean;
  measureLine?: string | null;
  estimateLabel?: string | null;
  rangeLabel?: string | null;
  nextLine?: string | null;
  disclaimer: string;
  criteria: ReadinessCriterion[];
  accuracyPct: number | null;
  outlineDepthPct: number | null;
  trend: GoalTrendPoint[];
  domains?: GoalDomainBar[];
  difficultyMix?: DifficultyMix | null;
};

export function ReadinessBoard({
  data,
  practiceEstimate = null,
  practiceProof = null,
  accuracyPct = null,
  outlineDepthPct = null,
  practiceAreas = [],
  examAreas = [],
}: {
  data: ReadinessPageData;
  practiceEstimate?: PracticeEstimate | null;
  /** Same practice goals, accuracy, and outline depth as the dashboard. */
  practiceProof?: ReadinessPracticeProof | null;
  /** Same overall accuracy the dashboard and analytics cards show. */
  accuracyPct?: number | null;
  /** Same outline depth the dashboard and analytics cards show. */
  outlineDepthPct?: number | null;
  /** Levels from saved practice when a baseline check has no area rows yet. */
  practiceAreas?: PracticeAreaLevel[];
  /** Latest submitted exam, by the topic stored on each answer. */
  examAreas?: ExamAreaScore[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<OutcomeChoice | null>(
    displayedExamOutcome(data.outcome?.result, data.examDate)
  );

  async function start(restart = false) {
    setError("");
    setPending(true);
    try {
      const res = await fetch("/api/readiness/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restart }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Could not start the check.");
      router.push(`${ROUTES.readiness}/check`);
    } catch (err) {
      setPending(false);
      setError(err instanceof Error ? err.message : "Could not start the check.");
    }
  }

  async function saveOutcome(result: OutcomeChoice, examDate: string | null) {
    const res = await fetch("/api/readiness/outcome", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result, examDate }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(body.error || "Could not save that.");
    setSaved(result);
    router.refresh();
  }

  const showAreas = data.areas.length > 0;

  return (
    <div className={dbUi.page}>
      <header className="space-y-2">
        <p className={dbUi.eyebrow}>{data.examName} readiness</p>
        <h1 className="text-[32px] font-semibold tracking-[-0.04em] text-[var(--color-ink)] sm:text-[40px]">
          {practiceProof?.headline ?? data.result?.summaryLine ?? "A baseline, then proof you're moving"}
        </h1>
        <p className="max-w-2xl text-[16px] leading-relaxed text-[var(--color-ink-muted)]">
          {practiceProof
            ? `${practiceProof.disclaimer} The ${data.length}-question baseline is a separate check. Area names follow the tags on that check, so each area level is provisional. Fewer than 2 answers stays “Not enough data yet.”`
            : `The overall level is the read that matters. Area names follow the tags on the ${data.length}-question check of standard multiple-choice items, so each area level is provisional. Fewer than 2 answers stays “Not enough data yet.” This is not a prediction of passing.`}
        </p>
        {practiceProof && data.result?.summaryLine ? (
          <p className="max-w-2xl text-[15px] font-medium text-[var(--color-ink)]">
            Baseline: {data.result.summaryLine}
          </p>
        ) : null}
        {data.areas.some((area) => area.thinBank) ? (
          <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            Some tags don&apos;t have enough clean questions to score. Those stay unlabeled. Flagged and non-MCQ items are not used to fill them.
          </p>
        ) : null}
      </header>

      {data.showRestart || saved === "not_yet" ? (
        <section className={cn(dbUi.surface, "p-5 sm:p-6")}>
          <h2 className="text-[24px] font-semibold tracking-[-0.03em] text-[var(--color-ink)]">
            Didn&apos;t pass yet. The work still counts.
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            Take a new baseline so today has a starting line, then practice the areas that look weakest. Your first check stays here, so you can see the distance you&apos;ve already covered.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {data.hasStudyAccess ? (
              <button type="button" className={cn(dbUi.primaryBtn, "min-h-11")} disabled={pending} onClick={() => void start(true)}>
                {pending ? "Building…" : "Start a new baseline"}
              </button>
            ) : (
              <Link href={ROUTES.pricing} prefetch={false} className={cn(dbUi.primaryBtn, "min-h-11")}>
                View plans
              </Link>
            )}
            <Link href={data.todayHref} className={cn(dbUi.ghostBtn, "min-h-11")}>
              Today&apos;s set
            </Link>
          </div>
        </section>
      ) : null}

      {saved === "passed" ? (
        <section className={cn(dbUi.surface, "p-5 sm:p-6")}>
          <h2 className="text-[24px] font-semibold tracking-[-0.03em] text-[var(--color-ink)]">You passed.</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            That&apos;s the result this work was for. Thank you for recording it.
          </p>
        </section>
      ) : null}

      {showAreas ? (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-[13px] font-semibold tracking-tight text-[var(--color-ink)]">Areas</h2>
              <p className="text-[12px] text-[var(--color-ink-muted)]">Provisional, from the current tags.</p>
            </div>
            <Link href={data.todayHref} className="text-[13px] font-semibold text-[var(--color-accent)]">
              Practice in Today
            </Link>
          </div>
          <ul className={dbUi.listSurface}>
            {data.areas.map((area) => {
              const moved = data.progress.find((row) => row.areaId === area.areaId);
              const thin = area.thinBank && area.level === "insufficient";
              return (
                <li key={area.areaId} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[15px] font-semibold tracking-tight text-[var(--color-ink)]" title={area.label}>
                      {area.label}
                    </p>
                    <p className={cn("mt-0.5 text-[13px]", levelClass(area.level))}>
                      {thin
                        ? READINESS_THIN_AREA_LABEL
                        : area.level === "insufficient"
                          ? READINESS_LEVEL_LABEL.insufficient
                          : `Provisional · ${READINESS_LEVEL_LABEL[area.level as ReadinessLevel]}`}
                      {!thin && moved && data.baselineSummary ? ` · ${moved.detail}` : ""}
                    </p>
                  </div>
                  <Link href={area.practiceHref} className={cn(dbUi.ghostBtn, "shrink-0")}>
                    Practice
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : practiceProof ? (
        <section className={cn(dbUi.surface, "p-5 sm:p-6")} data-practice-proof="readiness">
          <PracticeGoalsMenu
            surface="proof"
            headline={practiceProof.headline}
            score={practiceProof.score}
            showScore={practiceProof.scoreReleased === true}
            measureLine={practiceProof.measureLine}
            estimateLabel={practiceProof.estimateLabel}
            rangeLabel={practiceProof.rangeLabel}
            nextLine={practiceProof.nextLine}
            disclaimer={practiceProof.disclaimer}
            criteria={practiceProof.criteria}
            trend={practiceProof.trend}
            domains={practiceProof.domains}
            difficultyMix={practiceProof.difficultyMix}
          />
          {accuracyPct != null || outlineDepthPct != null ? (
            <p className="mt-3 text-[15px] font-medium text-[var(--color-ink)]">
              {accuracyPct != null ? `${accuracyPct}% accuracy` : null}
              {accuracyPct != null && outlineDepthPct != null ? " · " : null}
              {outlineDepthPct != null ? `${outlineDepthPct}% outline depth` : null}
            </p>
          ) : null}
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            {practiceProof.disclaimer}
          </p>
          <p className="mt-2 max-w-2xl text-[15px] font-medium text-[var(--color-ink)]">
            {data.result ? "Baseline check on file." : "Your readiness baseline isn't set yet."}
          </p>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            The baseline is a separate {data.length}-question check. It is not a prediction of passing.
          </p>
          {data.hasStudyAccess ? (
            <button type="button" className={cn(dbUi.ghostBtn, "mt-4 min-h-11")} disabled={pending} onClick={() => void start(false)}>
              {pending ? "Building your check…" : data.result ? "Start a separate 24-question check" : `Start the ${data.length}-question baseline`}
            </button>
          ) : null}
        </section>
      ) : practiceEstimate ? (
        <section className={cn(dbUi.surface, "p-5 sm:p-6")} data-practice-estimate={practiceEstimate.level}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-muted)]">
            Estimated performance
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.03em] text-[var(--color-ink)]">
            {practiceEstimate.levelLabel}
          </h2>
          <p className="mt-2 text-[15px] font-medium text-[var(--color-ink)]">{practiceEstimate.label}</p>
          {accuracyPct != null || outlineDepthPct != null ? (
            <p className="mt-2 text-[15px] font-medium text-[var(--color-ink)]">
              {accuracyPct != null ? `${accuracyPct}% accuracy` : null}
              {accuracyPct != null && outlineDepthPct != null ? " · " : null}
              {outlineDepthPct != null ? `${outlineDepthPct}% outline depth` : null}
            </p>
          ) : null}
          <p className="mt-2 max-w-2xl text-[15px] font-medium text-[var(--color-ink)]">
            {data.result ? "Baseline check on file." : "Your readiness baseline isn't set yet."}
          </p>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            {practiceEstimate.summary}
          </p>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            {practiceEstimate.explanation} The separate baseline check is {data.length} questions.
          </p>
          {practiceAreas.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {practiceAreas.map((area) => (
                <li key={area.id} className="flex items-center justify-between gap-3 text-[14px]">
                  <span className="font-semibold text-[var(--color-ink)]">{area.label}</span>
                  <span className={levelClass(area.level)}>{area.detail}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {examAreas.length > 0 ? (
            <div className="mt-4">
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-muted)]">
                Latest exam by area
              </p>
              <ul className="mt-2 space-y-1.5">
                {examAreas.map((area) => (
                  <li key={area.topic} className="flex items-center justify-between gap-3 text-[14px] text-[var(--color-ink)]">
                    <span>{area.topic}</span>
                    <span className="tabular-nums">
                      {area.pct}% · {area.correct}/{area.total}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {data.hasStudyAccess ? (
            <button type="button" className={cn(dbUi.ghostBtn, "mt-4 min-h-11")} disabled={pending} onClick={() => void start(false)}>
              {pending ? "Building your check…" : data.result ? "Start a separate 24-question check" : `Start the ${data.length}-question baseline`}
            </button>
          ) : null}
        </section>
      ) : (
        <section className={cn(dbUi.surface, "p-5 sm:p-6")}>
          <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-[var(--color-ink)]">
            Your readiness baseline isn&apos;t set yet
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-ink-muted)]">
            Start with {data.length} questions drawn from the bank. You can skip it and come back.
          </p>
          {data.hasStudyAccess ? (
            <button type="button" className={cn(dbUi.primaryBtn, "mt-4 min-h-11")} disabled={pending} onClick={() => void start(false)}>
              {pending ? "Building your check…" : "Start baseline"}
            </button>
          ) : (
            <Link href={ROUTES.pricing} prefetch={false} className={cn(dbUi.primaryBtn, "mt-4 min-h-11")}>
              View plans
            </Link>
          )}
        </section>
      )}

      {data.result && data.hasStudyAccess ? (
        <div className="flex flex-wrap gap-2">
          {data.resume ? (
            <button type="button" className={cn(dbUi.primaryBtn, "min-h-11")} disabled={pending} onClick={() => void start(false)}>
              Continue check
            </button>
          ) : (
            <button type="button" className={cn(dbUi.ghostBtn, "min-h-11")} disabled={pending} onClick={() => void start(false)}>
              {data.result.retakeDue ? "Retake check" : "Retake now"}
            </button>
          )}
        </div>
      ) : null}

      <section className={cn(dbUi.surface, "p-5 sm:p-6")}>
        <ExamOutcomeForm
          examName={data.examName}
          examDate={data.examDate}
          selected={saved}
          onSubmit={saveOutcome}
        />
      </section>

      {data.history.length > 1 ? (
        <section className="space-y-2">
          <h2 className="text-[13px] font-semibold text-[var(--color-ink)]">Earlier checks</h2>
          <ul className="space-y-2">
            {data.history.map((row) => (
              <li key={row.id} className="text-[14px] leading-relaxed text-[var(--color-ink-muted)]">
                <span className="font-semibold text-[var(--color-ink)]">
                  {row.isBaseline ? "Baseline" : row.kind === "restart" ? "New baseline" : "Retake"}
                </span>
                {row.completedAt
                  ? ` · ${new Date(row.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                  : ""}
                {row.summaryLine ? ` · ${row.summaryLine}` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {error ? <p className="text-[14px] text-[var(--color-ink)]">{error}</p> : null}
    </div>
  );
}
