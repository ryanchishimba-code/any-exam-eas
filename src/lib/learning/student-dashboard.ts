import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isPostgresDatabaseUrl, resolveDatabaseUrl } from "@/lib/database-url";
import { examSlugFromFieldId } from "@/lib/edtech/exams";
import { expandReviewFieldIds } from "@/lib/learning/review-queue-launch";
import { normalizeFieldId } from "@/lib/subjects/field-ids";
import { getLearningProfileSnapshot } from "./profile-service";
import { applyRetentionDecay, computeReadinessScore } from "./mastery";
import { CACHE_TTL, cacheGetOrSet, cacheKey, CACHE_STALE } from "@/lib/cache";
import type { AnatomyStructureLink } from "@/lib/anatomy/topic-links";
import {
  formatConceptLabel,
  isInternalMasteryConceptKey,
  studentFacingConceptLabel,
  studentFacingSessionTitle,
} from "@/lib/learning/concept-labels";
import { getFieldMeta } from "@/lib/fields";
import { getSubjectsForFieldId } from "@/lib/subjects/subject-catalog";
import {
  loadFormatPracticeStats,
  loadSavedFormatSets,
  type SavedFormatSet,
} from "@/lib/learning/format-practice-stats";
import {
  emptyFormatPracticeStats,
  includeScoredCaseSetsInNgn,
  type FormatPracticeStats,
} from "@/lib/study/practice-format";
import { mergeRecentTests, recentTestFromExamSession } from "@/lib/learning/recent-tests";
import { weakAreasFromAttempts, type AttemptSubjectRow } from "@/lib/learning/weak-areas-from-attempts";
import { WEAK_TOPIC_MIN_ATTEMPTS } from "@/lib/study/remediation-launch";

export type AccuracyTrendPoint = {
  date: string;
  label: string;
  accuracy: number | null;
  attempts: number;
};

export type WeakTopicStudyLinks = {
  deepDiveHref?: string;
  libraryHref: string;
  practiceHref: string;
  anatomyStructures: AnatomyStructureLink[];
};

/** Miss rate shown on Weak lists. Accuracy is 100 minus this number. */
export function weakTopicMissRate(accuracyPct: number): number {
  if (!Number.isFinite(accuracyPct)) return 0;
  return Math.max(0, Math.min(100, Math.round(100 - accuracyPct)));
}

export type WeakTopicRow = {
  id: string;
  name: string;
  fieldId: string;
  masteryScore: number;
  attempts: number;
  /** Questions missed. Omitted on older payloads; the label derives it. */
  misses?: number;
  /** Share of total weakness weight (for pie chart). */
  weight: number;
  /** Precomputed on the server so client cards avoid importing seed bundles. */
  studyLinks?: WeakTopicStudyLinks;
};

/** Missed count once a topic has enough attempts to list. */
export function weakTopicMissed(topic: {
  attempts: number;
  masteryScore: number;
  misses?: number;
}): { missed: number; attempts: number } | null {
  const attempts = Math.max(0, Math.round(topic.attempts) || 0);
  if (attempts < WEAK_TOPIC_MIN_ATTEMPTS) return null;
  const missed =
    topic.misses != null && Number.isFinite(topic.misses)
      ? Math.max(0, Math.round(topic.misses))
      : Math.round((attempts * weakTopicMissRate(topic.masteryScore)) / 100);
  if (missed <= 0) return null;
  return { missed, attempts };
}

/** "3 of 5 missed". Null until the topic has the minimum attempts and a miss. */
export function weakTopicMissLabel(topic: {
  attempts: number;
  masteryScore: number;
  misses?: number;
}): string | null {
  const row = weakTopicMissed(topic);
  if (!row) return null;
  return `${row.missed} of ${row.attempts} missed`;
}

export function listedWeakTopics<T extends { attempts: number; masteryScore: number; misses?: number }>(
  topics: T[]
): T[] {
  return topics.filter((topic) => weakTopicMissLabel(topic) != null);
}

export type RecentTestRow = {
  id: string;
  examId: string;
  title: string;
  field: string;
  score: number;
  correct: number | null;
  total: number | null;
  completedAt: string;
};

export type SpacedReviewSummary = {
  dueCount: number;
  weakDueCount: number;
};

