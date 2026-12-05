import { NextResponse } from "next/server";
import { requireStudyApi } from "@/lib/api-access";
import {
  getStudyUsageSnapshot,
  STUDY_USAGE_LIMITS,
} from "@/lib/study/usage-limits";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const premium = await requireStudyApi(req);
  if (!premium.ok) return premium.response;

  const snapshot = await getStudyUsageSnapshot(premium.access);

  return NextResponse.json({
    plan: snapshot.plan,
    usedToday: snapshot.usedToday,
    remainingToday: snapshot.remainingToday,
    dailyLimit: snapshot.limits.dailyQuestions,
    usedTrialTotal: snapshot.usedTrialTotal,
    remainingTrialTotal: snapshot.remainingTrialTotal,
    trialLimit: snapshot.limits.trialLifetimeQuestions,
    mockExamsThisMonth: snapshot.mockExamsThisMonth,
    usedTrialMocks: snapshot.usedTrialMocks,
    remainingTrialMocks: snapshot.remainingTrialMocks,
    usedTrialFullAdaptive: snapshot.usedTrialFullAdaptive,
    remainingTrialFullAdaptive: snapshot.remainingTrialFullAdaptive,
    trialDaysRemaining:
      snapshot.plan === "trial"
        ? Math.max(0, premium.access.subscription.daysRemaining ?? 0)
        : null,
    limits: {
      maxPerSession: snapshot.limits.maxPerSession,
      maxTimedExamLength: snapshot.limits.maxTimedExamLength,
      allowAdaptive: snapshot.limits.allowAdaptive,
      allowPresetExams: snapshot.limits.allowPresetExams,
      allowShortMocks: snapshot.limits.allowShortMocks,
      allowFullLengthMocks: snapshot.limits.allowFullLengthMocks,
      trialMockAllowance: snapshot.limits.trialMockAllowance,
      trialFullAdaptiveAllowance: snapshot.limits.trialFullAdaptiveAllowance,
    },
    allPlans: STUDY_USAGE_LIMITS,
  });
}
