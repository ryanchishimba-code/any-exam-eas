"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Layers } from "lucide-react";
import { DashboardMissedQuestions } from "@/components/dashboard/DashboardMissedQuestions";
import { PracticeGoalsMenu } from "@/components/dashboard/PracticeGoalsMenu";
import {
  listedWeakTopics,
  trendAxisDay,
  weakTopicMissLabel,
  weakTopicMissed,
  type StudentDashboardData,
} from "@/lib/learning/student-dashboard";
import type { ExamDayReadiness } from "@/lib/learning/exam-day-plan";
import { PRACTICE_MEASURE_DISCLAIMER } from "@/lib/learning/practice-measure";
import {
  practiceEstimateFromHistory,
  sharedPracticeRead,
} from "@/lib/learning/practice-estimate";
import { weakTopicSessionHref } from "@/lib/learning/weak-area-practice-href";
import type { LearningProfileSnapshot } from "@/lib/learning/types";
import { EXAM_CATALOG, examFieldIds, examSlugFromFieldId } from "@/lib/edtech/exams";
import { expandReviewFieldIds } from "@/lib/learning/review-queue-launch";
import { recentTestHref } from "@/lib/edtech/recent-test-links";
import { spacedReviewHref } from "@/lib/edtech/practice-links";
import { studyFeedForExam } from "@/lib/study-feed/catalog";
import { fullExamLaunchHref } from "@/lib/full-exam/config";
import { studyUi } from "@/lib/study/study-ui";
import { RemediationPanel } from "@/components/dashboard/RemediationPanel";
import { PhoneFold } from "@/components/study/PhoneFold";
import { FormatPracticePanel } from "@/components/analytics/FormatPracticePanel";
import type { FormatCounts } from "@/lib/inventory/active-questions";
import type { OpenRemediationSummary } from "@/lib/learning/remediation-loop";
import type { ExamSlug } from "@/types/edtech";
import { Button } from "@/components/ui/Button";
import { SocialShareBar } from "@/components/social/SocialShareBar";
import { cn } from "@/lib/utils";
import {
  filterStudentFacingWeakTopics,
  formatConceptLabel,
  isInternalMasteryConceptKey,
} from "@/lib/learning/concept-labels";

type AnalyticsPayload = {
  dashboard: StudentDashboardData;
  profile: LearningProfileSnapshot | null;
};

