import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudyApi } from "@/lib/api-access";
import { respondDbUnavailable } from "@/lib/api-db-error";
import {
  enforceQuestionBankFieldAccess,
  resolveQuestionBankFieldId,
} from "@/lib/edtech/question-bank-scope";
import { getFieldSubject } from "@/lib/field-subjects";
import { gatherTopicBankSessionPool } from "@/lib/exam-prep/topic-bank-practice";
import { shuffleBankItems } from "@/lib/question-bank-db";
import {
  loadSeenNclexFamilies,
  seenNclexFamilyKeySet,
} from "@/lib/exam-prep/nclex/question-family-history";
import {
  fieldLoadsQuestionFamilyHistory,
  poolHasStoredQuestionFamily,
  takeQuestionsByFamily,
} from "@/lib/exam-prep/nclex/question-family";
import { bankItemToSessionRaw } from "@/lib/exam-prep/prepare-bank-session";
import { runAdaptiveSelection } from "@/lib/core/prisma-adapter";
import {
  topicPerformanceFromWeakness,
  type DifficultyLevel,
  type TopicPerformance,
} from "@/lib/learning/adaptive-session";
import { computeOverallAccuracy } from "@/lib/learning/adaptive-session";
import { buildTopicWeakness } from "@/lib/learning/weakness";
import { sealCatalogQuestionKey, sealStudentFacingIds } from "@/lib/exam-prep/prepare-timed-exam-client-payload";
import { examQuestionToStudy } from "@/lib/questions/prepare";
import { studentFacingTags, studentLayoutPayload, withholdPreSubmitExamQuestion } from "@/lib/questions/student-payload";
import { joinStoredCorrectAnswer } from "@/lib/questions/multi-answer";
import type { ExamQuestion } from "@/lib/ai";
import {
  assertExamSessionReady,
  assessExamSessionQuality,
} from "@/lib/questions/finalize-exam-session";
import { resolveQuestionBankSessionCount } from "@/lib/study/question-bank-setup";
import { countEligibleWeakTopics } from "@/lib/study/remediation-launch";
import {
  checkStudyQuestionUsage,
  recordStudyQuestionsServed,
} from "@/lib/study/usage-limits";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  field: z.string().min(1),
  subjectId: z.string().min(1),
  count: z.number().int().min(1).max(300).default(25),
  currentDifficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  topicPerformance: z
    .array(
      z.object({
        topic: z.string(),
        attempts: z.number().int().min(0),
        accuracy: z.number().min(0).max(1),
      })
    )
    .optional(),
  excludeQuestionKeys: z.array(z.string()).optional(),
  weakFocusRatio: z.number().min(0.2).max(0.9).optional(),
  studyMode: z.enum(["adaptive", "weak_area", "practice", "timed", "mock"]).optional(),
  taskCategory: z.string().optional(),
  preflight: z.boolean().optional(),
});

function toApiQuestion(prepared: ReturnType<typeof examQuestionToStudy>): ExamQuestion {
  const ngnType = prepared.ngnFormat ?? prepared.type;
  const typeMap: Record<string, ExamQuestion["type"]> = {
    bow_tie: "bow_tie",
    matrix: "matrix",
    highlight: "highlight",
    unfolding_case: "unfolding_case",
    select_all: "select_all",
    ordered_response: "ordered_response",
    true_false: "true_false",
    short_answer: "short_answer",
  };
  const type = typeMap[ngnType] ?? typeMap[prepared.type] ?? "multiple_choice";

  return withholdPreSubmitExamQuestion({
    id: prepared.sourceIndex,
    type,
    ngnFormat: prepared.ngnFormat,
    vignette: prepared.vignette,
    question: prepared.stem,
    options: prepared.options,
    correctAnswer: joinStoredCorrectAnswer(prepared.type, prepared.correctAnswers),
    ngnPayload: studentLayoutPayload(prepared.ngnPayload),
    explanation: prepared.explanation,
    clinicalReasoning: prepared.clinicalReasoning,
    solutionSteps: prepared.solutionSteps,
    references: prepared.references,
    expertRationale: prepared.expertRationale,
    tags: studentFacingTags(prepared.tags),
    highYield: prepared.highYield,
    chartData: studentLayoutPayload(prepared.chartData),
    caseStep: prepared.caseStep,
  });
}

