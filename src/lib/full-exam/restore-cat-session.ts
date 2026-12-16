import {
  initCatSession,
  updateCatSession,
  type CatDifficulty,
  type CatSessionState,
  type CatUpdateOptions,
} from "@/lib/questions/cat-engine";
import { isAnswerCorrect } from "@/lib/questions/prepare";
import type { StudyQuestion } from "@/lib/questions/types";
import type { ExamAnswerRecord } from "@/lib/exam-sessions/service";
import { deserializeExamSelection } from "@/lib/full-exam/answer-serialize";

export type CatRestoreResult = {
  questions: StudyQuestion[];
  catState: CatSessionState;
  committed: number;
  index: number;
  serverCorrect: Record<number, boolean>;
};

function hasStoredSelection(selected: string | undefined): boolean {
  return Boolean(selected?.trim());
}

/**
 * Rebuild served CAT items and engine state after reload from persisted answers.
 */
export function restoreCatSessionFromAnswers(params: {
  pool: StudyQuestion[];
  records: ExamAnswerRecord[];
  bandForQuestion: (q: StudyQuestion) => CatDifficulty;
  /** Picked order, including the current item that may not be answered yet. */
  servedIds?: readonly string[] | null;
  update?: CatUpdateOptions;
}): CatRestoreResult | null {
  const { pool, records, bandForQuestion } = params;
  const poolById = new Map(pool.map((q) => [q.bankItemId ?? q.id, q]));
  const answered = [...records]
    .filter((r) => r.questionId && hasStoredSelection(r.selected))
    .sort((a, b) => a.questionIndex - b.questionIndex);
  const answeredById = new Map(
    answered.map((row) => [row.questionId!.trim(), row])
  );

  const served: StudyQuestion[] = [];
  const servedIds = (params.servedIds ?? []).map((id) => id.trim()).filter(Boolean);
  if (servedIds.length > 0) {
    for (const id of servedIds) {
      const question = poolById.get(id);
      if (!question) break;
      served.push(question);
    }
  } else {
    for (const row of answered) {
      const question = poolById.get(row.questionId!.trim());
      if (!question) break;
      served.push(question);
    }
  }
  if (served.length === 0) return null;

  let state = initCatSession();
  let committed = 0;
  const serverCorrect: Record<number, boolean> = {};

  for (let i = 0; i < served.length; i++) {
    const q = served[i]!;
    const row = answeredById.get((q.bankItemId ?? q.id).trim());
    if (!row || !hasStoredSelection(row.selected)) break;
    const selected = deserializeExamSelection(row.selected);
    const correct =
      row.correct === true
        ? true
        : row.correct === false
          ? false
          : isAnswerCorrect(q, selected);
    serverCorrect[i] = correct;
    state = updateCatSession(state, correct, bandForQuestion(q), params.update);
    committed = i + 1;
  }

  return {
    questions: served,
    catState: state,
    committed,
    index: Math.max(0, served.length - 1),
    serverCorrect,
  };
}
