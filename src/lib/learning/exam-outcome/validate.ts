import { outcomeBoardForFieldId, type ExamOutcomeBoard } from "@/lib/learning/exam-outcome/boards";
import { daysUntilExam, isExamOutcomeCheckInDue } from "@/lib/learning/exam-outcome/eligibility";
import {
  EXAM_OUTCOME,
  EXAM_OUTCOME_NOTE_MAX,
  EXAM_OUTCOME_SOURCE,
  isExamOutcomeKind,
  type ExamOutcomeKind,
  type ExamOutcomeSource,
} from "@/lib/learning/exam-outcome/kinds";

export class ExamOutcomeRequestError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ExamOutcomeRequestError";
    this.status = status;
  }
}

export type ExamOutcomeWrite = {
  outcome: ExamOutcomeKind;
  source: ExamOutcomeSource;
  /** Sitting date. Null is an undated settings log. */
  examDate: string | null;
  newExamDate: string | null;
  notes: string | null;
  fieldId: string;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isRealIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function cleanNotes(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") {
    throw new ExamOutcomeRequestError("Notes must be text.");
  }
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  if (!cleaned) return null;
  if (cleaned.length > EXAM_OUTCOME_NOTE_MAX) {
    throw new ExamOutcomeRequestError(`Keep the note to ${EXAM_OUTCOME_NOTE_MAX} characters.`);
  }
  return cleaned;
}

function readIsoDate(value: unknown, label: string): string | null | undefined {
  if (typeof value === "undefined") return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !isRealIsoDate(value)) {
    throw new ExamOutcomeRequestError(`Enter a valid ${label}.`);
  }
  return value;
}

function readSource(value: unknown): ExamOutcomeSource {
  if (value == null || value === "") return EXAM_OUTCOME_SOURCE.settings;
  if (value === EXAM_OUTCOME_SOURCE.checkIn || value === EXAM_OUTCOME_SOURCE.settings) return value;
  throw new ExamOutcomeRequestError("Invalid request.");
}

function resolveFieldId(value: unknown, board: ExamOutcomeBoard): string {
  if (value == null || value === "") return board.fieldId;
  if (typeof value !== "string") {
    throw new ExamOutcomeRequestError("Choose your exam first.");
  }
  const requested = outcomeBoardForFieldId(value);
  if (!requested || requested.fieldId !== board.fieldId) {
    throw new ExamOutcomeRequestError("Switch to that exam before recording a result.");
  }
  return board.fieldId;
}

/**
 * Bind a write to a sitting.
 * The dashboard check-in must name the saved date, and that date must be at least one day past.
 * Settings can log without a date. A past saved date is used when they leave the date blank,
 * so the dashboard does not ask again for that sitting.
 */
export function resolveSittingDate(input: {
  source: ExamOutcomeSource;
  requestedExamDate: string | null | undefined;
  savedExamDate: string | null;
  now: Date;
}): string | null {
  if (input.source === EXAM_OUTCOME_SOURCE.checkIn) {
    const examDate =
      input.requestedExamDate === undefined ? input.savedExamDate : input.requestedExamDate;
    if (!examDate) {
      throw new ExamOutcomeRequestError("No exam date to check in on.");
    }
    if (
      input.savedExamDate &&
      input.requestedExamDate &&
      input.requestedExamDate !== input.savedExamDate
    ) {
      throw new ExamOutcomeRequestError("That date does not match your saved exam date.");
    }
    if (!isExamOutcomeCheckInDue({ now: input.now, examDate, reported: false })) {
      throw new ExamOutcomeRequestError("This check-in is not open yet.");
    }
    return examDate;
  }

  if (typeof input.requestedExamDate === "string") return input.requestedExamDate;
  if (
    input.savedExamDate &&
    isExamOutcomeCheckInDue({ now: input.now, examDate: input.savedExamDate, reported: false })
  ) {
    return input.savedExamDate;
  }
  return null;
}

export function parseExamOutcomeBody(
  body: unknown,
  ctx: { now: Date; savedExamDate: string | null; board: ExamOutcomeBoard }
): ExamOutcomeWrite {
  if (!body || typeof body !== "object") {
    throw new ExamOutcomeRequestError("Invalid request.");
  }
  const record = body as Record<string, unknown>;
  if (!isExamOutcomeKind(record.outcome)) {
    throw new ExamOutcomeRequestError("Choose how the exam went.");
  }

  const source = readSource(record.source);
  const requestedExamDate = readIsoDate(record.examDate, "exam date");
  const requestedNewDate = readIsoDate(record.newExamDate, "new exam date");
  const notes = cleanNotes(record.notes);
  const fieldId = resolveFieldId(record.fieldId, ctx.board);
  const examDate = resolveSittingDate({
    source,
    requestedExamDate,
    savedExamDate: ctx.savedExamDate,
    now: ctx.now,
  });

  if (record.outcome === EXAM_OUTCOME.SKIPPED && !examDate) {
    throw new ExamOutcomeRequestError("Nothing to dismiss.");
  }

  let newExamDate: string | null = null;
  if (record.outcome === EXAM_OUTCOME.RESCHEDULED) {
    if (!requestedNewDate) {
      throw new ExamOutcomeRequestError("Choose the new exam date.");
    }
    if (daysUntilExam(requestedNewDate, ctx.now) < 0) {
      throw new ExamOutcomeRequestError("Choose a new exam date that is today or later.");
    }
    if (examDate && requestedNewDate === examDate) {
      throw new ExamOutcomeRequestError("Choose a different exam date.");
    }
    newExamDate = requestedNewDate;
  } else if (requestedNewDate) {
    throw new ExamOutcomeRequestError("A new exam date is only for a reschedule.");
  }

  return {
    outcome: record.outcome,
    source,
    examDate,
    newExamDate,
    notes,
    fieldId,
  };
}
