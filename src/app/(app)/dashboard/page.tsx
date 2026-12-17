import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCachedSession } from "@/lib/auth/session";
import { requireAppPage } from "@/lib/require-premium-page";
import { getStudyUsageSnapshot } from "@/lib/study/usage-limits";
import { resolveDashboardUpgradeContext } from "@/lib/dashboard/upgrade-banner";
import { loadDashboardTrialEndOffer } from "@/lib/dashboard/load-trial-end-upgrade-offer";
import { QuickBitesDashboardRedirect } from "@/components/app/QuickBitesDashboardRedirect";
import type { UserAccess } from "@/lib/access-control";
import { DashboardPageContent } from "@/components/app/DashboardPageContent";
import { StudyProgressCard } from "@/components/dashboard/StudyProgressCard";
import { Skeleton } from "@/components/ui/skeleton";
import { getUserExamPreference } from "@/lib/edtech/exam-preference";
import {
  canonicalPracticeFieldId,
  fieldIdForExamSlug,
} from "@/lib/edtech/question-bank-scope";
import { getUserEdtechMetadata, getExamTestDate } from "@/lib/edtech/user-metadata";
import { isTourSeen } from "@/lib/onboarding/tour-record";
import { readAccountAttemptCount } from "@/lib/onboarding/tour-preference";
import { getExamScopedStats } from "@/lib/edtech/stats";
import { getExamRoadmapData } from "@/lib/learning/exam-roadmap";
import { isDrugSafetyPathComplete } from "@/lib/drugs300/service";
import { boardStudyCountsFromSources } from "@/lib/learning/board-study-counts";
import { buildDashboardExamDayPlan } from "@/lib/learning/dashboard-exam-day-plan";
import { loadCoverageInventory } from "@/lib/learning/load-coverage-heatmap";
import { getCachedPracticeBankStats } from "@/lib/learning/served-bank-stats-cache";
import { ROUTES } from "@/lib/routes";
import { StudyHubSessionSummary } from "@/components/study-hub/StudyHubSessionSummary";
import { buildTrialNextStepModel } from "@/lib/trial/trial-next-step";
import type { TrialNextStepModel } from "@/lib/trial/trial-next-step";
import { DashboardUpgradeRedirect } from "@/app/(app)/dashboard/upgrade-redirect";
import { getStudentDashboardData } from "@/lib/learning/student-dashboard";
import { countDueMissedReviews } from "@/lib/learning/missed-item-review";
import { loadExamOutcomeCheckIn } from "@/lib/learning/exam-outcome/service";
import { enrichWeakTopicsWithStudyLinks } from "@/lib/learning/enrich-weak-topics";
import { runPageDb } from "@/lib/page-access-error";
import type { ExamSlug } from "@/types/edtech";
import {
  inferTrialStartHereStep,
  isBrandNewTrialStart,
  readTrialStartHereRecord,
  shouldShowTrialStartHerePath,
  trialStartHerePracticeHref,
} from "@/lib/trial/trial-start-here";
import { TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import { trialDayOneCue, trialDaysRemaining } from "@/lib/trial/trial-status";
import {
  computeStudyCompletion,
  studyCompletionSupportedForExam,
  type StudyCompletionResult,
} from "@/lib/learning/study-completion/compute-study-completion";

export const metadata = {
  title: { absolute: "Dashboard — AnyExamEasy" },
  description: "Your personalized NCLEX, USMLE, NAPLEX, and PANCE study dashboard.",
};

/** Neon cold starts + parallel dashboard queries can exceed the default 10s on Vercel. */
export const maxDuration = 60;

function DashboardSkeleton() {
  return (
    <div className="dashboard-ui mx-auto w-full min-w-0 max-w-5xl space-y-5 pb-10">
      <Skeleton className="h-28 w-full rounded-2xl" />
      <Skeleton className="h-[220px] w-full rounded-2xl" />
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-48 w-full rounded-2xl" />
    </div>
  );
}

async function settled<T>(promise: Promise<T>, fallback: T, label: string): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.warn(`[dashboard] ${label} degraded:`, error instanceof Error ? error.message : error);
    return fallback;
  }
}