export type { FormatPracticeStats };

export type StudentDashboardData = {
  headline: {
    readinessScore: number;
    studyStreakDays: number;
    overallAccuracy: number | null;
    totalAttempts: number;
    trendDelta: number | null;
    motivationalMessage: string;
  };
  accuracyTrend: AccuracyTrendPoint[];
  weakTopics: WeakTopicRow[];
  recentTests: RecentTestRow[];
  spacedReview: SpacedReviewSummary;
  formatPractice: FormatPracticeStats;
  savedFormatSets?: SavedFormatSet[];
};

const TREND_DAYS = 14;
/** Over-fetch so we can drop generation-batch keys and still fill the UI. */
const WEAK_TOPIC_FETCH = 24;
const WEAK_TOPIC_DISPLAY = 6;

function subjectLabelForConcept(fieldId: string, conceptKey: string): string | null {
  const slug = conceptKey.replace(/^(tag|subject):/, "");
  try {
    return getSubjectsForFieldId(fieldId).find((s) => s.id === slug)?.label ?? null;
  } catch {
    return null;
  }
}

function buildMotivationalMessage(
  streak: number,
  trendDelta: number | null,
  overallAccuracy: number | null
): string {
  if (streak >= 7) return "A full week of consistency — keep building your study rhythm.";
  if (streak >= 3) return "Nice streak! Small daily sessions can add up over time.";
  if (trendDelta != null && trendDelta >= 8) return "Your in-app accuracy is trending up — keep practicing.";
  if (trendDelta != null && trendDelta <= -8) return "Practice scores dip sometimes — a focused review session may help.";
  if (overallAccuracy != null && overallAccuracy >= 80) return "Strong in-app accuracy — try a timed practice set.";
  if (overallAccuracy != null && overallAccuracy < 60) return "Every question is practice — weak-area review can help you learn.";
  return "One focused session today is a step in your prep journey.";
}

/** Optional per-exam scope. When set, every query is filtered to these fields. */
type FieldScope = string[] | null;

function fieldWhere(fieldIds: FieldScope) {
  const ids = expandReviewFieldIds(fieldIds);
  return ids.length > 0 ? { fieldId: { in: ids } } : {};
}

/** Student-facing trend days. Chicago, not UTC, so a late evening does not land on the next calendar day. */
export const PRACTICE_TREND_TIME_ZONE = "America/Chicago";

function namedCalendarDay(date: Date, utc: boolean): string {
  const year = utc ? date.getUTCFullYear() : date.getFullYear();
  const month = (utc ? date.getUTCMonth() : date.getMonth()) + 1;
  const day = utc ? date.getUTCDate() : date.getDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function isMidnight(date: Date, utc: boolean): boolean {
  if (utc) {
    return (
      date.getUTCHours() === 0 &&
      date.getUTCMinutes() === 0 &&
      date.getUTCSeconds() === 0 &&
      date.getUTCMilliseconds() === 0
    );
  }
  return (
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0
  );
}

export function trendDayKey(
  value: Date | string,
  timeZone = PRACTICE_TREND_TIME_ZONE
): string {
  if (typeof value === "string") {
    const named = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (named && (/^\d{4}-\d{2}-\d{2}$/.test(value.trim()) || /T00:00:00/.test(value))) {
      return named[1]!;
    }
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    const match = String(value).match(/(\d{4}-\d{2}-\d{2})/);
    return match?.[1] ?? String(value).slice(0, 10);
  }
  // A SQL date bucket arrives as midnight. Keep the day it names.
  if (isMidnight(date, false)) return namedCalendarDay(date, false);
  if (isMidnight(date, true)) return namedCalendarDay(date, true);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/** Calendar day in America/Chicago. Used for the trend axis so it cannot end on tomorrow UTC. */
export function chicagoCalendarDay(
  date: Date,
  timeZone = PRACTICE_TREND_TIME_ZONE
): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function shiftDayKey(dayKey: string, delta: number): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
  next.setUTCDate(next.getUTCDate() + delta);
  return next.toISOString().slice(0, 10);
}

/** UTC instant of the start of a Chicago calendar day. */
export function trendWindowStart(now = new Date(), days = TREND_DAYS): Date {
  const startKey = shiftDayKey(chicagoCalendarDay(now), -(days - 1));
  for (const offset of ["-06:00", "-05:00"]) {
    const candidate = new Date(`${startKey}T00:00:00${offset}`);
    if (trendDayKey(candidate) === startKey) return candidate;
  }
  return new Date(`${startKey}T06:00:00Z`);
}

/** Same percent the outline and analytics weak list show: correct ÷ attempts. */
export function weakAreaAccuracyPct(row: {
  attempts: number;
  correct: number;
  masteryScore: number;
}): number | null {
  if (row.attempts > 0) {
    return Math.round((row.correct / row.attempts) * 100);
  }
  const score = Math.round(row.masteryScore);
  return score > 0 ? score : null;
}

function buildTrendPoints(
  byDay: Map<string, { correct: number; total: number }>,
  now = new Date()
): AccuracyTrendPoint[] {
  const points: AccuracyTrendPoint[] = [];
  const today = chicagoCalendarDay(now);
  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    const key = shiftDayKey(today, -i);
    const entry = byDay.get(key);
    const [year, month, day] = key.split("-").map(Number);
    const labelDate = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12));
    points.push({
      date: key,
      label: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(labelDate),
      accuracy: entry ? Math.round((entry.correct / entry.total) * 100) : null,
      attempts: entry?.total ?? 0,
    });
  }
  return points;
}