export function StudentAnalyticsDashboard({
  examSlug,
  examName,
  fieldId,
  openRemediation = null,
  initialData,
  formats = null,
  practice = null,
  practiceRead = null,
  servedSubjectCounts = null,
  missedDueCount = 0,
}: {
  examSlug: ExamSlug;
  examName: string;
  fieldId?: string;
  openRemediation?: OpenRemediationSummary | null;
  initialData?: AnalyticsPayload;
  formats?: FormatCounts | null;
  /** Same practice measure the dashboard ring and proof use. */
  practice?: ExamDayReadiness | null;
  /** Same accuracy, outline depth, and estimate as Dashboard and Readiness. */
  practiceRead?: ReturnType<typeof sharedPracticeRead> | null;
  /** Serve-ready subject counts. When set, an empty weak area hides its practice link. */
  servedSubjectCounts?: Record<string, number> | null;
  /** Due missed questions. Zero hides the card. */
  missedDueCount?: number;
}) {
  const [data, setData] = useState<AnalyticsPayload | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);

  useEffect(() => {
    // Prefer fresh server payload when exam changes; otherwise fetch client-side.
    if (initialData) {
      setData(initialData);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetch(`/api/learning/dashboard?examSlug=${encodeURIComponent(examSlug)}`).then((r) =>
        r.json()
      ),
      fetch("/api/learning/profile").then((r) => r.json()),
    ])
      .then(([dashRes, profileRes]) => {
        if (cancelled) return;
        setData({
          dashboard: dashRes.dashboard,
          profile: profileRes.profile ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [examSlug, initialData]);

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-[20px] bg-[var(--color-surface)]"
          />
        ))}
      </div>
    );
  }

  if (!data?.dashboard) {
    return (
      <div className={studyUi.emptyState}>
        <p>
          Complete practice sessions to unlock adaptive analytics and progress insights.
        </p>
        <Button href="/question-bank" className="mt-4">
          Start practicing
        </Button>
      </div>
    );
  }

  const { dashboard, profile } = data;
  const fieldIds = expandReviewFieldIds(fieldId ? [fieldId] : examFieldIds(examSlug));
  const primaryField = EXAM_CATALOG[examSlug].fieldId;
  const practiceHeadline = practice?.headline ?? "0 of 3 practice goals met";
  const practiceScore = practice?.score ?? 0;
  const scoreReleased = practice?.scoreReleased === true;
  const rangeLabel =
    scoreReleased && practice?.confidenceLow != null && practice.confidenceHigh != null
      ? `${practice.confidenceLow}–${practice.confidenceHigh}`
      : null;
  const practiceEstimate =
    practiceRead?.estimate ??
    (practice
      ? practiceEstimateFromHistory({
          attempts: practice.totalAttempts,
          accuracyPct: practiceRead?.accuracyPct ?? practice.recentAccuracyPct,
          coveragePct: practiceRead?.outlineDepthPct ?? practice.coveragePct,
          remediationPct: practiceRead?.remediationPct ?? practice.remediationPct,
        })
      : null);
  const overallAccuracy =
    practiceRead?.accuracyPct ??
    (practice ? practice.recentAccuracyPct : dashboard.headline.overallAccuracy);
  const outlineDepth = practiceRead?.outlineDepthPct ?? practice?.coveragePct ?? null;

  // The API already scopes the payload to this exam; keep a defensive client
  // filter so nothing from another exam can ever leak into the view.
  const weakTopics = listedWeakTopics(
    filterStudentFacingWeakTopics(
      dashboard.weakTopics.filter((t) => fieldIds.includes(t.fieldId))
    )
  );

  const topicName = (value: string) => value.trim().toLowerCase().replace(/[_-]+/g, " ");
  const weakNames = weakTopics.map((topic) => topicName(topic.name));
  const sameTopic = (left: string, right: string) =>
    left === right || left.startsWith(`${right} `) || right.startsWith(`${left} `);
  const strongTopics =
    profile?.strongestConcepts
      ?.filter((c) => {
        if (!fieldIds.includes(c.fieldId) || isInternalMasteryConceptKey(c.conceptKey)) return false;
        if (c.masteryScore < 80) return false;
        const label = topicName(formatConceptLabel(c.conceptKey));
        return !weakNames.some((name) => sameTopic(name, label));
      })
      .slice(0, 5)
      .map((c) => c.conceptKey) ?? [];
  const primaryExamSlug = examSlug;

  const srsDue = dashboard.spacedReview.dueCount;

  return (
    <div className="space-y-4 sm:space-y-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <p className={studyUi.eyebrow}>Analytics</p>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-[var(--color-ink)] sm:text-[26px]">
            {examName}
          </h1>
        </div>
        <div className="max-sm:hidden">
          <SocialShareBar
            entityType="progress"
            text={`My ${examName} practice progress: ${practiceHeadline}. ${PRACTICE_MEASURE_DISCLAIMER}`}
            url="https://www.anyexameasy.com"
            size="sm"
          />
        </div>
      </header>

      {fieldId ? (
        <RemediationPanel
          examName={examName}
          fieldId={fieldId}
          summary={openRemediation}
          showWhenEmpty={false}
        />
      ) : null}

      {!practice && practiceEstimate ? (
        <section className={cn(studyUi.panel, "px-3.5 py-3")} data-practice-estimate={practiceEstimate.level}>
          <p className={studyUi.eyebrow}>Estimated performance</p>
          <p className="mt-1 text-[17px] font-semibold text-[var(--color-ink)]">{practiceEstimate.levelLabel}</p>
          <p className="mt-1 text-[14px] font-medium text-[var(--color-ink)]">{practiceEstimate.label}</p>
          {overallAccuracy != null || outlineDepth != null ? (
            <p className="mt-1 text-[14px] font-medium text-[var(--color-ink)]">
              {overallAccuracy != null ? `${overallAccuracy}% accuracy` : null}
              {overallAccuracy != null && outlineDepth != null ? " · " : null}
              {outlineDepth != null ? `${outlineDepth}% outline depth` : null}
            </p>
          ) : null}
          <p className="mt-1 text-[14px] leading-relaxed text-[var(--color-ink-muted)]">{practiceEstimate.summary}</p>
          <p className="mt-1 text-[14px] leading-relaxed text-[var(--color-ink-muted)]">{practiceEstimate.explanation}</p>
        </section>
      ) : null}

      <section className={cn(studyUi.panel, "px-3.5 py-3")}>
        <PracticeGoalsMenu
          surface="analytics"
          headline={practiceHeadline}
          score={practiceScore}
          showScore={scoreReleased}
          measureLine={practice?.measureLine}
          estimateLabel={practice?.estimateLabel}
          rangeLabel={rangeLabel}
          nextLine={practice?.nextLine}
          disclaimer={PRACTICE_MEASURE_DISCLAIMER}
          criteria={practice?.criteria ?? []}
          trend={dashboard.accuracyTrend}
          difficultyMix={practice?.difficultyMix}
          domains={(practice?.domains ?? []).slice(0, 5).map((domain) => ({
            id: domain.id,
            label: domain.label,
            weightPct: domain.blueprintWeightPct,
            answeredPct: domain.available > 0 ? Math.round((domain.seen / domain.available) * 100) : domain.fillPct,
            served: domain.available,
            seen: domain.seen,
            gap: domain.isTopGap,
          }))}
        />
      </section>

      <PhoneFold summary="Practice analytics">
      <div className="space-y-4 sm:space-y-8">
      <FormatPracticePanel
        stats={dashboard.formatPractice}
        savedSets={dashboard.savedFormatSets}
        ngnLabel={examSlug === "nclex" ? "NGN" : "Other formats"}
        fieldId={fieldId}
        formats={formats}
      />

      {fieldId ? <DashboardMissedQuestions fieldId={fieldId} dueCount={missedDueCount} /> : null}

      {srsDue > 0 ? (
        <section className={cn(studyUi.panel, studyUi.panelPad, "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between")}>
          <div>
            <p className={studyUi.eyebrow}>Spaced review</p>
            <p className="mt-1 text-[17px] font-semibold text-[var(--color-ink)]">
              {srsDue} question{srsDue === 1 ? "" : "s"} due now
            </p>
          </div>
          <Link
            href={spacedReviewHref(primaryExamSlug, Math.min(25, Math.max(10, srsDue)))}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-apple-sm)] transition hover:opacity-90"
          >
            Review due
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Practice score"
          value={scoreReleased ? `${practiceScore} of 100` : "Building your estimate"}
          hint={
            scoreReleased
              ? `${rangeLabel ? `Range ${rangeLabel}. ` : ""}${PRACTICE_MEASURE_DISCLAIMER}`
              : `${practice?.estimateLabel ?? "Building your estimate"}. ${practice?.sampleDetail ?? "Answer more questions across the outline."} ${PRACTICE_MEASURE_DISCLAIMER}`
          }
        />
        <MetricCard
          label="Accuracy"
          value={overallAccuracy != null ? `${overallAccuracy}%` : "—"}
          hint={
            practice
              ? `${practice.totalAttempts} attempts · ${PRACTICE_MEASURE_DISCLAIMER}`
              : `${dashboard.headline.totalAttempts} attempts`
          }
        />
        <MetricCard
          label="Study streak"
          value={`${dashboard.headline.studyStreakDays}d`}
          hint={dashboard.headline.motivationalMessage}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={studyUi.chartPanel}>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[var(--color-ink-muted)]" aria-hidden />
            <h3 className={studyUi.sectionTitle}>Accuracy trend (14 days)</h3>
          </div>
          {dashboard.accuracyTrend.every((point) => point.attempts === 0) ? (
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-ink-muted)]">
              No attempts in the last 14 days. Older sessions stay in your totals above.
            </p>
          ) : null}
          <div className="mt-4 flex h-40 items-end gap-1" role="img" aria-label="Accuracy for each of the last 14 days">
            {dashboard.accuracyTrend.map((p) => {
              const hasAnswers = p.attempts > 0 && p.accuracy != null;
              const pct = hasAnswers ? Math.max(0, Math.min(100, p.accuracy ?? 0)) : 0;
              return (
                <div key={p.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[10px] font-semibold tabular-nums leading-none text-[var(--color-ink)]">
                    {hasAnswers ? `${pct}%` : ""}
                  </span>
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className="w-full rounded-t bg-[var(--color-accent)]/70"
                      style={{
                        height: hasAnswers ? `${pct}%` : "0%",
                        minHeight: hasAnswers ? 2 : 0,
                        opacity: hasAnswers ? 1 : 0.2,
                      }}
                      title={hasAnswers ? `${p.label}: ${pct}% from ${p.attempts} attempts` : `${p.label}: no attempts`}
                    />
                  </div>
                  <span className="text-[10px] leading-none text-[var(--color-ink-muted)]" title={p.label}>
                    {trendAxisDay(p.date)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className={studyUi.chartPanel}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={studyUi.sectionTitle}>Weak areas — remediation</h3>
            {examSlug === "naplex" ? (
              <span className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-semibold">
                <Link href="/study/drugs300" className="text-[var(--color-accent)] hover:underline">
                  Top 500 drugs
                </Link>
                <Link href="/naplex-study-guide" className="text-[var(--color-accent)] hover:underline">
                  Study guide
                </Link>
                <Link href="/naplex/quick-bites" className="text-[var(--color-accent)] hover:underline">
                  Quick Bites
                </Link>
                <Link href="/anatomy" className="text-[var(--color-accent)] hover:underline">
                  Anatomy
                </Link>
              </span>
            ) : studyFeedForExam(examSlug) ? (
              <Link
                href={studyFeedForExam(examSlug)!.href}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-accent)] hover:underline"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden />
                {studyFeedForExam(examSlug)!.label}
              </Link>
            ) : null}
          </div>
          {weakTopics.length === 0 ? null : (
            <ul className="mt-4 space-y-3">
              {weakTopics.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <WeakAreaPracticeLink
                      name={t.name}
                      conceptKey={t.id}
                      fieldId={t.fieldId}
                      subjectCounts={servedSubjectCounts}
                    />
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      <WeakTopicFixLink
                        conceptKey={t.id}
                        fieldId={t.fieldId}
                        subjectCounts={servedSubjectCounts}
                      />
                      <span className="tabular-nums text-[var(--color-ink-muted)]">
                        {weakTopicMissLabel(t)}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--color-border)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-accent)]"
                      style={{
                        width: `${Math.round(((weakTopicMissed(t)?.missed ?? 0) / Math.max(t.attempts, 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Button
            href={`/question-bank?field=${primaryField}&style=weak_areas`}
            variant="secondary"
            className="mt-4 w-full"
          >
            Practice weak areas
          </Button>
        </section>
      </div>

      {strongTopics.length > 0 && (
        <section className={cn(studyUi.panel, studyUi.panelPad, "border-[var(--color-accent)]/20 bg-[var(--color-accent)]/[0.04]")}>
          <h3 className={studyUi.sectionTitle}>Strong topics</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {strongTopics.map((c) => (
              <li
                key={c}
                className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 py-1 text-xs font-medium text-[var(--color-ink)]"
              >
                {formatConceptLabel(c)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {examSlug === "pance" ? (
        <section className={cn(studyUi.panel, studyUi.panelPad)}>
          <h3 className={studyUi.sectionTitle}>PANCE</h3>
          <Button href={fullExamLaunchHref("pance", { mode: "full" })} className="mt-4">
            Take PANCE practice exam
          </Button>
        </section>
      ) : null}

      {dashboard.recentTests.length > 0 && (
        <section>
          <h3 className={studyUi.sectionTitle}>Recent sessions</h3>
          <ul className={cn(studyUi.panel, "mt-3 divide-y divide-[var(--color-border)]")}>
            {dashboard.recentTests.map((t) => (
              <li key={t.id}>
                <Link
                  href={recentTestHref(primaryExamSlug, t)}
                  className="flex items-center justify-between px-4 py-3 text-sm transition hover:bg-[var(--color-surface)]"
                >
                  <span className="font-medium text-[var(--color-ink)]">{t.title}</span>
                  <span className="font-semibold tabular-nums text-[var(--color-ink)]">
                    {t.score}%
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>
      </PhoneFold>
    </div>
  );
}

/** Name links to a practice set for this area. */
function WeakAreaPracticeLink({
  name,
  conceptKey,
  fieldId,
  subjectCounts = null,
}: {
  name: string;
  conceptKey: string;
  fieldId: string;
  subjectCounts?: Record<string, number> | null;
}) {
  const examSlug = examSlugFromFieldId(fieldId);
  if (!examSlug) return <span className="break-words font-medium">{name}</span>;
  const href = weakTopicSessionHref({
    examSlug,
    topicId: conceptKey,
    fieldId,
    subjectCounts,
  });
  if (!href) return <span className="break-words font-medium">{name}</span>;
  return (
    <Link href={href} className="break-words font-medium text-[var(--color-ink)] underline-offset-2 hover:underline">
      {name}
    </Link>
  );
}

/** One-tap closed-loop retest for a weak topic. Hidden when that step has no served questions. */
function WeakTopicFixLink({
  conceptKey,
  fieldId,
  subjectCounts = null,
}: {
  conceptKey: string;
  fieldId: string;
  subjectCounts?: Record<string, number> | null;
}) {
  const examSlug = examSlugFromFieldId(fieldId);
  if (!examSlug) return null;
  const href = weakTopicSessionHref({
    examSlug,
    topicId: conceptKey,
    fieldId,
    subjectCounts,
  });
  if (!href) return null;

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 rounded-full bg-[var(--color-accent)] px-2 py-0.5 text-[11px] font-semibold text-white transition hover:opacity-90"
    >
      <ArrowRight className="h-3 w-3" aria-hidden />
      Fix this weakness
    </Link>
  );
}

function MetricCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: "emerald" | "amber";
}) {
  return (
    <div className={studyUi.metricCard}>
      <p className={studyUi.eyebrow}>{label}</p>
      <p
        className={cn(
          "mt-2 text-3xl font-bold tabular-nums tracking-tight",
          accent === "emerald" && "text-emerald-600",
          accent === "amber" && "text-amber-600",
          !accent && "text-[var(--color-ink)]"
        )}
      >
        {value}
      </p>
      <p className={cn(studyUi.sectionHint, "mt-1")}>{hint}</p>
    </div>
  );
}

