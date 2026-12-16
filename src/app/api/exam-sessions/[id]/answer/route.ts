import { NextResponse } from "next/server";
import {
  appendExamAnswer,
  completeExamSession,
  getExamSession,
  updateExamSessionAnalysis,
} from "@/lib/exam-sessions/service";
import {
  analysisWithLock,
  answerSelectionLocked,
  existingAnswerAt,
  nclexExamMode,
  raisedLockedThrough,
  readLockedThrough,
} from "@/lib/full-exam/nclex-answer-lock";
import { administeredQuestionCount, practiceResultsTotals, practiceScorePercent } from "@/lib/full-exam/administered-score";
import { countScoredExamAnswers, mergeExamAnswers } from "@/lib/exam-sessions/scoring";
import { analysisIsNclexCat, trialCatAnswerCharge } from "@/lib/full-exam/config";
import { requirePremiumApi } from "@/lib/api-access";
import type { UserAccess } from "@/lib/access-control";
import { recordStudyQuestionsServed, resolveStudyUsagePlan } from "@/lib/study/usage-limits";
import { examSlugToFieldId } from "@/lib/exams/catalog";
import type { ExamSlug } from "@/lib/exams/catalog";
import {
  analysisWithAnsweredCount,
  draftsFromFullExamAnswers,
  fullExamStudyMode,
  parseFullExamAnswerLog,
  snapshotsFromAnalysis,
} from "@/lib/learning/full-exam-pass-path";
import { persistCompletedSessionAttempts } from "@/lib/learning/persist-session-attempts";
import { invalidateStudentReadCaches } from "@/lib/learning/invalidate-read-caches";
import { summarySaysEndedEarly } from "@/lib/full-exam/results-title";
import { preservePresetFormOnAnalysis } from "@/lib/exam-prep/preset-form-progress";
import {
  analysisWithServedQuestionIds,
  isLiveAdaptiveAnalysis,
  readServedQuestionIds,
  servedIdsWithinPool,
} from "@/lib/full-exam/served-question-ids";
import { alignAnswersToPrefetched } from "@/lib/exam-sessions/align-administered-items";
import {
  gradeExamAnswerRecords,
  gradeExamAnswerRecordsWithDetails,
  overlayServerRationales,
  weakAreasFromGradedAnswers,
} from "@/lib/exam-sessions/grade-stored-answer";
import type { ExamAnswerRecord } from "@/lib/exam-sessions/service";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Trial CAT bills each newly scored answer. The prefetched pool is not a charge. */
async function recordTrialCatAnswers(input: {
  userId: string;
  access: UserAccess;
  analysis: unknown;
  before: unknown;
  after: unknown;
}) {
  const plan = resolveStudyUsagePlan(input.access);
  const count = trialCatAnswerCharge({
    plan,
    nclexCat: analysisIsNclexCat(input.analysis),
    previouslyAnswered: countScoredExamAnswers(input.before) ?? 0,
    answeredNow: countScoredExamAnswers(input.after) ?? 0,
  });
  if (count <= 0) return;
  try {
    await recordStudyQuestionsServed(input.userId, count, "exam_session", plan);
  } catch (error) {
    console.error(
      "[exam-answer] could not record answered questions:",
      error instanceof Error ? error.message : error
    );
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
  const premium = await requirePremiumApi();
  if (!premium.ok) return premium.response;

  const { id } = await params;
  const body = await req.json();

  if (body.complete) {
    const session = await getExamSession(id, premium.userId);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    if (session.status !== "in_progress") {
      return NextResponse.json({
        ok: true,
        alreadyCompleted: true,
        score: session.score ?? 0,
      });
    }

    const stored = (Array.isArray(session.answers)
      ? session.answers
      : []) as ExamAnswerRecord[];
    const submitted = parseFullExamAnswerLog(body.answers);
    const merged = (
      submitted && submitted.length > 0
        ? submitted.reduce((acc, answer) => mergeExamAnswers(acc, answer), stored)
        : stored
    ) as ExamAnswerRecord[];
    const prefetchedQuestionIds = (
      session.analysis as { prefetchedQuestionIds?: string[] } | null
    )?.prefetchedQuestionIds;
    const liveAdaptive = isLiveAdaptiveAnalysis(session.analysis);
    const servedOrder = readServedQuestionIds(session.analysis);
    const alignOrder = liveAdaptive ? (servedOrder.length > 0 ? servedOrder : null) : prefetchedQuestionIds;
    const { graded, detailsByQuestionId } =
      await gradeExamAnswerRecordsWithDetails(merged);
    const answers = alignOrder ? alignAnswersToPrefetched(graded, alignOrder) : graded;
    const snapshots = snapshotsFromAnalysis(body.analysis);
    const drafts = draftsFromFullExamAnswers({
      answers,
      snapshots,
    });
    const summary =
      body.analysis && typeof body.analysis === "object"
        ? (body.analysis as { summary?: unknown }).summary
        : undefined;
    const endedEarly = Boolean(body.endedEarly) || summarySaysEndedEarly(
      typeof summary === "string" ? summary : undefined
    );
    const gradedAnalysis = await overlayServerRationales(
      analysisWithAnsweredCount(body.analysis, drafts.length),
      answers,
      alignOrder,
      detailsByQuestionId
    );
    const analysis = preservePresetFormOnAnalysis(session.analysis, {
      ...(gradedAnalysis as Record<string, unknown>),
      endedEarly,
      ...(servedOrder.length > 0 ? { servedQuestionIds: servedOrder } : {}),
    });
    const totalQuestions = administeredQuestionCount({
      snapshotCount: snapshots.length,
      answers,
      plannedCount: session.questionCount,
    });
    const cat = Boolean(
      body.analysis &&
        typeof body.analysis === "object" &&
        (body.analysis as { catOutcome?: unknown }).catOutcome
    );
    const totals = practiceResultsTotals({
      delivered: totalQuestions,
      answers,
      cat,
    });
    const correct = answers.filter((answer) => answer.correct && answer.selected?.trim()).length;
    const weakAreas = weakAreasFromGradedAnswers(answers);
    const score = practiceScorePercent(correct, totals.denominator || totalQuestions);
    const fieldId =
      session.fieldId ??
      examSlugToFieldId(session.examType as ExamSlug);
    const persisted = await persistCompletedSessionAttempts({
      userId: premium.userId,
      field: fieldId,
      sessionId: id,
      examSessionId: id,
      studyMode: fullExamStudyMode(analysis),
      timeZone: typeof body.timeZone === "string" ? body.timeZone : null,
      drafts,
    });

    await completeExamSession(id, premium.userId, {
      score,
      weakAreas,
      analysis,
      endedEarly,
      answers,
    });
    await recordTrialCatAnswers({
      userId: premium.userId,
      access: premium.access,
      analysis: session.analysis,
      before: stored,
      after: answers,
    });
    // Persist runs first so the rows exist. Invalidate again after the
    // session is completed, which is what the Questions count joins on.
    await invalidateStudentReadCaches(premium.userId, fieldId);
    return NextResponse.json({
      ok: true,
      score,
      attemptsSaved: persisted.attemptsSaved,
      reviewIncorrectHref: persisted.reviewIncorrectHref,
    });
  }

  const session = await getExamSession(id, premium.userId);
  if (!session || session.status !== "in_progress") {
    return NextResponse.json({ error: "Session not found or already completed" }, { status: 404 });
  }

  const examMode = nclexExamMode(session.analysis);
  const liveAdaptive = isLiveAdaptiveAnalysis(session.analysis);
  const currentLock = readLockedThrough(session.analysis);
  const requestedLock = typeof body.lockThrough === "number" ? body.lockThrough : null;
  const hasAnswerPayload =
    body.questionIndex != null && body.questionIndex !== "" && body.questionId != null;
  const incomingIndex = hasAnswerPayload ? Number(body.questionIndex) : null;
  const incomingSelected = String(body.selected ?? "");
  const nextLock = examMode
    ? raisedLockedThrough(currentLock, incomingIndex, requestedLock)
    : currentLock;
  const prefetchedQuestionIds = (
    session.analysis as { prefetchedQuestionIds?: string[] } | null
  )?.prefetchedQuestionIds;
  let analysisForWrite: unknown = session.analysis;
  if (Array.isArray(body.servedQuestionIds)) {
    const accepted = servedIdsWithinPool(body.servedQuestionIds, prefetchedQuestionIds ?? []);
    if (!accepted) {
      return NextResponse.json(
        { error: "That question is not in this exam.", code: "QUESTION_NOT_IN_EXAM" },
        { status: 400 }
      );
    }
    analysisForWrite = analysisWithServedQuestionIds(analysisForWrite, accepted);
  }
  const servedChanged = analysisForWrite !== session.analysis;

  if (
    examMode &&
    hasAnswerPayload &&
    incomingIndex != null &&
    answerSelectionLocked({
      examMode,
      lockedThrough: nextLock,
      existingSelected: existingAnswerAt(session.answers, incomingIndex)?.selected,
      incomingIndex,
      incomingSelected,
    })
  ) {
    if (nextLock !== currentLock || servedChanged) {
      await updateExamSessionAnalysis(
        id,
        premium.userId,
        nextLock !== currentLock ? analysisWithLock(analysisForWrite, nextLock) : analysisForWrite
      );
    }
    return NextResponse.json(
      {
        error: "That answer is locked.",
        code: "ANSWER_LOCKED",
        lockedThrough: nextLock,
      },
      { status: 409 }
    );
  }

  if (!hasAnswerPayload) {
    if (nextLock !== currentLock || servedChanged) {
      const updated = await updateExamSessionAnalysis(
        id,
        premium.userId,
        nextLock !== currentLock ? analysisWithLock(analysisForWrite, nextLock) : analysisForWrite
      );
      if (!updated) {
        return NextResponse.json({ error: "Session not found or already completed" }, { status: 404 });
      }
    }
    return NextResponse.json({
      ...(examMode ? { lockedThrough: nextLock } : {}),
      ...(servedChanged ? { servedQuestionIds: readServedQuestionIds(analysisForWrite) } : {}),
    });
  }

  const questionIndex = Number(body.questionIndex);
  const rawQuestionId = typeof body.questionId === "string" ? body.questionId : undefined;
  const sentId = rawQuestionId?.trim();
  let canonicalId: string | undefined;
  if (liveAdaptive) {
    if (!sentId || !(prefetchedQuestionIds ?? []).includes(sentId)) {
      return NextResponse.json(
        { error: "That question is not in this exam.", code: "QUESTION_NOT_IN_EXAM" },
        { status: 400 }
      );
    }
    canonicalId = sentId;
  } else {
    canonicalId = prefetchedQuestionIds?.[questionIndex]?.trim() || sentId || undefined;
  }
  const persistSeq =
    typeof body.persistSeq === "number" && Number.isFinite(body.persistSeq)
      ? Math.max(0, Math.floor(body.persistSeq))
      : undefined;
  const [graded] = await gradeExamAnswerRecords([
    {
      questionIndex,
      questionId: canonicalId,
      selected: incomingSelected,
      correct: false,
      flagged: Boolean(body.flagged),
      eliminated: Array.isArray(body.eliminated) ? body.eliminated : undefined,
      notes: typeof body.notes === "string" ? body.notes : undefined,
      topicCategory: typeof body.topicCategory === "string" ? body.topicCategory : undefined,
      answeredAt: new Date().toISOString(),
      persistSeq,
    },
  ]);
  const answers = await appendExamAnswer(id, premium.userId, graded!);

  if (answers && (servedChanged || (examMode && nextLock !== currentLock))) {
    await updateExamSessionAnalysis(
      id,
      premium.userId,
      examMode && nextLock !== currentLock
        ? analysisWithLock(analysisForWrite, nextLock)
        : analysisForWrite
    );
  }

  if (!answers) {
    return NextResponse.json({ error: "Session not found or already completed" }, { status: 404 });
  }

  await recordTrialCatAnswers({
    userId: premium.userId,
    access: premium.access,
    analysis: session.analysis,
    before: session.answers,
    after: answers,
  });

  return NextResponse.json({ answers, ...(examMode ? { lockedThrough: nextLock } : {}) });
  } catch (error) {
    const { respondDbUnavailable } = await import("@/lib/api-db-error");
    const dbResponse = respondDbUnavailable(error);
    if (dbResponse) return dbResponse;
    throw error;
  }
}