/** Day number for a narrow 14-column axis. The full month stays on `label`. */
export function trendAxisDay(date: string): string {
  const day = Number(date.slice(8, 10));
  return Number.isFinite(day) && day > 0 ? String(day) : date;
}

/** Pure 14-day series. Prior Chicago days stay in the list, and an evening attempt does not move to the next UTC day. */
export function accuracyTrendFromInstants(
  rows: Array<{ createdAt: Date | string; correct: boolean }>,
  now = new Date()
): AccuracyTrendPoint[] {
  const byDay = new Map<string, { correct: number; total: number }>();
  for (const row of rows) {
    const key = trendDayKey(row.createdAt);
    const entry = byDay.get(key) ?? { correct: 0, total: 0 };
    entry.total += 1;
    if (row.correct) entry.correct += 1;
    byDay.set(key, entry);
  }
  return buildTrendPoints(byDay, now);
}

async function getAccuracyTrendLegacy(
  userId: string,
  fieldIds: FieldScope
): Promise<AccuracyTrendPoint[]> {
  const since = trendWindowStart();

  const attempts = await prisma.questionAttempt.findMany({
    where: { userId, createdAt: { gte: since }, ...fieldWhere(fieldIds) },
    select: { correct: true, createdAt: true },
  });

  const byDay = new Map<string, { correct: number; total: number }>();
  for (const a of attempts) {
    const key = trendDayKey(a.createdAt);
    const entry = byDay.get(key) ?? { correct: 0, total: 0 };
    entry.total++;
    if (a.correct) entry.correct++;
    byDay.set(key, entry);
  }

  return buildTrendPoints(byDay);
}

async function getAccuracyTrendSql(
  userId: string,
  fieldIds: FieldScope
): Promise<AccuracyTrendPoint[]> {
  const since = trendWindowStart();

  const ids = expandReviewFieldIds(fieldIds);
  const fieldClause =
    ids.length > 0
      ? Prisma.sql`AND "fieldId" IN (${Prisma.join(ids)})`
      : Prisma.empty;

  const rows = await prisma.$queryRaw<
    { day: Date | string; total: number; correct: number }[]
  >(Prisma.sql`
    SELECT
      to_char(("createdAt" AT TIME ZONE 'America/Chicago'), 'YYYY-MM-DD') AS day,
      COUNT(*)::int AS total,
      SUM(CASE WHEN "correct" THEN 1 ELSE 0 END)::int AS correct
    FROM "QuestionAttempt"
    WHERE "userId" = ${userId}
      AND "createdAt" >= ${since}
      ${fieldClause}
    GROUP BY 1
    ORDER BY 1
  `);

  const byDay = new Map<string, { correct: number; total: number }>();
  for (const row of rows) {
    const key = sqlTrendDay(row.day);
    byDay.set(key, { correct: row.correct, total: row.total });
  }

  return buildTrendPoints(byDay);
}

