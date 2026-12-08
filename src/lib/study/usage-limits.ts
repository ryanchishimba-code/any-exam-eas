import { NextResponse } from "next/server";
import { TRIAL_DAYS, TRIAL_LIFETIME_QUESTIONS } from "@/lib/billing-config";
import { trialUpgradeCheckoutHref } from "@/lib/dashboard/upgrade-banner";
import type { UserAccess } from "@/lib/access-control";
import { prisma } from "@/lib/prisma";
import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { logActivity } from "@/lib/analytics/events";
import { scheduleAnalyticsWrite } from "@/lib/analytics/event-writer";
import { recordConversionOnce } from "@/lib/analytics/record-once";
import {
  clampStudySessionSize,
  crossedQuestionCap,
  MOCK_EXAM_MIN_QUESTIONS,
  planHasQuestionAccessLimits,
  resolveStudyUsagePlan,
  STUDY_USAGE_LIMITS,
  trialLifetimeCapDecision,
  trialLifetimeServedCount,
  type StudyUsageLimits,
  type StudyUsagePlan,
} from "@/lib/study/usage-limits-config";

export type { StudyUsageLimits, StudyUsagePlan };
export {
  clampStudySessionSize,
  MOCK_EXAM_MIN_QUESTIONS,
  planHasQuestionAccessLimits,
  resolveStudyUsagePlan,
  STUDY_USAGE_LIMITS,
  trialLifetimeCapDecision,
  trialLifetimeServedCount,
} from "@/lib/study/usage-limits-config";

export const STUDY_USAGE_ACTION = "study_questions_served";

export type StudyUsageSnapshot = {
  plan: StudyUsagePlan;
  limits: StudyUsageLimits;
  usedToday: number;
  remainingToday: number | null;
  usedTrialTotal: number | null;
  remainingTrialTotal: number | null;
  mockExamsThisMonth: number;
  usedTrialMocks: number | null;
  remainingTrialMocks: number | null;
  usedTrialFullAdaptive: number | null;
  remainingTrialFullAdaptive: number | null;
};

/** Short isolate cache so banner + gate calls share one snapshot. */
const SNAPSHOT_CACHE_TTL_MS = 8_000;
const snapshotCache = new Map<
  string,
  { expires: number; value: StudyUsageSnapshot }
>();

function dayStartUtc(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

function monthStartUtc(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0));
}

function sumServedFromLogs(
  logs: Array<{ metadata: string | null }>
): number {
  return logs.reduce((sum, log) => {
    if (!log.metadata) return sum;
    try {
      const meta = JSON.parse(log.metadata) as { count?: number };
      return sum + (Number(meta.count) || 0);
    } catch {
      return sum;
    }
  }, 0);
}

/** Aggregate served counts in SQL instead of fetching every ActivityLog row. */
async function sumQuestionsServedSince(userId: string, since: Date): Promise<number> {
  try {
    const rows = await prisma.$queryRaw<Array<{ total: bigint | number | null }>>`
      SELECT COALESCE(SUM(
        CASE
          WHEN metadata IS NULL OR BTRIM(metadata) = '' THEN 0
          ELSE COALESCE((metadata::json->>'count')::int, 0)
        END
      ), 0) AS total
      FROM "ActivityLog"
      WHERE "userId" = ${userId}
        AND action = ${STUDY_USAGE_ACTION}
        AND "createdAt" >= ${since}
    `;
    return Number(rows[0]?.total ?? 0);
  } catch {
    const logs = await prisma.activityLog.findMany({
      where: {
        userId,
        action: STUDY_USAGE_ACTION,
        createdAt: { gte: since },
      },
      select: { metadata: true },
    });
    return sumServedFromLogs(logs);
  }
}

export async function countQuestionsServedToday(userId: string): Promise<number> {
  return sumQuestionsServedSince(userId, dayStartUtc());
}

export async function countQuestionsServedSince(
  userId: string,
  since: Date
): Promise<number> {
  return sumQuestionsServedSince(userId, since);
}

function invalidateUsageSnapshotCache(userId: string): void {
  for (const key of snapshotCache.keys()) {
    if (key.startsWith(`${userId}:`)) snapshotCache.delete(key);
  }
}

