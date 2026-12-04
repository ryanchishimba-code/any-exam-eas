import { and, desc, eq, gte, sql } from "drizzle-orm";
import { requireDb } from "@/db";
import { examSessions } from "@/db/schema";
import { createId } from "@/lib/id";
import type { ExamSlug } from "@/lib/exams/catalog";
import { examSlugToFieldId } from "@/lib/exams/catalog";
import { withDrizzle } from "@/lib/db-resilience";
import { cacheDeleteAsync, cacheKey } from "@/lib/cache";
import { invalidateStudentReadCaches } from "@/lib/learning/invalidate-read-caches";
import { mergeExamAnswers } from "./scoring";

export { mergeExamAnswers, calculateExamScorePercent } from "./scoring";

export type ExamAnswerRecord = {
  questionIndex: number;
  questionId?: string;
  selected: string;
  correct: boolean;
  flagged?: boolean;
  eliminated?: string[];
  notes?: string;
  topicCategory?: string;
  answeredAt: string;
  /** Monotonic client write id; stale autosaves are ignored when both sides have a seq. */
  persistSeq?: number;
};

export async function createExamSession(
  userId: string,
  examType: ExamSlug | "mpje",
  opts?: {
    questionCount?: number;
    timeLimitSec?: number | null;
    title?: string;
    fieldId?: string;
    sessionConfig?: Record<string, unknown>;
    prefetchedQuestionIds?: string[];
    assembleSource?: string;
    /** Roadmap / Full Exam launch mode metadata (stored on analysis JSON). */
    launchMode?: string;
    focusAreas?: string[];
    excludeSeenApplied?: boolean;
    retakeOfSessionId?: string;
    /** Composed practice form, `${examSlug}:${examNumber}`. */
    presetFormId?: string;
    presetExamNumber?: number;
    /** When set, the row uses this id so question order can be seeded from it. */
    id?: string;
  }
) {
  const id = opts?.id?.trim() || createId();
  const now = new Date();
  const hasMeta =
    opts?.sessionConfig ||
    opts?.prefetchedQuestionIds?.length ||
    opts?.assembleSource ||
    opts?.launchMode ||
    opts?.focusAreas?.length ||
    opts?.excludeSeenApplied != null ||
    opts?.retakeOfSessionId ||
    opts?.presetFormId;
  const analysis = hasMeta
      ? {
          ...(opts?.sessionConfig ? { sessionConfig: opts.sessionConfig } : {}),
          ...(opts?.prefetchedQuestionIds?.length
            ? { prefetchedQuestionIds: opts.prefetchedQuestionIds }
            : {}),
          ...(opts?.assembleSource ? { assembleSource: opts.assembleSource } : {}),
          ...(opts?.launchMode ? { launchMode: opts.launchMode } : {}),
          ...(opts?.focusAreas?.length ? { focusAreas: opts.focusAreas } : {}),
          ...(opts?.excludeSeenApplied != null
            ? { excludeSeenApplied: opts.excludeSeenApplied }
            : {}),
          ...(opts?.retakeOfSessionId
            ? { retakeOfSessionId: opts.retakeOfSessionId }
            : {}),
          ...(opts?.presetFormId ? { presetFormId: opts.presetFormId } : {}),
          ...(opts?.presetExamNumber != null
            ? { presetExamNumber: opts.presetExamNumber }
            : {}),
        }
      : null;
  await withDrizzle("examSessions.create", () =>
    requireDb().insert(examSessions).values({
      id,
      userId,
      examType,
      fieldId: opts?.fieldId ?? (examType === "mpje" ? "mpje" : examSlugToFieldId(examType)),
      title: opts?.title ?? `${examType.toUpperCase()} practice`,
      status: "in_progress",
      answers: [],
      analysis,
      questionCount: opts?.questionCount ?? 0,
      timeLimitSec: opts?.timeLimitSec ?? null,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  );
  return id;
}

/**
 * Close empty in-progress sittings this new exam replaces.
 * Answered sittings stay resumable. A start from the last few seconds stays
 * so two overlapping requests cannot abandon each other.
 */
export async function abandonUnansweredInProgressSessions(
  userId: string,
  examType: string,
  exceptId: string
): Promise<void> {
  await withDrizzle("examSessions.abandonEmpty", () =>
    requireDb()
      .update(examSessions)
      .set({ status: "abandoned", updatedAt: new Date() })
      .where(
        and(
          eq(examSessions.userId, userId),
          eq(examSessions.examType, examType),
          eq(examSessions.status, "in_progress"),
          sql`${examSessions.id} <> ${exceptId}`,
          sql`${examSessions.startedAt} <= ${new Date(Date.now() - 5_000)}`,
          sql`jsonb_typeof(${examSessions.answers}) = 'array' AND jsonb_array_length(${examSessions.answers}) = 0`
        )
      )
  );
}

export async function getExamSession(sessionId: string, userId: string) {
  const [row] = await withDrizzle("examSessions.get", () =>
    requireDb()
      .select()
      .from(examSessions)
      .where(and(eq(examSessions.id, sessionId), eq(examSessions.userId, userId)))
      .limit(1)
  );
  return row ?? null;
}

export async function appendExamAnswer(
  sessionId: string,
  userId: string,
  answer: ExamAnswerRecord
) {
  const session = await getExamSession(sessionId, userId);
  if (!session || session.status !== "in_progress") return null;

  const answers = Array.isArray(session.answers)
    ? (session.answers as ExamAnswerRecord[])
    : [];
  const next = mergeExamAnswers(answers, answer);

  await withDrizzle("examSessions.appendAnswer", () =>
    requireDb()
      .update(examSessions)
      .set({ answers: next, updatedAt: new Date() })
      .where(eq(examSessions.id, sessionId))
  );

  return next;
}

export async function updateExamSessionAnalysis(
  sessionId: string,
  userId: string,
  analysis: unknown
) {
  const [row] = await withDrizzle("examSessions.updateAnalysis", () =>
    requireDb()
      .update(examSessions)
      .set({ analysis, updatedAt: new Date() })
      .where(
        and(
          eq(examSessions.id, sessionId),
          eq(examSessions.userId, userId),
          eq(examSessions.status, "in_progress")
        )
      )
      .returning({ id: examSessions.id })
  );
  return row ?? null;
}

export async function completeExamSession(
  sessionId: string,
  userId: string,
  payload: {
    score: number;
    weakAreas: { topic: string; weight: number }[];
    analysis?: unknown;
    endedEarly?: boolean;
    /** Final scored log. Omitted leaves answers already stored on the row. */
    answers?: ExamAnswerRecord[];
  }
) {
  const now = new Date();
  const [row] = await withDrizzle("examSessions.complete", () =>
    requireDb()
      .update(examSessions)
      .set({
        status: payload.endedEarly ? "ended_early" : "completed",
        score: payload.score,
        weakAreas: payload.weakAreas,
        analysis: payload.analysis ?? null,
        ...(payload.answers != null ? { answers: payload.answers } : {}),
        completedAt: now,
        updatedAt: now,
      })
      .where(and(eq(examSessions.id, sessionId), eq(examSessions.userId, userId)))
      .returning({ examType: examSessions.examType, fieldId: examSessions.fieldId })
  );

  // Week-plan exam-sim ticks and readiness proof both read the roadmap cache.
  await invalidateStudentReadCaches(userId, row?.fieldId ?? null);
  const roadmapScopes = [row?.examType, row?.fieldId].filter(
    (scope): scope is string => Boolean(scope)
  );
  await Promise.all(
    [...new Set(roadmapScopes)].flatMap((scope) => [
      cacheDeleteAsync(cacheKey(["exam-roadmap-v5", userId, scope])),
      cacheDeleteAsync(cacheKey(["exam-roadmap-v6", userId, scope])),
      cacheDeleteAsync(cacheKey(["exam-roadmap-v8", userId, scope])),
      cacheDeleteAsync(cacheKey(["exam-roadmap-v7", userId, scope])),
    ])
  );
}

/** Sessions that recorded a composed practice form. Newest first. */
export async function listPresetFormSessions(userId: string, examType: string, limit = 400) {
  return withDrizzle("examSessions.listPresetForms", () =>
    requireDb()
      .select({
        id: examSessions.id,
        status: examSessions.status,
        score: examSessions.score,
        analysis: examSessions.analysis,
        createdAt: examSessions.createdAt,
      })
      .from(examSessions)
      .where(
        and(
          eq(examSessions.userId, userId),
          eq(examSessions.examType, examType),
          sql`${examSessions.analysis}->>'presetFormId' is not null`
        )
      )
      .orderBy(desc(examSessions.createdAt))
      .limit(limit)
  );
}

/**
 * In-progress sittings this user touched at or after `since`.
 * Uses exam_sessions_userId_status_updatedAt_idx (userId, status, updatedAt):
 * an index range scan, not a scan of every historical sitting. Callers still
 * drop rows whose exam time limit has already elapsed.
 */
export async function listRecentlyTouchedInProgressSessions(userId: string, since: Date) {
  return withDrizzle("examSessions.listRecentlyTouched", () =>
    requireDb()
      .select({
        id: examSessions.id,
        status: examSessions.status,
        analysis: examSessions.analysis,
        updatedAt: examSessions.updatedAt,
        startedAt: examSessions.startedAt,
        timeLimitSec: examSessions.timeLimitSec,
      })
      .from(examSessions)
      .where(
        and(
          eq(examSessions.userId, userId),
          eq(examSessions.status, "in_progress"),
          gte(examSessions.updatedAt, since)
        )
      )
  );
}

export async function listInProgressExamSessions(userId: string, limit = 20) {
  return withDrizzle("examSessions.listInProgress", () =>
    requireDb()
      .select({
        id: examSessions.id,
        status: examSessions.status,
        analysis: examSessions.analysis,
      })
      .from(examSessions)
      .where(and(eq(examSessions.userId, userId), eq(examSessions.status, "in_progress")))
      .orderBy(desc(examSessions.updatedAt))
      .limit(limit)
  );
}

export async function listUserExamSessions(userId: string, examType?: string, limit = 30) {
  const conditions = examType
    ? and(eq(examSessions.userId, userId), eq(examSessions.examType, examType))
    : eq(examSessions.userId, userId);

  return withDrizzle("examSessions.listUser", () =>
    requireDb()
      .select()
      .from(examSessions)
      .where(conditions)
      .orderBy(desc(examSessions.createdAt))
      .limit(limit)
  );
}