async function StudyCompletionSection({
  promise,
}: {
  promise: Promise<StudyCompletionResult | null>;
}) {
  const studyCompletion = await promise;
  if (!studyCompletion) return null;
  return <StudyProgressCard data={studyCompletion} />;
}

/**
 * Board reads start as soon as the exam preference is known, overlapping the
 * access check. Study progress is not in this wave; it streams under the today block.
 */
async function startDashboardRead(userId: string, examSlug: ExamSlug) {
  // Kick metadata early so non-USMLE wave-1 work overlaps the preference read;
  // USMLE still awaits it for the step-aware field id (React-cached within the request).
  const metadataPromise = getUserEdtechMetadata(userId);
  const fieldId =
    examSlug === "usmle"
      ? canonicalPracticeFieldId(
          "usmle",
          (await settled(metadataPromise, {}, "metadata")).usmleFieldId
        )
      : fieldIdForExamSlug(examSlug);

  const [stats, dashboard, inventory, roadmap, metadata, mastery, drugsCompletedToday, servedBank, missedDueCount] =
    await runPageDb(() => {
      const masteryPromise =
        examSlug === "nclex"
          ? settled(
              import("@/lib/engine/mastery/dashboard").then((m) =>
                m.loadNclexMasteryDashboard(userId)
              ),
              null,
              "mastery"
            )
          : examSlug === "naplex"
            ? settled(
                import("@/lib/engine/mastery/dashboard").then((m) =>
                  m.loadNaplexMasteryDashboard(userId)
                ),
                null,
                "mastery"
              )
            : examSlug === "usmle"
              ? settled(
                  import("@/lib/engine/mastery/dashboard").then((m) => {
                    const step =
                      fieldId === "usmle-step-1"
                        ? "step1"
                        : fieldId === "usmle-step-3"
                          ? "step3"
                          : "step2";
                    return m.loadUsmleMasteryDashboard(userId, step);
                  }),
                  null,
                  "mastery"
                )
              : Promise.resolve(null);
      return Promise.all([
        getExamScopedStats(userId, examSlug, fieldId),
        getStudentDashboardData(userId, [fieldId], {
          skipFormatPractice: true,
        }),
        settled(loadCoverageInventory(fieldId), null, "coverage inventory"),
        settled(
          getExamRoadmapData(userId, examSlug, {
            usmleFieldId: examSlug === "usmle" ? fieldId : undefined,
          }),
          null,
          "roadmap"
        ),
        settled(metadataPromise, null, "metadata"),
        masteryPromise,
        settled(isDrugSafetyPathComplete(userId, examSlug), false, "drug safety path"),
        settled(getCachedPracticeBankStats(fieldId), null, "served bank"),
        settled(countDueMissedReviews({ userId, fieldId }), 0, "missed questions"),
      ]);
    });

  // The tour only opens for a student who has not seen it and has zero
  // attempts. A seen tour does not need an account-wide count on this request.
  const tourSeen = metadata == null ? true : isTourSeen(metadata);
  const accountAttemptCount = tourSeen
    ? null
    : await settled(readAccountAttemptCount(userId), null, "tour attempts");

  // Starts after the pooled reads so it does not take a connection the today block needs.
  const studyCompletionPromise = studyCompletionSupportedForExam(examSlug)
    ? settled(computeStudyCompletion(userId, examSlug), null, "study completion")
    : Promise.resolve(null);

  return {
    fieldId,
    stats,
    dashboard,
    inventory,
    roadmap,
    metadata,
    mastery,
    drugsCompletedToday,
    servedBank,
    missedDueCount,
    tourSeen,
    accountAttemptCount,
    studyCompletionPromise,
  };
}

