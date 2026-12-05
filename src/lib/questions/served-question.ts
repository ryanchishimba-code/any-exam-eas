import type { ExamQuestion } from "@/lib/ai";
import type { RawQuestionInput } from "@/lib/questions/types";

/**
 * A question the daily-set or Today API already prepared.
 * Source fields stay on the object. Rebuilding a fresh object without them
 * drops the guideline check even when the bank stored a citation.
 */
export type ServedQuestion = ExamQuestion & {
  stem?: string;
  correctAnswers?: string[];
  bankItemId?: string;
  subjectId?: string;
};

/** Keep every field the server sent, then fill the session identity. */
export function servedQuestionToRaw(
  question: ServedQuestion,
  index: number,
  extras: { field: string; subjectId: string; bankItemId?: string }
): RawQuestionInput {
  const fromQuestion = typeof question.bankItemId === "string" ? question.bankItemId : undefined;
  const fromId = typeof question.id === "string" ? question.id : undefined;
  const bankItemId = extras.bankItemId || fromQuestion || fromId;
  return {
    ...question,
    id: index + 1,
    question: question.question || question.stem || "",
    options: question.options ?? [],
    correctAnswer: question.correctAnswer || (question.correctAnswers ?? []).join(", "),
    explanation: question.explanation ?? "",
    field: extras.field,
    subjectId: question.subjectId || extras.subjectId,
    ...(bankItemId ? { bankItemId } : {}),
    type: question.type ?? "multiple_choice",
    vignette: question.vignette,
    tags: question.tags,
  };
}