/** A date-only SQL value keeps the calendar day it names, including UTC midnight. */
export function sqlTrendDay(value: Date | string): string {
  if (typeof value === "string") {
    const named = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (named) return named[1]!;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const utcMidnight =
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      value.getUTCMilliseconds() === 0;
    if (utcMidnight) return namedCalendarDay(value, true);
  }
  return trendDayKey(value);
}

async function examCompletionDays(
  userId: string,
  fieldIds: FieldScope
): Promise<Map<string, { correct: number; total: number }>> {
  const since = trendWindowStart();
  const ids = expandReviewFieldIds(fieldIds);
  const fieldClause =
    ids.length > 0
      ? Prisma.sql`AND (
          "fieldId" IN (${Prisma.join(ids)})
          OR ("fieldId" IS NULL AND "examType" IN (${Prisma.join(ids)}))
        )`
      : Prisma.empty;
  const rows = await prisma.$queryRaw<
    { day: Date | string; total: number; score: number | null }[]
  >(Prisma.sql`
    SELECT
      to_char(("completedAt" AT TIME ZONE 'America/Chicago'), 'YYYY-MM-DD') AS day,
      COALESCE(NULLIF(("analysis"->>'answeredCount')::int, 0), "questionCount")::int AS total,
      score
    FROM "exam_sessions"
    WHERE "userId" = ${userId}
      AND status IN ('completed', 'ended_early')
      AND "completedAt" IS NOT NULL
      AND "completedAt" >= ${since}
      ${fieldClause}
  `);
  const byDay = new Map<string, { correct: number; total: number }>();
  for (const row of rows) {
    const key = sqlTrendDay(row.day);
    const total = Math.max(0, Number(row.total) || 0);
    if (total <= 0) continue;
    const pct = row.score == null ? null : Math.max(0, Math.min(100, Number(row.score)));
    const correct = pct == null ? 0 : Math.round((pct / 100) * total);
    const entry = byDay.get(key) ?? { correct: 0, total: 0 };
    entry.total += total;
    entry.correct += correct;
    byDay.set(key, entry);
  }
  return byDay;
}

function fillEmptyTrendDays(
  points: AccuracyTrendPoint[],
  exams: Map<string, { correct: number; total: number }>
): AccuracyTrendPoint[] {
  return points.map((point) => {
    if (point.attempts > 0) return point;
    const exam = exams.get(point.date);
    if (!exam || exam.total <= 0) return point;
    return {
      ...point,
      attempts: exam.total,
      accuracy: Math.round((exam.correct / exam.total) * 100),
    };
  });
}

async function getAccuracyTrend(
  userId: string,
  fieldIds: FieldScope
): Promise<AccuracyTrendPoint[]> {
  const url = resolveDatabaseUrl();
  const [points, exams] = await Promise.all([
    isPostgresDatabaseUrl(url)
      ? getAccuracyTrendSql(userId, fieldIds)
      : getAccuracyTrendLegacy(userId, fieldIds),
    examCompletionDays(userId, fieldIds).catch(() => new Map<string, { correct: number; total: number }>()),
  ]);
  return fillEmptyTrendDays(points, exams);
}

function sumAttemptCounts(
  groups: { correct: boolean; _count: { _all: number } }[]
): { totalAttempts: number; correctCount: number } {
  let totalAttempts = 0;
  let correctCount = 0;
  for (const group of groups) {
    totalAttempts += group._count._all;
    if (group.correct) correctCount += group._count._all;
  }
  return { totalAttempts, correctCount };
}

function computeTrendDelta(trend: AccuracyTrendPoint[]): number | null {
  const withData = trend.filter((p) => p.accuracy != null);
  if (withData.length < 4) return null;

  const mid = Math.floor(withData.length / 2);
  const first = withData.slice(0, mid);
  const second = withData.slice(mid);
  const avg = (pts: AccuracyTrendPoint[]) =>
    pts.reduce((s, p) => s + (p.accuracy ?? 0), 0) / pts.length;

  return Math.round(avg(second) - avg(first));
}

