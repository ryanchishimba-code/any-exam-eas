import { NextResponse } from "next/server";
import { z } from "zod";
import type { ExamQuestion } from "@/lib/ai";
import { loadBankItemsByIds } from "@/lib/full-exam/load-bank-items-by-ids";
import { loadStillIncorrectBankItemIds } from "@/lib/learning/review-incorrect";
import { examMissReviewQuestionsFromSnapshots } from "@/lib/exam-sessions/review-from-snapshots";
import { missedIdsForExamSession } from "@/lib/learning/remediation-loop";
import { isUnfinishedExamActive } from "@/lib/exam-sessions/reveal-policy";
import { getExamSession } from "@/lib/exam-sessions/service";
import type { ExamAnswerRecord } from "@/lib/exam-sessions/service";
import { sealCatalogQuestionKey, sealStudentFacingIds } from "@/lib/exam-prep/prepare-timed-exam-client-payload";
import { bankItemToSessionRaw } from "@/lib/exam-prep/prepare-bank-session";
import { examQuestionToStudy } from "@/lib/questions/prepare";
import { studentFacingTags, studentLayoutPayload } from "@/lib/questions/student-payload";
import { joinStoredCorrectAnswer, reviewQueueKind } from "@/lib/questions/multi-answer";
import { resolveQuestionBankSessionCount } from "@/lib/study/question-bank-setup";
import { MIXED_SUBJECT_ID } from "@/lib/edtech/practice-links-core";
import { isServableToStudents } from "@/lib/exam-prep/student-eligibility";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  field: z.string().min(1),
  subjectId: z.string().optional(),
  count: z.number().int().min(1).max(100).default(25),
  preflight: z.boolean().optional(),
  examSessionId: z.string().min(1).max(80).optional(),
  /** Today's 1/3/7 missed-question set, served by this same player. */
  dueSchedule: z.boolean().optional(),
  /** Browser IANA zone. The attempt save uses it when the account has none stored. */
  timeZone: z.string().max(80).nullish(),
  /** Sitting id the player will use. A resumed review keeps its original id. */
  sessionId: z.string().min(1).max(80).optional(),
});

function reviewQueueResponse(
  body: Record<string, unknown>,
  openQueueTotal: number,
  status = 200
) {
  const total = Math.max(0, Math.floor(openQueueTotal));
  return NextResponse.json(
    { ...body, openQueueTotal: total, availableIncorrect: total },
    { status, headers: { "X-Review-Open-Total": String(total) } }
  );
}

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

  return {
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
  };
}