export async function POST(req: Request) {
  const premium = await requireStudyApi();
  if (!premium.ok) return premium.response;

  try {
    const body = bodySchema.parse(await req.json());
    const requestedCount = resolveQuestionBankSessionCount(body.count);
    const fieldId = resolveQuestionBankFieldId(body.field);

    const access = await enforceQuestionBankFieldAccess(premium.userId, body.field);
    if (!access.ok) return access.response;

    const subjectId = body.subjectId;
    const studyMode =
      body.studyMode ?? (body.weakFocusRatio && body.weakFocusRatio > 0.7 ? "weak_area" : "adaptive");

    // Zero eligible weak areas answer before subject lookup, usage caps, or the bank gather.
    if (studyMode === "weak_area" || body.preflight) {
      const weakness = await buildTopicWeakness(premium.userId, fieldId);
      const weakTopicCount = countEligibleWeakTopics(weakness, subjectId);
      if (weakTopicCount === 0) {
        return NextResponse.json({
          field: body.field,
          fieldId,
          subjectId,
          weakTopicCount: 0,
          questions: [],
          code: "NO_WEAK_AREAS",
        });
      }
      if (body.preflight) {
        const previewSubject = getFieldSubject(body.field, subjectId);
        if (!previewSubject) {
          return NextResponse.json({ error: "Unknown subject for this field." }, { status: 400 });
        }
        return NextResponse.json({
          field: body.field,
          fieldId,
          subjectId,
          weakTopicCount,
          questions: [],
          code: "OK",
        });
      }
    }

    const subject = getFieldSubject(body.field, subjectId);
    if (!subject) {
      return NextResponse.json({ error: "Unknown subject for this field." }, { status: 400 });
    }

    const usageCheck = await checkStudyQuestionUsage({
      userId: premium.userId,
      access: premium.access,
      requestedCount,
      adaptive: true,
    });
    if (!usageCheck.ok) return usageCheck.response;

    if (usageCheck.allowedCount < requestedCount && usageCheck.plan !== "trial") {
      return NextResponse.json(
        {
          error: `Your plan allows ${usageCheck.allowedCount} questions per session. Choose ${usageCheck.allowedCount} or fewer, or upgrade for larger sessions.`,
          code: "SESSION_SIZE_CAPPED",
          allowedCount: usageCheck.allowedCount,
          requested: requestedCount,
        },
        { status: 403 }
      );
    }

    const sessionCount = resolveQuestionBankSessionCount(usageCheck.allowedCount);
    const clientTopicPerformance = body.topicPerformance ?? [];
    const nclexSeen = fieldLoadsQuestionFamilyHistory(fieldId)
      ? await loadSeenNclexFamilies(premium.userId, fieldId)
      : null;

    // Weakness history and bank sampling are independent — run together.
    const [topicPerformance, gathered] = await Promise.all([
      clientTopicPerformance.length > 0
        ? Promise.resolve(clientTopicPerformance as TopicPerformance[])
        : buildTopicWeakness(premium.userId, fieldId).then(topicPerformanceFromWeakness),
      gatherTopicBankSessionPool({
        fieldId,
        subjectId,
        sessionLimit: sessionCount,
        taskCategory: body.taskCategory,
        poolMode: "selection",
        seenFamilies: nclexSeen ?? undefined,
      }),
    ]);
    let items = gathered;
    if (fieldId === "nursing") {
      items = takeQuestionsByFamily(
        shuffleBankItems(gathered),
        sessionCount,
        seenNclexFamilyKeySet(nclexSeen),
        gathered.length
      );
    } else if (poolHasStoredQuestionFamily(gathered)) {
      const seen =
        nclexSeen ?? (await loadSeenNclexFamilies(premium.userId, fieldId));
      const picked = takeQuestionsByFamily(
        shuffleBankItems(gathered),
        sessionCount,
        new Set(seen.familyLabels),
        gathered.length
      );
      if (picked.length > 0) items = picked;
    }

    if (items.length < sessionCount) {
      return NextResponse.json(
        {
          error: `Not enough ${fieldId} questions available for this topic (${items.length}/${sessionCount}). Try fewer questions or another topic.`,
          code: "SESSION_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    const pool: ReturnType<typeof examQuestionToStudy>[] = items.map((item, i) =>
      examQuestionToStudy(
        bankItemToSessionRaw(fieldId, body.field, subjectId, item, i),
        i
      )
    );

    if (pool.length === 0) {
      return NextResponse.json(
        {
          error: "No board-ready questions in bank for this field/subject.",
          code: "EMPTY_BANK",
        },
        { status: 404 }
      );
    }

    const excludeKeys = new Set(body.excludeQuestionKeys ?? []);

    const { result, orderedQuestions, reasoningByQuestionId } = await runAdaptiveSelection({
      userId: premium.userId,
      fieldId,
      questions: pool,
      count: sessionCount,
      studyMode,
      targetDifficulty: body.currentDifficulty as DifficultyLevel,
      excludeKeys,
    });

    const quality = assessExamSessionQuality(orderedQuestions, sessionCount);
    assertExamSessionReady(quality, fieldId);

    const delivered = sealStudentFacingIds(
      orderedQuestions.map(toApiQuestion),
      orderedQuestions.map((question) => question.bankItemId)
    );
    const questions = delivered.questions;
    const selectionReasoning = result.selections.map((s) => ({
      questionKey: sealCatalogQuestionKey(s.questionKey),
      reasoning: s.reasoning,
      score: s.totalScore,
      factors: s.factors.map((f) => ({
        factor: f.factor,
        score: f.score,
        detail: f.detail,
      })),
    }));

    await recordStudyQuestionsServed(
      premium.userId,
      questions.length,
      "adaptive",
      usageCheck.plan
    );

    return NextResponse.json({
      field: body.field,
      fieldId,
      subjectId,
      questions,
      bankItemIds: delivered.bankItemIds,
      reasoningByQuestionId,
      adaptive: {
        recommendedDifficulty: result.recommendedDifficulty,
        previousDifficulty: body.currentDifficulty,
        overallAccuracy: computeOverallAccuracy(topicPerformance),
        rationale: result.sessionRationale,
        selectionReasoning,
        topicPerformance,
      },
    });
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    if (e instanceof Error && e.message.includes("board-ready")) {
      return NextResponse.json({ error: e.message, code: "SESSION_UNAVAILABLE" }, { status: 503 });
    }
    if (e instanceof Error && e.message.includes("distractor")) {
      return NextResponse.json({ error: e.message, code: "SESSION_UNAVAILABLE" }, { status: 503 });
    }
    if (e instanceof Error && e.message.includes("diverse")) {
      return NextResponse.json({ error: e.message, code: "SESSION_UNAVAILABLE" }, { status: 503 });
    }
    if (e instanceof Error && e.message.includes("balanced")) {
      return NextResponse.json({ error: e.message, code: "SESSION_UNAVAILABLE" }, { status: 503 });
    }
    if (e instanceof Error && e.message.includes("Not enough")) {
      return NextResponse.json({ error: e.message, code: "SESSION_UNAVAILABLE" }, { status: 503 });
    }
    const dbResponse = respondDbUnavailable(e);
    if (dbResponse) return dbResponse;
    return NextResponse.json({ error: "Invalid adaptive session request." }, { status: 400 });
  }
}