async function getSpacedReviewSummary(
  userId: string,
  fieldIds: FieldScope
): Promise<SpacedReviewSummary> {
  const now = new Date();
  const ids = expandReviewFieldIds(fieldIds);
  const fieldClause =
    ids.length > 0
      ? Prisma.sql`AND "fieldId" IN (${Prisma.join(ids)})`
      : Prisma.empty;
  // One scan instead of two counts. connection_limit=1 would run those back to back.
  const rows = await prisma.$queryRaw<{ due_count: number; weak_due_count: number }[]>(
    Prisma.sql`
      SELECT
        COUNT(*) FILTER (WHERE "nextDue" <= ${now})::int AS due_count,
        COUNT(*) FILTER (
          WHERE "nextDue" <= ${now} AND "abilityEstimate" < 0.55
        )::int AS weak_due_count
      FROM "QuestionMastery"
      WHERE "userId" = ${userId}
        ${fieldClause}
    `
  );
  const row = rows[0];
  return {
    dueCount: Number(row?.due_count ?? 0),
    weakDueCount: Number(row?.weak_due_count ?? 0),
  };
}

function attemptSubjectRows(
  groups: {
    fieldId: string;
    subjectId: string | null;
    correct: boolean;
    _count: { _all: number };
  }[]
): AttemptSubjectRow[] {
  const map = new Map<string, AttemptSubjectRow>();
  for (const group of groups) {
    const key = `${group.fieldId}\0${group.subjectId ?? ""}`;
    const row = map.get(key) ?? {
      fieldId: group.fieldId,
      subjectId: group.subjectId,
      attempts: 0,
      correct: 0,
    };
    row.attempts += group._count._all;
    if (group.correct) row.correct += group._count._all;
    map.set(key, row);
  }
  return [...map.values()];
}

function masteryMisses(row: { attempts: number; correct?: number; masteryScore: number }): number {
  const attempts = Math.max(0, Math.round(row.attempts) || 0);
  if (attempts <= 0) return 0;
  if (typeof row.correct === "number" && Number.isFinite(row.correct)) {
    return Math.max(0, attempts - Math.max(0, Math.round(row.correct)));
  }
  return Math.round((attempts * weakTopicMissRate(row.masteryScore)) / 100);
}

function mapWeakTopics(
  masteries: {
    conceptKey: string;
    fieldId: string;
    masteryScore: number;
    attempts: number;
    correct?: number;
  }[]
): WeakTopicRow[] {
  const studentFacing = masteries
    .filter((m) => !isInternalMasteryConceptKey(m.conceptKey))
    .filter((m) => m.attempts >= WEAK_TOPIC_MIN_ATTEMPTS && masteryMisses(m) > 0)
    .filter((m) => weakAreaAccuracyPct({ ...m, correct: m.correct ?? 0 }) != null)
    .slice(0, WEAK_TOPIC_DISPLAY);
  const weaknessWeights = studentFacing.map((m) => {
    const gap = Math.max(0, 100 - m.masteryScore);
    return { ...m, weight: gap * Math.sqrt(Math.max(m.attempts, 1)) };
  });
  const totalWeight = weaknessWeights.reduce((s, w) => s + w.weight, 0) || 1;

  return weaknessWeights.map((m) => {
    const name =
      studentFacingConceptLabel(m.conceptKey, {
        subjectLabel: subjectLabelForConcept(m.fieldId, m.conceptKey),
      }) ?? formatConceptLabel(m.conceptKey);
    return {
      id: m.conceptKey,
      name,
      fieldId: m.fieldId,
      masteryScore:
        weakAreaAccuracyPct({
          attempts: m.attempts,
          correct: m.correct ?? 0,
          masteryScore: m.masteryScore,
        }) ?? 0,
      attempts: m.attempts,
      misses: masteryMisses(m),
      weight: Math.round((m.weight / totalWeight) * 100),
    };
  });
}