async function freePeriodStart(userId: string): Promise<Date> {
  const sub = await prisma.subscription.findUnique({
    where: { userId },
    select: { trialEndsAt: true, updatedAt: true },
  });
  if (sub?.trialEndsAt) return new Date(sub.trialEndsAt);
  return sub?.updatedAt ?? new Date(0);
}

async function lifetimeUsagePeriodStart(
  userId: string,
  plan: StudyUsagePlan
): Promise<Date> {
  if (plan === "free") return freePeriodStart(userId);
  return trialPeriodStart(userId);
}

async function trialPeriodStart(userId: string): Promise<Date> {
  const sub = await prisma.subscription.findUnique({
    where: { userId },
    select: { createdAt: true, trialEndsAt: true },
  });
  if (sub?.trialEndsAt) {
    const end = new Date(sub.trialEndsAt);
    return new Date(end.getTime() - TRIAL_DAYS * 24 * 60 * 60 * 1000);
  }
  return sub?.createdAt ?? new Date(0);
}

export async function countMockExamsThisMonth(userId: string): Promise<number> {
  return prisma.examSession.count({
    where: {
      userId,
      createdAt: { gte: monthStartUtc() },
      questionCount: { gte: MOCK_EXAM_MIN_QUESTIONS },
    },
  });
}

export async function countTrialMocks(userId: string): Promise<number> {
  const since = await trialPeriodStart(userId);
  return prisma.examSession.count({
    where: {
      userId,
      createdAt: { gte: since },
      questionCount: { gte: MOCK_EXAM_MIN_QUESTIONS },
    },
  });
}

export async function countTrialFullAdaptiveExams(userId: string): Promise<number> {
  const since = await trialPeriodStart(userId);
  try {
    return await prisma.examSession.count({
      where: {
        userId,
        createdAt: { gte: since },
        analysis: {
          path: ["sessionConfig", "lengthPreset"],
          equals: "full",
        },
      },
    });
  } catch {
    const sessions = await prisma.examSession.findMany({
      where: {
        userId,
        createdAt: { gte: since },
      },
      select: { analysis: true },
    });

    return sessions.filter((session) => {
      const analysis = session.analysis as {
        sessionConfig?: { lengthPreset?: string };
      } | null;
      return analysis?.sessionConfig?.lengthPreset === "full";
    }).length;
  }
}

export type StudyUsageSnapshotOptions = {
  /**
   * When false, skip mock / full-adaptive counters (question gates don't need them).
   * Default true for the usage API banner.
   */
  includeMockCounters?: boolean;
};