function trialNextForAccess(input: {
  access: UserAccess;
  examSlug: ExamSlug;
  fieldId: string;
  questionsUsed: number;
}): TrialNextStepModel | null {
  if (input.access.role !== "trial" || !input.access.subscription.trialEndsAt) return null;
  return buildTrialNextStepModel({
    examSlug: input.examSlug,
    fieldId: input.fieldId,
    questionsUsed: input.questionsUsed,
    trialEndsAt: input.access.subscription.trialEndsAt,
  });
}

async function TrialPracticeReceipt({
  access,
  examSlug,
}: {
  access: UserAccess;
  examSlug: ExamSlug;
}) {
  if (access.role !== "trial" || !access.subscription.trialEndsAt) {
    return <StudyHubSessionSummary />;
  }
  const [usage, metadata] = await Promise.all([
    settled(getStudyUsageSnapshot(access), null, "trial receipt usage"),
    settled(getUserEdtechMetadata(access.userId), {}, "trial receipt metadata"),
  ]);
  const fieldId =
    examSlug === "usmle"
      ? canonicalPracticeFieldId("usmle", metadata.usmleFieldId)
      : fieldIdForExamSlug(examSlug);
  return (
    <StudyHubSessionSummary
      trialNext={trialNextForAccess({
        access,
        examSlug,
        fieldId,
        questionsUsed: usage?.usedTrialTotal ?? 0,
      })}
    />
  );
}

async function DashboardContent({
  userId,
  userName,
  access,
  examSlug,
  readPromise,
}: {
  userId: string;
  userName?: string | null;
  access: UserAccess;
  examSlug: ExamSlug;
  readPromise: ReturnType<typeof startDashboardRead>;
}) {
  const [read, usage] = await Promise.all([
    readPromise,
    settled(getStudyUsageSnapshot(access), null, "usage"),
  ]);
  const {
    fieldId,
    stats,
    dashboard,
    inventory,
    roadmap,
    metadata,
    mastery,
    drugsCompletedToday,
    servedBank,
    missedDueCount,
    tourSeen,
    accountAttemptCount,
    studyCompletionPromise,
  } = read;

  const testDate = metadata ? getExamTestDate(metadata, examSlug) : null;
  const outcomeCheckIn = await settled(
    loadExamOutcomeCheckIn({ userId, examSlug, examDate: testDate }),
    null,
    "exam outcome"
  );
  const boardCounts = boardStudyCountsFromSources({
    roadmap,
    headline: dashboard.headline,
  });
  const examDayPlan = buildDashboardExamDayPlan({
    examSlug,
    fieldId,
    testDate,
    totalAttempts: boardCounts.totalAttempts,
    recentAccuracyPct: boardCounts.recentAccuracyPct,
    openIncorrect: boardCounts.openIncorrect,
    questionsToday: stats.questionsToday,
    roadmap,
    inventoryCategories: inventory?.categories ?? null,
    topicQuestionTotal: inventory?.topicQuestionTotal ?? null,
    drugsCompletedToday,
    servedBank,
  });

  const weakTopics = enrichWeakTopicsWithStudyLinks(
    examSlug,
    dashboard.weakTopics.slice(0, 6),
    { fieldId }
  );

  const startHereRecord = metadata
    ? readTrialStartHereRecord(metadata, examSlug)
    : null;
  const showStartHere = shouldShowTrialStartHerePath({ access, record: startHereRecord });
  const startHereStep = inferTrialStartHereStep({
    record: startHereRecord,
    accountAttemptCount,
    questionsAnswered: stats.questionsAnswered,
  });
  const trialEndsAt = access.subscription.trialEndsAt;
  const showDayOne = isBrandNewTrialStart({
    role: access.role,
    hasTrialEnd: Boolean(trialEndsAt),
    questionsAnswered: stats.questionsAnswered,
    startHereStatus: startHereRecord?.status ?? null,
  });
  const trialDayOne =
    showDayOne && trialEndsAt
      ? {
          href: trialStartHerePracticeHref(examSlug, fieldId),
          cue: trialDayOneCue({
            questionsUsed: Math.max(0, usage?.usedTrialTotal ?? 0),
            questionLimit: usage?.limits.trialLifetimeQuestions ?? TRIAL_LIFETIME_QUESTIONS,
            daysRemaining: trialDaysRemaining(trialEndsAt),
          }),
        }
      : null;

  const upgrade = usage ? resolveDashboardUpgradeContext(access, usage) : null;
  // A failed offer lookup keeps the regular Subscribe banner and the rest of the page.
  const trialEndOffer =
    upgrade?.variant === "free"
      ? await settled(
          loadDashboardTrialEndOffer({
            userId,
            role: access.role,
            subscriptionStatus: access.subscription.status,
            trialEndsAt: access.subscription.trialEndsAt,
            questionsAnswered: stats.questionsAnswered,
          }),
          null,
          "trial upgrade offer"
        )
      : null;

  return (
    <DashboardPageContent
      examSlug={examSlug}
      stats={stats}
      weakTopics={weakTopics}
      spacedReview={dashboard.spacedReview}
      missedDueCount={missedDueCount}
      outcomeCheckIn={outcomeCheckIn}
      roadmap={roadmap}
      recentTests={dashboard.recentTests}
      userName={userName}
      testDate={testDate}
      hasPremiumAccess={access.hasPremiumAccess}
      hasStudyAccess={access.hasStudyAccess}
      upgrade={upgrade}
      trialEndOffer={trialEndOffer}
      practiceFieldId={fieldId}
      masteryRollup={mastery?.rollup ?? null}
      masteryMapTiles={mastery?.mapTiles ?? null}
      examDayPlan={examDayPlan}
      accuracyTrend={dashboard.accuracyTrend}
      tourSeen={tourSeen}
      accountAttemptCount={accountAttemptCount}
      deferTodayMix
      trialDayOne={trialDayOne}
      trialNext={trialNextForAccess({
        access,
        examSlug,
        fieldId,
        questionsUsed: usage?.usedTrialTotal ?? 0,
      })}
      trialStartHere={
        showStartHere && !trialDayOne
          ? {
              record: startHereRecord,
              step: startHereStep,
              show: true,
            }
          : null
      }
      belowToday={
        <Suspense fallback={null}>
          <StudyCompletionSection promise={studyCompletionPromise} />
        </Suspense>
      }
    />
  );
}