/** Lightweight weak-topic fetch for question bank setup (skips trend/recent tests). */
export async function getStudentWeakTopics(
  userId: string,
  fieldIds: FieldScope = null
): Promise<WeakTopicRow[]> {
  const scopeKey = fieldIds?.length ? fieldIds.join(",") : "all";
  try {
    const { withDbRetry } = await import("@/lib/db");
    return await withDbRetry(
      () =>
        cacheGetOrSet(
          cacheKey(["weak-topics-v5", userId, scopeKey]),
          CACHE_TTL.learningDashboard,
          async () => {
            if (fieldIds?.length !== 1) {
              const masteries = await prisma.conceptMastery.findMany({
                where: { userId, ...fieldWhere(fieldIds) },
                orderBy: { masteryScore: "asc" },
                take: WEAK_TOPIC_FETCH,
              });
              return mapWeakTopics(masteries);
            }
            const fieldId = fieldIds[0]!;
            const groups = await prisma.questionAttempt.groupBy({
              by: ["fieldId", "subjectId", "correct"],
              where: { userId, ...fieldWhere(fieldIds) },
              _count: { _all: true },
            });
            return weakAreasFromAttempts({
              fieldId,
              rows: attemptSubjectRows(groups),
              limit: WEAK_TOPIC_DISPLAY,
            }).map((row) => ({
              id: `subject:${row.subjectId}`,
              name: row.label,
              fieldId,
              masteryScore: Math.round((row.correct / row.attempts) * 100),
              attempts: row.attempts,
              misses: row.misses,
              weight: row.misses,
            }));
          }
        ),
      "weak-topics"
    );
  } catch (error) {
    console.warn(
      "[getStudentWeakTopics] soft-fail:",
      error instanceof Error ? error.message : error
    );
    return [];
  }
}

export async function getStudentDashboardData(
  userId: string,
  fieldIds: FieldScope = null,
  opts?: { skipAccuracyTrend?: boolean; skipFormatPractice?: boolean }
): Promise<StudentDashboardData> {
  const scopeKey = fieldIds?.length ? fieldIds.join(",") : "all";
  const trendKey = opts?.skipAccuracyTrend ? "no-trend" : "trend";
  // Dashboard never reads format buckets. A separate key so an analytics
  // payload is not served in their place.
  const formatKey = opts?.skipFormatPractice ? "no-format" : "format";
  return cacheGetOrSet(
    cacheKey(["student-dashboard-v9", userId, scopeKey, trendKey, formatKey]),
    CACHE_TTL.learningDashboard,
    () => loadStudentDashboardData(userId, fieldIds, opts),
    { staleTtlMs: CACHE_STALE.learningDashboard, skipFreshL1: true }
  );
}

export type LibraryHubStats = {
  readinessScore: number;
  /** Saved answers on this board. The percent stays hidden below the shared minimum. */
  answerCount: number;
  studyStreakDays: number;
  overallAccuracy: number | null;
  motivationalMessage: string;
};

/** Lightweight stats for the library hub — skips trend/recent-tests work. */
export async function getLibraryHubStats(
  userId: string,
  fieldIds: FieldScope = null
): Promise<LibraryHubStats> {
  const scopeKey = fieldIds?.length ? fieldIds.join(",") : "all";
  return cacheGetOrSet(
    cacheKey(["library-hub-stats-v2", userId, scopeKey]),
    CACHE_TTL.learningDashboard,
    async () => {
      const scoped = Boolean(fieldIds && fieldIds.length > 0);
      const attemptScope = fieldWhere(fieldIds);

      const [profile, attemptGroups] = await Promise.all([
        getLearningProfileSnapshot(userId),
        prisma.questionAttempt.groupBy({
          by: ["correct"],
          where: { userId, ...attemptScope },
          _count: { _all: true },
        }),
      ]);
      const { totalAttempts, correctCount } = sumAttemptCounts(attemptGroups);
      const overallAccuracy =
        totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : null;

      const readinessScore = (() => {
        if (!scoped) return profile.readinessScore;
        const scores = profile.fieldReadiness
          .filter((f) => fieldIds!.includes(f.fieldId))
          .map((f) => f.score);
        if (scores.length === 0) return 0;
        return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      })();

      return {
        readinessScore,
        answerCount: totalAttempts,
        studyStreakDays: profile.studyStreakDays,
        overallAccuracy,
        motivationalMessage: buildMotivationalMessage(
          profile.studyStreakDays,
          null,
          overallAccuracy
        ),
      };
    },
    { staleTtlMs: CACHE_STALE.learningDashboard }
  );
}