export async function getStudyUsageSnapshot(
  access: UserAccess,
  options?: StudyUsageSnapshotOptions
): Promise<StudyUsageSnapshot> {
  const plan = resolveStudyUsagePlan(access);
  const limits = STUDY_USAGE_LIMITS[plan];
  const includeMockCounters = options?.includeMockCounters !== false;

  if (!planHasQuestionAccessLimits(plan)) {
    return {
      plan,
      limits,
      usedToday: 0,
      remainingToday: null,
      usedTrialTotal: null,
      remainingTrialTotal: null,
      mockExamsThisMonth: 0,
      usedTrialMocks: null,
      remainingTrialMocks: null,
      usedTrialFullAdaptive: null,
      remainingTrialFullAdaptive: null,
    };
  }

  const cacheKey = `${access.userId}:${plan}:${includeMockCounters ? "full" : "lite"}`;
  const cached = snapshotCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  const needsLifetime =
    (plan === "trial" || plan === "free") && limits.trialLifetimeQuestions != null;
  const needsTrialMocks =
    includeMockCounters && plan === "trial" && limits.trialMockAllowance != null;
  const needsFullAdaptive =
    includeMockCounters &&
    plan === "trial" &&
    limits.trialFullAdaptiveAllowance != null;

  const [
    usedToday,
    usedTrialTotal,
    usedTrialMocks,
    usedTrialFullAdaptive,
    mockExamsThisMonth,
  ] = await Promise.all([
    countQuestionsServedToday(access.userId),
    needsLifetime
      ? lifetimeUsagePeriodStart(access.userId, plan).then((since) =>
          countQuestionsServedSince(access.userId, since)
        )
      : Promise.resolve(null as number | null),
    needsTrialMocks
      ? countTrialMocks(access.userId)
      : Promise.resolve(null as number | null),
    needsFullAdaptive
      ? countTrialFullAdaptiveExams(access.userId)
      : Promise.resolve(null as number | null),
    includeMockCounters
      ? countMockExamsThisMonth(access.userId)
      : Promise.resolve(0),
  ]);

  const remainingToday =
    limits.dailyQuestions == null
      ? null
      : Math.max(0, limits.dailyQuestions - usedToday);

  const remainingTrialTotal =
    usedTrialTotal != null && limits.trialLifetimeQuestions != null
      ? Math.max(0, limits.trialLifetimeQuestions - usedTrialTotal)
      : null;

  const remainingTrialMocks =
    usedTrialMocks != null && limits.trialMockAllowance != null
      ? Math.max(0, limits.trialMockAllowance - usedTrialMocks)
      : null;

  const remainingTrialFullAdaptive =
    usedTrialFullAdaptive != null && limits.trialFullAdaptiveAllowance != null
      ? Math.max(0, limits.trialFullAdaptiveAllowance - usedTrialFullAdaptive)
      : null;

  const snapshot: StudyUsageSnapshot = {
    plan,
    limits,
    usedToday,
    remainingToday,
    usedTrialTotal,
    remainingTrialTotal,
    mockExamsThisMonth,
    usedTrialMocks,
    remainingTrialMocks,
    usedTrialFullAdaptive,
    remainingTrialFullAdaptive,
  };

  snapshotCache.set(cacheKey, {
    expires: Date.now() + SNAPSHOT_CACHE_TTL_MS,
    value: snapshot,
  });

  return snapshot;
}

export type StudyUsageCheckInput = {
  userId: string;
  access: UserAccess;
  requestedCount: number;
  timedExam?: boolean;
  presetExam?: boolean;
  adaptive?: boolean;
  shortMock?: boolean;
  fullLengthMock?: boolean;
  fullAdaptiveMock?: boolean;
};

export type StudyUsageCheckResult =
  | {
      ok: true;
      plan: StudyUsagePlan;
      allowedCount: number;
      snapshot: StudyUsageSnapshot;
    }
  | { ok: false; response: NextResponse };

function upgradeUrl(plan: StudyUsagePlan, reason: string): string {
  if (plan === "trial" && reason === "trial_total") {
    return "/upgrade?reason=trial_total";
  }
  if (plan === "trial") {
    return trialUpgradeCheckoutHref("/dashboard");
  }
  if (plan === "free") {
    const params = new URLSearchParams({ reason });
    return `/upgrade?${params.toString()}`;
  }
  return `/pricing?upgrade=pro&reason=${encodeURIComponent(reason)}`;
}