export async function POST(req: Request) {
  const { requireStudyApi } = await import("@/lib/api-access");
  const premium = await requireStudyApi();
  if (!premium.ok) return premium.response;

  try {
    const body = bodySchema.parse(await req.json());
    const requestedCount = resolveQuestionBankSessionCount(body.count);
    const { enforceQuestionBankFieldAccess } = await import(
      "@/lib/edtech/question-bank-scope"
    );

    const subjectId =
      body.subjectId && body.subjectId !== MIXED_SUBJECT_ID ? body.subjectId : null;

    let examIncorrectIds: string[] | null = null;
    let trustedSessionFieldId: string | null = null;
    if (body.examSessionId && !body.dueSchedule) {
      const examSession = await getExamSession(body.examSessionId, premium.userId);
      if (!examSession) {
        return NextResponse.json({ error: "Exam session not found." }, { status: 404 });
      }
      trustedSessionFieldId = examSession.fieldId;
      if (
        isUnfinishedExamActive({
          status: examSession.status,
          updatedAt: examSession.updatedAt,
          startedAt: examSession.startedAt,
          timeLimitSec: examSession.timeLimitSec,
        })
      ) {
        return NextResponse.json(
          {
            error: "Answers stay hidden until the exam is finished.",
            code: "EXAM_REVEAL_WITHHELD",
          },
          { status: 409 }
        );
      }
      const analysis = (examSession.analysis ?? {}) as {
        prefetchedQuestionIds?: string[];
        questionSnapshots?: unknown[];
      };
      const answers = Array.isArray(examSession.answers)
        ? (examSession.answers as ExamAnswerRecord[])
        : [];
      examIncorrectIds = missedIdsForExamSession(answers, analysis.prefetchedQuestionIds);
    }

    const access = await enforceQuestionBankFieldAccess(premium.userId, body.field, {
      trustedSessionFieldId,
    });
    if (!access.ok) return access.response;
    const fieldId = access.fieldId;

    let incorrectIds: string[];
    let duePicks: import("@/lib/learning/missed-item-schedule").DueReviewPick[] = [];
    let reviewSessionId: string | null = null;
    if (body.dueSchedule) {
      const { countDueMissedReviews, planDueMissedReviews } = await import(
        "@/lib/learning/missed-item-review"
      );
      if (body.preflight) {
        const dueCount = await countDueMissedReviews({
          userId: premium.userId,
          fieldId,
        });
        return reviewQueueResponse(
          {
            field: body.field,
            fieldId,
            subjectId: subjectId ?? MIXED_SUBJECT_ID,
            mode: "review_incorrect",
            questions: [],
            bankItemIds: [],
            code: dueCount === 0 ? "NO_INCORRECT_ITEMS" : "OK",
          },
          dueCount
        );
      }
      const plan = await planDueMissedReviews({
        userId: premium.userId,
        fieldId,
      });
      duePicks = plan.picks;
      incorrectIds = plan.picks.map((pick) => pick.serveId);
      if (incorrectIds.length > 0) {
        reviewSessionId = body.sessionId?.trim() || crypto.randomUUID();
      }
    } else if (examIncorrectIds) {
      incorrectIds = examIncorrectIds;
    } else {
      incorrectIds = await loadStillIncorrectBankItemIds({
        userId: premium.userId,
        fieldId,
        subjectId,
        limit: 300,
      });
    }

    if (body.preflight || incorrectIds.length === 0) {
      return reviewQueueResponse(
        {
          field: body.field,
          fieldId,
          subjectId: subjectId ?? MIXED_SUBJECT_ID,
          mode: "review_incorrect",
          questions: [],
          bankItemIds: [],
          code: incorrectIds.length === 0 ? "NO_INCORRECT_ITEMS" : "OK",
        },
        incorrectIds.length
      );
    }

    const {
      checkStudyQuestionUsage,
      recordStudyQuestionsServed,
    } = await import("@/lib/study/usage-limits");
    const scopedToExam = Boolean(body.examSessionId);
    const serveCount = scopedToExam
      ? Math.min(incorrectIds.length, 100)
      : Math.min(requestedCount, incorrectIds.length);
    const usageCheck = await checkStudyQuestionUsage({
      userId: premium.userId,
      access: premium.access,
      requestedCount: serveCount,
      adaptive: false,
    });
    if (!usageCheck.ok) return usageCheck.response;

    const storeDueLinks = async (deliveredIds: readonly string[]) => {
      if (!reviewSessionId || duePicks.length === 0) return;
      const { deliveredSwapPicks } = await import("@/lib/learning/missed-item-schedule");
      const { rememberServedLinks } = await import("@/lib/learning/missed-item-review");
      await rememberServedLinks({
        userId: premium.userId,
        fieldId,
        sessionId: reviewSessionId,
        picks: deliveredSwapPicks(duePicks, deliveredIds),
      });
    };

    const sessionCount = scopedToExam
      ? serveCount
      : Math.min(
          resolveQuestionBankSessionCount(Math.min(requestedCount, usageCheck.allowedCount)),
          incorrectIds.length
        );

    if (scopedToExam && body.examSessionId) {
      const examSession = await getExamSession(body.examSessionId, premium.userId);
      const examAnalysis = (examSession?.analysis ?? {}) as {
        prefetchedQuestionIds?: string[];
        questionSnapshots?: unknown[];
      };
      const examAnswers = Array.isArray(examSession?.answers)
        ? (examSession!.answers as ExamAnswerRecord[])
        : [];
      const fromSnapshots = examMissReviewQuestionsFromSnapshots({
        answers: examAnswers,
        prefetchedQuestionIds: examAnalysis.prefetchedQuestionIds,
        snapshots: examAnalysis.questionSnapshots,
      });
      if (fromSnapshots.questions.length > 0) {
        const effectiveSubject = subjectId ?? MIXED_SUBJECT_ID;
        const delivered = sealStudentFacingIds(fromSnapshots.questions, fromSnapshots.bankItemIds);
        await recordStudyQuestionsServed(
          premium.userId,
          delivered.questions.length,
          "bank",
          usageCheck.plan
        );
        await storeDueLinks(fromSnapshots.bankItemIds);
        return reviewQueueResponse(
          {
            field: body.field,
            fieldId,
            subjectId: effectiveSubject,
            mode: "review_incorrect",
            questions: delivered.questions,
            bankItemIds: delivered.bankItemIds,
            reviewSessionId,
          },
          incorrectIds.length
        );
      }
    }

    const { omitItemsInActiveExams } = await import("@/lib/exam-sessions/reveal-guard");
    const pickIds = (await omitItemsInActiveExams(premium.userId, incorrectIds)).slice(0, sessionCount);
    if (pickIds.length === 0) {
      return NextResponse.json(
        {
          error: "Answers stay hidden until the exam is finished.",
          code: "EXAM_REVEAL_WITHHELD",
        },
        { status: 409 }
      );
    }
    const queueKind = reviewQueueKind(pickIds);
    if (queueKind === "mixed") {
      const { loadPublishedClinicalBank } = await import("@/lib/assessment/serve-db");
      const { publishedCatalogToBankItems } = await import("@/lib/full-exam/catalog-exam-items");
      const clinical = await loadPublishedClinicalBank(fieldId);
      const catalogItems = publishedCatalogToBankItems(clinical.catalog);
      const bankItems = await loadBankItemsByIds(
        fieldId,
        pickIds.filter((id) => !id.startsWith("ngn:"))
      );
      const byId = new Map(
        [...catalogItems, ...bankItems].map((item) => [item.id?.trim() ?? "", item] as const)
      );
      const ordered = pickIds
        .flatMap((id) => {
          const item = byId.get(id);
          return item ? [item] : [];
        })
        .filter(isServableToStudents);
      if (ordered.length === 0) {
        return reviewQueueResponse(
          {
            error: "Those missed items are no longer in the bank. Practice more, then retry.",
            code: "INCORRECT_ITEMS_UNAVAILABLE",
          },
          incorrectIds.length,
          503
        );
      }
      const effectiveSubject = subjectId ?? MIXED_SUBJECT_ID;
      const prepared = ordered.map((item, i) =>
        examQuestionToStudy(
          bankItemToSessionRaw(fieldId, body.field, item.subjectId ?? effectiveSubject, item, i),
          i,
          { shuffleOptions: true, shuffleSeed: 0x161 }
        )
      );
      const delivered = sealStudentFacingIds(
        prepared.map(toApiQuestion),
        ordered.map((item) => item.id)
      );
      await recordStudyQuestionsServed(premium.userId, delivered.questions.length, "bank", usageCheck.plan);
      await storeDueLinks(ordered.map((item) => item.id).filter((id): id is string => Boolean(id)));
      return reviewQueueResponse(
        {
          field: body.field,
          fieldId,
          subjectId: effectiveSubject,
          mode: "review_incorrect",
          questions: delivered.questions,
          bankItemIds: delivered.bankItemIds,
          reviewSessionId,
        },
        incorrectIds.length
      );
    }
    if (queueKind === "clinical") {
      const ngnKeys = pickIds.filter((id) => id.startsWith("ngn:"));
      const { loadPublishedClinicalBank } = await import("@/lib/assessment/serve-db");
      const { presentClinicalUnits } = await import("@/lib/assessment/serve");
      const bank = await loadPublishedClinicalBank(fieldId);
      const wanted = new Set(ngnKeys);
      const units = [
        ...bank.catalog.cases.filter((unit) =>
          unit.items.some((item) => wanted.has(`ngn:${item.id}:v${item.version}`))
        ),
        ...bank.catalog.standalones.filter((unit) =>
          wanted.has(`ngn:${unit.item.id}:v${unit.item.version}`)
        ),
      ].filter((unit) => {
        if (!subjectId) return true;
        return unit.subjectId === subjectId;
      });
      const presented = presentClinicalUnits(units, bank.caseReferences);
      if (units.length === 0) {
        return reviewQueueResponse(
          {
            error: "Those missed items are no longer in the bank. Practice more, then retry.",
            code: "INCORRECT_ITEMS_UNAVAILABLE",
          },
          incorrectIds.length,
          503
        );
      }
      const scored = presented.units.reduce(
        (sum, unit) => sum + (unit.kind === "case" ? unit.items.length : 1),
        0
      );
      const scoredUsage = await checkStudyQuestionUsage({
        userId: premium.userId,
        access: premium.access,
        requestedCount: scored,
        adaptive: false,
      });
      if (!scoredUsage.ok) return scoredUsage.response;
      await recordStudyQuestionsServed(premium.userId, scored, "bank", scoredUsage.plan);
      const practiceFormat = presented.units.some((unit) => unit.kind === "case") ? "case" : "ngn";
      const deliveredClinicalIds = units.flatMap((unit) =>
        "items" in unit
          ? unit.items.map((item) => `ngn:${item.id}:v${item.version}`)
          : [`ngn:${unit.item.id}:v${unit.item.version}`]
      );
      await storeDueLinks(deliveredClinicalIds);
      return reviewQueueResponse(
        {
          field: body.field,
          fieldId,
          subjectId: subjectId ?? MIXED_SUBJECT_ID,
          mode: "review_incorrect",
          questions: [],
          bankItemIds: ngnKeys.map((id) => sealCatalogQuestionKey(id)),
          reviewSessionId,
          practiceFormat,
          clinicalSession: {
            practiceFormat,
            field: body.field,
            fieldId,
            subjectId: subjectId ?? MIXED_SUBJECT_ID,
            sourcesById: bank.sourcesById,
            caseReferences: presented.caseReferences,
            units: presented.units,
          },
        },
        incorrectIds.length
      );
    }
    const items = await loadBankItemsByIds(fieldId, pickIds.filter((id) => !id.startsWith("ngn:")));
    if (items.length === 0) {
      return reviewQueueResponse(
        {
          error: "Those missed items are no longer in the bank. Practice more, then retry.",
          code: "INCORRECT_ITEMS_UNAVAILABLE",
        },
        incorrectIds.length,
        503
      );
    }

    const effectiveSubject = subjectId ?? MIXED_SUBJECT_ID;
    const prepared = items.map((item, i) =>
      examQuestionToStudy(
        bankItemToSessionRaw(fieldId, body.field, item.subjectId ?? effectiveSubject, item, i),
        i
      )
    );

    const delivered = sealStudentFacingIds(
      prepared.map(toApiQuestion),
      prepared.map((question) => question.bankItemId)
    );
    await recordStudyQuestionsServed(
      premium.userId,
      delivered.questions.length,
      "bank",
      usageCheck.plan
    );
    await storeDueLinks(
      prepared.map((question) => question.bankItemId).filter((id): id is string => Boolean(id))
    );

    return reviewQueueResponse(
      {
        field: body.field,
        fieldId,
        subjectId: effectiveSubject,
        mode: "review_incorrect",
        questions: delivered.questions,
        bankItemIds: delivered.bankItemIds,
        reviewSessionId,
      },
      incorrectIds.length
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    console.error("[review-incorrect]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not build review session." },
      { status: 500 }
    );
  }
}