export default async function DashboardPage() {
  const session = await getCachedSession();
  if (!session?.user?.id) {
    redirect(`${ROUTES.auth.login}?callbackUrl=${encodeURIComponent(ROUTES.dashboard)}`);
  }

  // Preference is usually cached from the layout. The board read starts as soon
  // as it resolves and overlaps the subscription lookup.
  const prefPromise = runPageDb(() => getUserExamPreference(session.user.id));
  const accessPromise = runPageDb(() => requireAppPage(ROUTES.dashboard));
  const readPromise = prefPromise.then((pref) =>
    pref ? startDashboardRead(session.user.id, pref.examSlug) : Promise.resolve(null)
  );
  const [access, pref] = await Promise.all([accessPromise, prefPromise]);

  if (!pref) redirect(ROUTES.selectExam);

  return (
    <>
      <QuickBitesDashboardRedirect />
      <Suspense fallback={null}>
        <DashboardUpgradeRedirect />
        <div className="mx-auto w-full min-w-0 max-w-5xl">
          <TrialPracticeReceipt access={access} examSlug={pref.examSlug} />
        </div>
      </Suspense>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent
          key={pref.examSlug}
          userId={session.user.id}
          userName={session.user.name}
          access={access}
          examSlug={pref.examSlug}
          readPromise={readPromise.then((read) => {
            if (!read) throw new Error("Dashboard read did not start");
            return read;
          })}
        />
      </Suspense>
    </>
  );
}