export async function checkStudyQuestionUsage(
  input: StudyUsageCheckInput
): Promise<StudyUsageCheckResult> {
  const plan = resolveStudyUsagePlan(input.access);
  const limits = STUDY_USAGE_LIMITS[plan];
  const needMockCounters = Boolean(
    input.shortMock || input.fullLengthMock || input.fullAdaptiveMock
  );
  const snapshot = await getStudyUsageSnapshot(input.access, {
    includeMockCounters: needMockCounters,
  });
  const timed = input.timedExam ?? false;

  if (input.adaptive && !limits.allowAdaptive) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            plan === "trial"
              ? "Adaptive practice requires a Pro subscription after your trial."
              : "Adaptive practice requires a Pro subscription.",
          code: plan === "trial" ? "TRIAL_FEATURE_LOCKED" : "PRO_FEATURE_REQUIRED",
          plan,
          feature: "adaptive",
          upgradeUrl: upgradeUrl(plan, "adaptive"),
        },
        { status: 403 }
      ),
    };
  }

  if (input.presetExam && !limits.allowPresetExams) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Preset practice exams are included with a paid subscription. Your trial includes short topic and timed drills.",
          code: "TRIAL_PRESET_EXAM_LOCKED",
          plan,
          upgradeUrl: upgradeUrl(plan, "preset_exam"),
        },
        { status: 403 }
      ),
    };
  }

  if (input.fullLengthMock && !limits.allowFullLengthMocks) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            plan === "free"
              ? "Full-length mock exams require a Pro subscription."
              : "Full-length mock exams require a Pro subscription.",
          code: plan === "trial" ? "TRIAL_MOCK_LOCKED" : "PRO_MOCK_LOCKED",
          plan,
          upgradeUrl: upgradeUrl(plan, "full_mock"),
        },
        { status: 403 }
      ),
    };
  }

  if (
    input.fullAdaptiveMock &&
    plan === "trial" &&
    limits.trialFullAdaptiveAllowance != null &&
    snapshot.usedTrialFullAdaptive != null &&
    snapshot.usedTrialFullAdaptive >= limits.trialFullAdaptiveAllowance
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Your trial includes ${limits.trialFullAdaptiveAllowance} full-length adaptive exam. Upgrade for unlimited full simulations.`,
          code: "TRIAL_FULL_ADAPTIVE_USED",
          plan,
          usedTrialFullAdaptive: snapshot.usedTrialFullAdaptive,
          trialFullAdaptiveAllowance: limits.trialFullAdaptiveAllowance,
          upgradeUrl: upgradeUrl(plan, "full_mock"),
        },
        { status: 403 }
      ),
    };
  }

  if (input.shortMock && !limits.allowShortMocks) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Mock exams unlock with a paid subscription.",
          code: "MOCK_LOCKED",
          plan,
          upgradeUrl: upgradeUrl(plan, "full_mock"),
        },
        { status: 403 }
      ),
    };
  }

  if (
    input.shortMock &&
    plan === "trial" &&
    limits.trialMockAllowance != null &&
    snapshot.usedTrialMocks != null &&
    snapshot.usedTrialMocks >= limits.trialMockAllowance
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Your trial includes ${limits.trialMockAllowance} mock exam. Upgrade for unlimited mocks and full-length simulations.`,
          code: "TRIAL_MOCK_USED",
          plan,
          upgradeUrl: upgradeUrl(plan, "full_mock"),
        },
        { status: 403 }
      ),
    };
  }

  const allowedCount = clampStudySessionSize(plan, input.requestedCount, timed);

  if (!planHasQuestionAccessLimits(plan)) {
    return { ok: true, plan, allowedCount, snapshot };
  }

  if (
    limits.dailyQuestions != null &&
    snapshot.usedToday + allowedCount > limits.dailyQuestions
  ) {
    const remaining = snapshot.remainingToday ?? 0;
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            remaining > 0
              ? `Daily question limit: ${remaining} remaining today on your ${plan} plan. Upgrade for more practice.`
              : `Daily question limit reached (${limits.dailyQuestions}/day on ${plan}). Upgrade for unlimited practice.`,
          code: "DAILY_QUESTION_LIMIT",
          plan,
          usedToday: snapshot.usedToday,
          dailyLimit: limits.dailyQuestions,
          remainingToday: remaining,
          upgradeUrl: upgradeUrl(plan, "daily_limit"),
        },
        { status: 429 }
      ),
    };
  }

  if (
    (plan === "trial" || plan === "free") &&
    limits.trialLifetimeQuestions != null &&
    snapshot.usedTrialTotal != null
  ) {
    const used = snapshot.usedTrialTotal;
    const limit = limits.trialLifetimeQuestions;
    if (plan === "trial") {
      const served = trialLifetimeServedCount(used, allowedCount, limit);
      if (served.action === "trim") {
        return { ok: true, plan, allowedCount: served.allowedCount, snapshot };
      }
      if (served.action === "deny") {
        const remaining = snapshot.remainingTrialTotal ?? served.remaining;
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: `You've used your ${limit} practice questions.`,
              code: "TRIAL_LIFETIME_LIMIT",
              plan,
              usedTrialTotal: used,
              trialLimit: limit,
              remainingTrialTotal: remaining,
              upgradeScreen: true,
              upgradeUrl: upgradeUrl(plan, "trial_total"),
            },
            { status: served.status }
          ),
        };
      }
    } else {
      const decision = trialLifetimeCapDecision(used, allowedCount, limit);
      if (decision !== "allow") {
        const remaining = snapshot.remainingTrialTotal ?? Math.max(0, limit - used);
        const questionWord = remaining === 1 ? "question" : "questions";
        return {
          ok: false,
          response: NextResponse.json(
            {
              error:
                remaining > 0
                  ? `Free plan allowance: ${remaining} ${questionWord} left. Upgrade to keep studying.`
                  : "You've used your free questions. Upgrade to keep studying.",
              code: "FREE_LIFETIME_LIMIT",
              plan,
              usedTrialTotal: used,
              trialLimit: limit,
              remainingTrialTotal: remaining,
              upgradeScreen: false,
              upgradeUrl: upgradeUrl(plan, "free_total"),
            },
            { status: 429 }
          ),
        };
      }
    }
  }

  return { ok: true, plan, allowedCount, snapshot };
}

