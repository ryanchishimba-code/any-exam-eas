import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import {
  DashboardUpgradeBanner,
  type DashboardTrialEndOfferView,
  type DashboardUpgradeProps,
} from "@/components/dashboard/DashboardUpgradeBanner";
import { DashboardExamCountdown } from "@/components/dashboard/DashboardExamCountdown";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { DashboardProgressFold } from "@/components/dashboard/DashboardProgressFold";
import {
  DashboardGraphicHero,
  weakTopicPracticeHref,
  type DashboardWeakFocus,
} from "@/components/dashboard/DashboardGraphicHero";
import { DashboardWeakTopicChips } from "@/components/dashboard/DashboardWeakTopicChips";
import { DashboardViewSections } from "@/components/app/DashboardViewSections";
import { EXAM_CATALOG, studentFacingExamName } from "@/lib/edtech/exams";
import { DashboardTodayBlock } from "@/components/dashboard/DashboardTodayBlock";
import { DashboardMissedQuestions } from "@/components/dashboard/DashboardMissedQuestions";
import { ExamOutcomeCheckInCard } from "@/components/dashboard/ExamOutcomeCheckInCard";
import { RemediationPanel } from "@/components/dashboard/RemediationPanel";
import { buildPracticeReadinessSummary } from "@/lib/learning/honest-readiness";
import { sharedPracticeRead } from "@/lib/learning/practice-estimate";
import type { ExamDayPlan } from "@/lib/learning/exam-day-plan";
import { postTrialCheckoutHref } from "@/lib/dashboard/upgrade-banner";
import { dbUi } from "@/lib/study/dashboard-ui";
import type { ExamRoadmapData } from "@/lib/learning/exam-roadmap";
import type { AccuracyTrendPoint, RecentTestRow, SpacedReviewSummary, WeakTopicRow } from "@/lib/learning/student-dashboard";
import { filterStudentFacingWeakTopics } from "@/lib/learning/concept-labels";
import { listedWeakTopics } from "@/lib/learning/student-dashboard";
import { weakTopicSessionHref } from "@/lib/learning/weak-area-practice-href";
import { MasteryReadinessStrip } from "@/components/dashboard/MasteryReadinessStrip";
import { NaplexMasteryPanel } from "@/components/dashboard/NaplexMasteryPanel";
import { UsmleExamPathPanel } from "@/components/dashboard/UsmleExamPathPanel";
import type { MasteryRollup } from "@/lib/engine/mastery/types";
import type { DomainMapTile } from "@/components/dashboard/DomainMap";
import type { ExamSlug, StudyHubQuickStats } from "@/types/edtech";
import { isTodayEngineNaplexEnabled, isTodayEngineUsmleEnabled } from "@/lib/engine/mastery/feature-flag";
import { FirstLoginTour } from "@/components/onboarding/FirstLoginTour";
import { TrialDayOneStart } from "@/components/trial/TrialDayOneStart";
import { TrialReadinessNext } from "@/components/trial/TrialReadinessNext";
import { TrialStartHerePath } from "@/components/trial/TrialStartHerePath";
import type { TrialNextStepModel } from "@/lib/trial/trial-next-step";
import type { TrialStartHereRecord } from "@/lib/trial/trial-start-here";
import { ReadinessDashboardCard } from "@/components/readiness/ReadinessDashboardCard";
import { ReadinessProofPanel } from "@/components/dashboard/ReadinessProofPanel";
import type { TodaySetPreviewView } from "@/components/dashboard/DashboardTodayBlock";
import { StudyProgressCard } from "@/components/dashboard/StudyProgressCard";
import type { StudyCompletionResult } from "@/lib/learning/study-completion/compute-study-completion";