/**
 * @param fieldIds Optional per-exam scope. When provided, every metric, trend,
 *   weak/strong topic, spaced-review count, recent session, and the readiness
 *   score is restricted to those study fields so analytics reflects only the
 *   selected exam. Omit (or pass null/empty) for the global, all-exam view.
 */
type RecentExamJoinRow = {
  id: string;
  entityId: string;
  score: number | null;
  metadata: string | null;
  createdAt: Date;
  examTitle: string | null;
  examField: string | null;
  examQuestionCount: number | null;
};

async function loadStudentDashboardData(
  userId: string,
  fieldIds: FieldScope = null,
  opts?: { skipAccuracyTrend?: boolean; skipFormatPractice?: boolean }
): Promise<StudentDashboardData> {
  const scoped = Boolean(fieldIds && fieldIds.length > 0);
  const attemptScope = fieldWhere(fieldIds);
  const scopeSlug = scoped ? examSlugFromFieldId(fieldIds![0]) : null;

  const recentLimit = scoped ? 40 : 8;
  // One round trip. The old path loaded ProgressRecord, then GeneratedExam,
  // and the second query could not start until the first returned.
  const recentExamsPromise = prisma.$queryRaw<RecentExamJoinRow[]>`
    SELECT
      pr.id,
      pr."entityId",
      pr.score,
      pr.metadata,
      pr."createdAt",
      e.title AS "examTitle",
      e.field AS "examField",
      e."questionCount" AS "examQuestionCount"
    FROM "ProgressRecord" pr
    LEFT JOIN "Exam" e ON e.id = pr."entityId"
    WHERE pr."userId" = ${userId}
      AND pr."entityType" = 'exam'
      AND pr.completed = true
      AND pr.score IS NOT NULL
    ORDER BY pr."createdAt" DESC
    LIMIT ${recentLimit}
  `;

  const finishedExamSessionsPromise = prisma.$queryRaw<
    {
      id: string;
      examType: string;
      fieldId: string | null;
      title: string | null;
      score: number | null;
      questionCount: number;
      completedAt: Date | null;
      answeredCount: number;
    }[]
  >(Prisma.sql`
    SELECT
      id,
      "examType",
      "fieldId",
      title,
      score,
      "questionCount",
      "completedAt",
      COALESCE(NULLIF(("analysis"->>'answeredCount')::int, 0), "questionCount")::int AS "answeredCount"
    FROM "exam_sessions"
    WHERE "userId" = ${userId}
      AND status IN ('completed', 'ended_early')
      ${
        scoped && fieldIds
          ? Prisma.sql`AND (
              "fieldId" IN (${Prisma.join(fieldIds)})
              ${scopeSlug ? Prisma.sql`OR ("fieldId" IS NULL AND "examType" = ${scopeSlug})` : Prisma.empty}
            )`
          : Prisma.empty
      }
    ORDER BY "completedAt" DESC NULLS LAST
    LIMIT 20
  `);

  const [profile, trend, masteries, recentExamRows, finishedExamSessions, subjectAttemptGroups, spacedReview, formatPractice, savedFormatSets] =
    await Promise.all([
    // Slim profile — avoid loading every ConceptMastery row (weak topics load below).
    prisma.learningProfile.findUnique({
      where: { userId },
      select: { readinessScore: true, studyStreakDays: true },
    }),
    opts?.skipAccuracyTrend
      ? Promise.resolve([] as Awaited<ReturnType<typeof getAccuracyTrend>>)
      : getAccuracyTrend(userId, fieldIds),
    // Scoped: load full field masteries once for readiness + weak topics.
    // Global: only the weakest slice (readiness comes from LearningProfile).
    prisma.conceptMastery.findMany({
      where: { userId, ...fieldWhere(fieldIds) },
      orderBy: { masteryScore: "asc" },
      select: {
        conceptKey: true,
        fieldId: true,
        masteryScore: true,
        attempts: true,
        correct: true,
        retentionStrength: true,
        confidenceReliability: true,
        lastAttemptAt: true,
      },
      ...(scoped ? {} : { take: WEAK_TOPIC_FETCH }),
    }),
    recentExamsPromise,
    finishedExamSessionsPromise,
    // Subject groups already split by correct. A second groupBy of the same
    // rows only occupied another pooled connection.
    prisma.questionAttempt.groupBy({
      by: ["fieldId", "subjectId", "correct"],
      where: { userId, ...attemptScope },
      _count: { _all: true },
    }),
    getSpacedReviewSummary(userId, fieldIds),
    opts?.skipFormatPractice
      ? Promise.resolve(emptyFormatPracticeStats())
      : loadFormatPracticeStats(userId, fieldIds),
    opts?.skipFormatPractice
      ? Promise.resolve([] as SavedFormatSet[])
      : loadSavedFormatSets(userId, fieldIds),
  ]);

  const { totalAttempts, correctCount } = sumAttemptCounts(subjectAttemptGroups);

  // Recent sessions live in ProgressRecord (no fieldId) → match through the
  // generated exam's field so a scoped view only shows the selected exam.
  function recordInScope(row: RecentExamJoinRow): boolean {
    if (!scoped) return true;
    if (!row.examField) return false;
    const field = normalizeFieldId(row.examField);
    if (fieldIds!.includes(field)) return true;
    if (scopeSlug && examSlugFromFieldId(field) === scopeSlug) return true;
    return Boolean(scopeSlug && row.examField === scopeSlug);
  }

  const weakTopics =
    fieldIds?.length === 1
      ? weakAreasFromAttempts({
          fieldId: fieldIds[0]!,
          rows: attemptSubjectRows(subjectAttemptGroups),
          limit: WEAK_TOPIC_DISPLAY,
        }).map((row) => ({
          id: `subject:${row.subjectId}`,
          name: row.label,
          fieldId: fieldIds[0]!,
          masteryScore: Math.round((row.correct / row.attempts) * 100),
          attempts: row.attempts,
          misses: row.misses,
          weight: row.misses,
        }))
      : mapWeakTopics(masteries);

  const progressTests: RecentTestRow[] = recentExamRows
    .filter((row) => recordInScope(row))
    .map((row) => {
    let correct: number | null = null;
    let total: number | null = null;
    if (row.metadata) {
      try {
        const meta = JSON.parse(row.metadata) as { correct?: number; total?: number };
        if (typeof meta.correct === "number") correct = meta.correct;
        if (typeof meta.total === "number") total = meta.total;
      } catch {
        /* ignore */
      }
    }
    const fieldRaw = row.examField ?? "General";
    const fieldLabel = getFieldMeta(fieldRaw)?.label ?? fieldRaw;
    return {
      id: row.id,
      examId: row.entityId,
      title: studentFacingSessionTitle(row.examTitle, {
        fieldLabel,
        fallback: "Practice exam",
      }),
      field: fieldRaw,
      score: Math.round(row.score ?? 0),
      correct,
      total: total ?? row.examQuestionCount ?? null,
      completedAt: row.createdAt.toISOString(),
    };
  });

  const recentTests = mergeRecentTests(
    progressTests,
    finishedExamSessions.flatMap((row) => {
      const test = recentTestFromExamSession(row);
      return test ? [test] : [];
    }),
    20
  );

  const overallAccuracy =
    totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : null;

  const trendDelta = opts?.skipAccuracyTrend ? null : computeTrendDelta(trend);

  // Scoped readiness uses the same formula as LearningProfile (field-filtered).
  const scopedReadiness = (() => {
    if (!scoped) return Math.round(profile?.readinessScore ?? 0);
    return computeReadinessScore(
      masteries.map((m) => ({
        masteryScore: applyRetentionDecay(m.masteryScore, m.lastAttemptAt),
        retentionStrength: m.retentionStrength,
        confidenceReliability: m.confidenceReliability,
        attempts: m.attempts,
      }))
    );
  })();

  return {
    headline: {
      readinessScore: scopedReadiness,
      studyStreakDays: profile?.studyStreakDays ?? 0,
      overallAccuracy,
      totalAttempts,
      trendDelta,
      motivationalMessage: buildMotivationalMessage(
        profile?.studyStreakDays ?? 0,
        trendDelta,
        overallAccuracy
      ),
    },
    accuracyTrend: trend,
    weakTopics,
    recentTests,
    spacedReview,
    formatPractice: includeScoredCaseSetsInNgn(formatPractice, savedFormatSets),
    savedFormatSets,
  };
}
