import type { ExamSlug } from "@/types/edtech";
import type { ExamOutcomeKind } from "@/lib/learning/exam-outcome/kinds";

export type ExamOutcomeLatest = {
  outcome: ExamOutcomeKind;
  examDate: string | null;
  newExamDate: string | null;
  notes: string | null;
};

export type ExamOutcomeStatus = {
  due: boolean;
  fieldId: string;
  examSlug: ExamSlug;
  boardLabel: string;
  examDate: string | null;
  latest: ExamOutcomeLatest | null;
};

export type ExamOutcomeCheckIn = {
  fieldId: string;
  boardLabel: string;
  examDate: string;
};