function topWeakFocus(
  examSlug: ExamSlug,
  weakTopics: WeakTopicRow[],
  practiceFieldId?: string
): DashboardWeakFocus | null {
  const topic = listedWeakTopics(filterStudentFacingWeakTopics(weakTopics))[0];
  if (!topic) return null;
  const slug = topic.id.replace(/^(tag|subject):/, "");
  const href = weakTopicSessionHref({
    examSlug,
    topicId: topic.id,
    fieldId: topic.fieldId || practiceFieldId || "",
    fallbackHref:
      examSlug === "usmle"
        ? null
        : (topic.studyLinks?.practiceHref || weakTopicPracticeHref(examSlug, slug, practiceFieldId)),
  });
  if (!href) return null;
  return { name: topic.name, href };
}

export function DashboardPageContent({
  examSlug,
  stats,
  weakTopics,
  spacedReview,
  missedDueCount = 0,
  outcomeCheckIn = null,
  roadmap,
  recentTests,
  userName,
  testDate = null,
  upgrade,
  trialEndOffer = null,
  hasPremiumAccess = true,
  hasStudyAccess = true,
  practiceFieldId,
  masteryRollup = null,
  masteryMapTiles = null,
  examDayPlan = null,
  tourSeen = true,
  accountAttemptCount = null,
  todaySet = null,
  deferTodayMix = false,
  trialDayOne = null,
  trialStartHere = null,
  trialNext = null,
  studyCompletion = null,
  belowToday = null,
  accuracyTrend = [],
}: {
  examSlug: ExamSlug;
  stats: StudyHubQuickStats;
  weakTopics: WeakTopicRow[];
  spacedReview: SpacedReviewSummary;
  /** Due missed-question set. Zero hides the card. */
  missedDueCount?: number;
  /** Shown only after the saved exam date. Null keeps the today block clear. */
  outcomeCheckIn?: { fieldId: string; boardLabel: string; examDate: string } | null;
  roadmap: ExamRoadmapData | null;
  recentTests: RecentTestRow[];
  userName?: string | null;
  testDate?: string | null;
  upgrade?: DashboardUpgradeProps | null;
  /** Live 25% offer for the post-trial banner. Null keeps the Subscribe banner. */
  trialEndOffer?: { token: string; expiresAt: string } | null;
  hasPremiumAccess?: boolean;
  /** Trial or paid. The readiness invite uses this before its own fetch returns. */
  hasStudyAccess?: boolean;
  /** Canonical bank field (USMLE step-aware). */
  practiceFieldId?: string;
  masteryRollup?: MasteryRollup | null;
  masteryMapTiles?: DomainMapTile[] | null;
  examDayPlan?: ExamDayPlan | null;
  /** Server read of tours.firstLogin.v1. Unknown metadata fails closed. */
  tourSeen?: boolean;
  /** Account-wide attempts. Null fails closed so existing students are not surprised. */
  accountAttemptCount?: number | null;
  todaySet?: TodaySetPreviewView | null;
  /** Mix line loads after the shell, from the served preview, so back navigation is not blocked on it. */
  deferTodayMix?: boolean;
  /** Brand-new trial: one practice action and the trial cue. */
  trialDayOne?: {
    cue: string;
    href: string;
  } | null;
  trialStartHere?: {
    record: TrialStartHereRecord | null;
    step: 1 | 2 | 3;
    show: boolean;
  } | null;
  trialNext?: TrialNextStepModel | null;
  studyCompletion?: StudyCompletionResult | null;
  /** Streamed after the today block. Study progress uses this so the block does not wait on it. */
  belowToday?: ReactNode;
  accuracyTrend?: AccuracyTrendPoint[];
}) {
  const exam = EXAM_CATALOG[examSlug];
  const fieldId = practiceFieldId ?? exam.fieldId;
  const boardName = studentFacingExamName(examSlug, fieldId);
  const showRecent = recentTests.length > 0;
  const boardAttempts = examDayPlan?.totalAttempts ?? 0;
  const practiceRead = roadmap
    ? sharedPracticeRead({
        totalAttempts: roadmap.totalAttempts,
        openIncorrectCount: roadmap.openIncorrectCount,
        topics: roadmap.topics,
      })
    : null;
  const isNewUser = boardAttempts === 0 && !showRecent;
  const studyLocked = !hasPremiumAccess;
  const readinessSummary = roadmap ? buildPracticeReadinessSummary(roadmap) : null;
  const categoriesLabel =
    examSlug === "nclex"
      ? "Your NCLEX domains"
      : examSlug === "naplex"
        ? "Your NAPLEX domains"
        : examSlug === "usmle"
          ? "Your organ systems"
          : "Your blueprint";
  const showNaplexPanel = examSlug === "naplex" && isTodayEngineNaplexEnabled();
  const showUsmlePath = examSlug === "usmle" && isTodayEngineUsmleEnabled();
  const incorrect = examDayPlan?.items.find((item) => item.id === "incorrect") ?? null;
  const incorrectHref = incorrect
    ? studyLocked
      ? postTrialCheckoutHref()
      : incorrect.href
    : null;
  const offerView: DashboardTrialEndOfferView | null =
    upgrade?.variant === "free" && trialEndOffer?.token
      ? {
          token: trialEndOffer.token,
          boardName,
          expiresAt: trialEndOffer.expiresAt,
        }
      : null;

  return (
    <div className={dbUi.page}>
      <DashboardHeader
        examName={boardName}
        userName={userName}
        streakDays={stats.streakDays}
        dueCount={spacedReview.dueCount}
        boardAttempts={boardAttempts}
        accuracyPct={practiceRead?.accuracyPct ?? null}
        outlineDepthPct={practiceRead?.outlineDepthPct ?? null}
      />

      {upgrade && upgrade.variant !== "trial" ? (
        <DashboardUpgradeBanner {...upgrade} trialEndOffer={offerView} />
      ) : null}

      {trialDayOne ? (
        <TrialDayOneStart
          examSlug={examSlug}
          boardName={boardName}
          href={trialDayOne.href}
          cue={trialDayOne.cue}
        />
      ) : trialStartHere?.show ? (
        <TrialStartHerePath
          examSlug={examSlug}
          boardName={boardName}
          fieldId={fieldId}
          record={trialStartHere.record}
          step={trialStartHere.step}
          questionsAnswered={stats.questionsAnswered}
          accuracyPct={stats.accuracyPct}
          reviewIncorrectHref={incorrectHref}
        />
      ) : null}

      <div
        data-dashboard-secondary
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[13px] leading-snug text-[var(--color-ink-muted)]"
      >
        <DashboardExamCountdown compact examSlug={examSlug} examName={boardName} testDate={testDate} />
        <span aria-hidden className="text-[var(--color-border)]">
          ·
        </span>
        <ReadinessDashboardCard
          compact
          examSlug={examSlug}
          examName={boardName}
          hasStudyAccess={hasStudyAccess}
        />
        {incorrectHref ? (
          <>
            <span aria-hidden className="text-[var(--color-border)]">
              ·
            </span>
            <Link
              href={incorrectHref}
              data-tour="review-incorrect"
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
            >
              {incorrect?.doneToday ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  <span className="sr-only">Done today</span>
                </>
              ) : null}
              {incorrect?.title || incorrect?.cta || "Review incorrect"}
            </Link>
          </>
        ) : null}
      </div>

      {examSlug === "nclex" && examDayPlan?.readiness.scoreReleased ? (
        <TrialReadinessNext model={trialNext ?? null} scoreReleased />
      ) : null}

      {examDayPlan ? (
        <ReadinessProofPanel
          readiness={examDayPlan.readiness}
          domainsLabel={examDayPlan.coverage.domainsLabel}
          coverage={examDayPlan.coverage}
          showLeadReason={false}
          trend={accuracyTrend}
        />
      ) : null}

      {recentTests[0] &&
      Date.now() - Date.parse(recentTests[0].completedAt) < 36 * 60 * 60 * 1000 ? (
        <p className="max-w-2xl px-0.5 text-[13px] leading-relaxed text-[var(--color-ink-muted)]">
          The practice snapshot counts every saved answer, including the exam you just finished.
          A lower exam score moves it down. It is not a pass prediction.
        </p>
      ) : null}

      {fieldId ? <DashboardMissedQuestions fieldId={fieldId} dueCount={missedDueCount} /> : null}

      {outcomeCheckIn ? (
        <ExamOutcomeCheckInCard
          fieldId={outcomeCheckIn.fieldId}
          boardLabel={outcomeCheckIn.boardLabel}
          examDate={outcomeCheckIn.examDate}
        />
      ) : null}

      {examDayPlan ? (
        <DashboardTodayBlock
          plan={examDayPlan}
          studyLocked={studyLocked}
          todaySet={deferTodayMix ? undefined : todaySet}
          deferMix={deferTodayMix}
        />
      ) : null}

      {studyCompletion ? <StudyProgressCard data={studyCompletion} /> : null}
      {belowToday}

      <DashboardProgressFold plan={examDayPlan} studyLocked={studyLocked}>
        <RemediationPanel
          examName={boardName}
          fieldId={fieldId}
          summary={roadmap?.openRemediation}
          studyLocked={studyLocked}
        />

        <DashboardGraphicHero
          examSlug={examSlug}
          examName={boardName}
          readinessScore={examDayPlan?.readiness.score ?? 0}
          showScore={examDayPlan?.readiness.scoreReleased === true}
          measureLine={examDayPlan?.readiness.measureLine ?? null}
          estimateLabel={examDayPlan?.readiness.estimateLabel ?? "Building your estimate"}
          rangeLabel={
            examDayPlan?.readiness.scoreReleased &&
            examDayPlan.readiness.confidenceLow != null &&
            examDayPlan.readiness.confidenceHigh != null
              ? `${examDayPlan.readiness.confidenceLow}–${examDayPlan.readiness.confidenceHigh}`
              : null
          }
          nextLine={examDayPlan?.readiness.nextLine ?? null}
          sampleDetail={examDayPlan?.readiness.sampleDetail ?? null}
          readinessSummary={readinessSummary}
          categoriesLabel={categoriesLabel}
          dueCount={spacedReview.dueCount}
          topWeakTopic={topWeakFocus(examSlug, weakTopics, fieldId)}
          hasRecent={showRecent}
          studyLocked={studyLocked}
          practiceFieldId={fieldId}
          masteryMapTiles={masteryMapTiles}
          eyebrow={examDayPlan ? "Practice snapshot" : "Today's focus"}
          bandLabel="Practice"
          practiceHeadline={examDayPlan?.readiness.headline ?? "0 of 3 practice goals met"}
          showPrimaryAction={!examDayPlan}
        />

        {masteryRollup ? <MasteryReadinessStrip rollup={masteryRollup} /> : null}

        {showNaplexPanel ? <NaplexMasteryPanel /> : null}
        {showUsmlePath ? <UsmleExamPathPanel practiceFieldId={fieldId} /> : null}

        {!isNewUser ? (
          <DashboardWeakTopicChips
            examSlug={examSlug}
            weakTopics={weakTopics}
            practiceFieldId={fieldId}
          />
        ) : null}

        <DashboardViewSections
          examSlug={examSlug}
          weakTopics={weakTopics}
          spacedReview={spacedReview}
          recentTests={recentTests}
          srsInFocus={!isNewUser && spacedReview.dueCount > 0}
          practiceFieldId={fieldId}
        />
      </DashboardProgressFold>
      <FirstLoginTour
        boardName={boardName}
        seen={tourSeen}
        attemptCount={accountAttemptCount}
      />
    </div>
  );
}