export async function checkMockExamStart(input: {
  userId: string;
  access: UserAccess;
  questionCount: number;
  presetExam?: boolean;
  lengthPreset?: string;
}): Promise<StudyUsageCheckResult> {
  const isShortMock = input.lengthPreset === "50";
  const isFullLength =
    input.lengthPreset === "full" ||
    input.lengthPreset === "100" ||
    (!isShortMock && input.questionCount >= 100);

  if (input.presetExam) {
    return checkStudyQuestionUsage({
      userId: input.userId,
      access: input.access,
      requestedCount: input.questionCount,
      timedExam: true,
      presetExam: true,
    });
  }

  if (input.lengthPreset === "full") {
    return checkStudyQuestionUsage({
      userId: input.userId,
      access: input.access,
      requestedCount: input.questionCount,
      timedExam: true,
      fullLengthMock: true,
      fullAdaptiveMock: true,
    });
  }

  if (isFullLength) {
    return checkStudyQuestionUsage({
      userId: input.userId,
      access: input.access,
      requestedCount: input.questionCount,
      timedExam: true,
      fullLengthMock: true,
    });
  }

  if (isShortMock || input.questionCount >= MOCK_EXAM_MIN_QUESTIONS) {
    return checkStudyQuestionUsage({
      userId: input.userId,
      access: input.access,
      requestedCount: input.questionCount,
      timedExam: true,
      shortMock: true,
    });
  }

  return checkStudyQuestionUsage({
    userId: input.userId,
    access: input.access,
    requestedCount: input.questionCount,
    timedExam: true,
    presetExam: input.presetExam,
  });
}

async function noteTrialCapHit(userId: string, justServed: number): Promise<void> {
  const since = await trialPeriodStart(userId);
  const used = await countQuestionsServedSince(userId, since);
  if (!crossedQuestionCap(used, justServed, TRIAL_LIFETIME_QUESTIONS)) return;
  await recordTrialTotalCapHit(userId, used);
}

/** Once per user when a trial lands on /upgrade?reason=trial_total. */
export async function recordTrialTotalCapHit(userId: string, used?: number): Promise<boolean> {
  const served =
    typeof used === "number"
      ? used
      : await countQuestionsServedSince(userId, await trialPeriodStart(userId));
  return recordConversionOnce({
    userId,
    eventName: CONVERSION_EVENTS.CAP_HIT,
    properties: { limit: TRIAL_LIFETIME_QUESTIONS, used: served },
  });
}

export async function recordStudyQuestionsServed(
  userId: string,
  count: number,
  source: "bank" | "timed" | "adaptive" | "exam_session",
  plan?: StudyUsagePlan
): Promise<void> {
  if (count <= 0) return;
  if (plan && !planHasQuestionAccessLimits(plan)) return;
  invalidateUsageSnapshotCache(userId);
  await logActivity({
    userId,
    action: STUDY_USAGE_ACTION,
    summary: `Served ${count} study questions (${source})`,
    metadata: { count, source },
  });
  if (plan === "trial") {
    scheduleAnalyticsWrite(() => noteTrialCapHit(userId, count));
  }
}
