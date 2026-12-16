import { CONVERSION_EVENTS } from "@/lib/analytics/conversion-types";
import { scheduleAnalyticsWrite } from "@/lib/analytics/event-writer";
import { recordConversionOnce } from "@/lib/analytics/record-once";
import { resolveAttemptCorrect } from "@/lib/learning/attempt-selection";
import { runAdaptiveSelection } from "@/lib/core/prisma-adapter";
import { prioritizeForReview } from "@/lib/questions/adaptive";
import type { StudyQuestion } from "@/lib/questions/types";
import { buildLearningInsight } from "./insights";
import { analyzeMistake } from "./mistake-analysis";
import { recordMissedReviewForAttempt } from "./missed-item-review";
import { getLearningProfileSnapshot, recordAttemptWithMastery } from "./profile-service";
import { buildRemediationRecommendations } from "./recommendations";
import type { AttemptInput, ProcessAttemptResult } from "./types";
import { buildTopicWeakness } from "./weakness";

/**
 * Central adaptive learning orchestrator — all attempt side-effects flow here.
 * AI hooks: pass metadataJson on LearningProfile or call external LLM from insights.ts.
 */
export async function processLearningAttempt(
  input: AttemptInput
): Promise<ProcessAttemptResult> {
  const correct = resolveAttemptCorrect(
    input.question,
    input.selectedAnswer,
    input.correct
  );
  const gradedInput: AttemptInput = { ...input, correct };
  const mistake = analyzeMistake(gradedInput);
  const insight = buildLearningInsight(gradedInput, mistake);

  let attemptId: string | undefined;
  let persisted = false;
  let alreadySaved = false;
  try {
    const result = await recordAttemptWithMastery(gradedInput);
    attemptId = result.attemptId;
    persisted = true;
    alreadySaved = result.alreadySaved;
    if (!result.alreadySaved) {
      await recordMissedReviewForAttempt(gradedInput);
    }
  } catch (error) {
    console.error("[session-persist] attempt write failed", {
      userId: input.userId,
      sessionId: input.sessionId,
      questionKey: input.question.bankItemId ?? input.question.id,
      error: error instanceof Error ? error.message : error,
    });
  }

  // Uniform Skill Cell write (NCLEX / NAPLEX / USMLE / blueprint boards) — fail-safe.
  if (persisted && !alreadySaved) {
    scheduleAnalyticsWrite(async () => {
      await recordConversionOnce({
        userId: input.userId,
        eventName: CONVERSION_EVENTS.FIRST_QUESTION,
        properties: { field_id: input.fieldId },
      });
    });
    try {
      const { recordUniformCellAttempt } = await import(
        "@/lib/engine/mastery/uniform-engine"
      );
      const cellResult = await recordUniformCellAttempt(input);
      if (!cellResult.ok) {
        console.warn("[learning/engine] uniform cell write:", cellResult.error);
      }
    } catch (error) {
      console.warn("[learning/engine] uniform cell write failed", error);
    }
  }

  const profile = await getLearningProfileSnapshot(input.userId);

  const remediation = buildRemediationRecommendations({
    fieldId: input.fieldId,
    subjectId: input.question.subjectId,
    correct,
    mistakeCategory: mistake.category,
    weakConcepts: mistake.weakConcepts,
    weakest: profile.weakestConcepts.filter((c) => c.fieldId === input.fieldId),
  });

  return { attemptId, persisted, alreadySaved, insight, remediation };
}

/** Order questions for adaptive / weak-area sessions using the core engine. */
export async function adaptQuestionOrder(
  userId: string,
  fieldId: string,
  questions: StudyQuestion[],
  mode: "adaptive" | "weak_area" | "default" = "adaptive"
): Promise<StudyQuestion[]> {
  if (mode === "default") return questions;

  try {
    const { orderedQuestions } = await runAdaptiveSelection({
      userId,
      fieldId,
      questions,
      count: questions.length,
      studyMode: mode === "weak_area" ? "weak_area" : "adaptive",
    });
    if (orderedQuestions.length > 0) return orderedQuestions;
  } catch {
    /* fallback below */
  }

  const weakness = await buildTopicWeakness(userId, fieldId);
  if (mode === "weak_area") {
    return prioritizeForReview(questions, weakness).filter((_, i, arr) => {
      const weakCount = Math.ceil(arr.length * 0.7);
      return i < weakCount;
    });
  }
  return prioritizeForReview(questions, weakness);
}

export { getLearningProfileSnapshot };
