import { getUserExamPreference } from "@/lib/edtech/exam-preference";
import { getExamTestDate, getUserEdtechMetadata, setUserExamTestDate } from "@/lib/edtech/user-metadata";
import { isExamSlug } from "@/lib/edtech/exams";
import { prisma } from "@/lib/prisma";
import type { ExamSlug } from "@/types/edtech";
import { summarizeOutcomeCounts, type ExamOutcomeBoardSummary } from "@/lib/learning/exam-outcome/aggregate";
import { outcomeBoardForExamSlug } from "@/lib/learning/exam-outcome/boards";
import { isExamOutcomeCheckInDue } from "@/lib/learning/exam-outcome/eligibility";
import { isExamOutcomeKind } from "@/lib/learning/exam-outcome/kinds";
import { isExamOutcomeSchemaGap } from "@/lib/learning/exam-outcome/schema-gap";
import {
  ExamOutcomeRequestError,
  parseExamOutcomeBody,
  type ExamOutcomeWrite,
} from "@/lib/learning/exam-outcome/validate";
import type {
  ExamOutcomeCheckIn,
  ExamOutcomeLatest,
  ExamOutcomeStatus,
} from "@/lib/learning/exam-outcome/types";

export type { ExamOutcomeCheckIn, ExamOutcomeLatest, ExamOutcomeStatus };

const reportSelect = {
  outcome: true,
  examDate: true,
  newExamDate: true,
  notes: true,
} as const;

function toLatest(row: {
  outcome: string;
  examDate: string | null;
  newExamDate: string | null;
  notes: string | null;
} | null): ExamOutcomeLatest | null {
  if (!row || !isExamOutcomeKind(row.outcome)) return null;
  return {
    outcome: row.outcome,
    examDate: row.examDate,
    newExamDate: row.newExamDate,
    notes: row.notes,
  };
}

async function currentBoard(userId: string) {
  const pref = await getUserExamPreference(userId);
  if (!pref || !isExamSlug(pref.examSlug)) return null;
  const board = outcomeBoardForExamSlug(pref.examSlug);
  if (!board) return null;
  return { board, examSlug: pref.examSlug };
}

/** Dashboard card. Null when the sitting is not due, already answered, or the table is not migrated. */
export async function loadExamOutcomeCheckIn(input: {
  userId: string;
  examSlug: ExamSlug;
  examDate: string | null;
  now?: Date;
}): Promise<ExamOutcomeCheckIn | null> {
  const board = outcomeBoardForExamSlug(input.examSlug);
  if (!board || !input.examDate) return null;
  const now = input.now ?? new Date();
  if (!isExamOutcomeCheckInDue({ now, examDate: input.examDate, reported: false })) return null;

  try {
    const existing = await prisma.examOutcomeReport.findUnique({
      where: {
        userId_fieldId_examDate: {
          userId: input.userId,
          fieldId: board.fieldId,
          examDate: input.examDate,
        },
      },
      select: { id: true },
    });
    if (existing) return null;
    return { fieldId: board.fieldId, boardLabel: board.label, examDate: input.examDate };
  } catch (error) {
    if (isExamOutcomeSchemaGap(error)) return null;
    throw error;
  }
}

export type ExamOutcomeRead =
  | { available: false }
  | { available: true; status: ExamOutcomeStatus | null };

/** Owner status for the API and settings. `available: false` means the table is not migrated. */
export async function readExamOutcomeStatus(
  userId: string,
  now = new Date()
): Promise<ExamOutcomeRead> {
  const current = await currentBoard(userId);
  if (!current) {
    return { available: true, status: null };
  }

  try {
    const meta = await getUserEdtechMetadata(userId);
    const examDate = getExamTestDate(meta, current.examSlug);
    const [sitting, latestRow] = await Promise.all([
      examDate
        ? prisma.examOutcomeReport.findUnique({
            where: {
              userId_fieldId_examDate: {
                userId,
                fieldId: current.board.fieldId,
                examDate,
              },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      prisma.examOutcomeReport.findFirst({
        where: { userId, fieldId: current.board.fieldId },
        orderBy: { updatedAt: "desc" },
        select: reportSelect,
      }),
    ]);

    return {
      available: true,
      status: {
        due: isExamOutcomeCheckInDue({ now, examDate, reported: Boolean(sitting) }),
        fieldId: current.board.fieldId,
        examSlug: current.examSlug,
        boardLabel: current.board.label,
        examDate,
        latest: toLatest(latestRow),
      },
    };
  } catch (error) {
    if (isExamOutcomeSchemaGap(error)) return { available: false };
    throw error;
  }
}

export async function loadExamOutcomeSettings(
  userId: string,
  examSlug: ExamSlug
): Promise<ExamOutcomeStatus | null> {
  const board = outcomeBoardForExamSlug(examSlug);
  if (!board) return null;
  const read = await readExamOutcomeStatus(userId);
  if (!read.available || !read.status || read.status.examSlug !== examSlug) return null;
  return read.status;
}

export async function submitExamOutcome(input: {
  userId: string;
  body: unknown;
  now?: Date;
}): Promise<ExamOutcomeWrite> {
  const current = await currentBoard(input.userId);
  if (!current) {
    throw new ExamOutcomeRequestError("Choose an exam first.");
  }
  const now = input.now ?? new Date();
  const meta = await getUserEdtechMetadata(input.userId);
  const savedExamDate = getExamTestDate(meta, current.examSlug);
  const write = parseExamOutcomeBody(input.body, {
    now,
    savedExamDate,
    board: current.board,
  });

  const data = {
    outcome: write.outcome,
    examDate: write.examDate,
    newExamDate: write.newExamDate,
    notes: write.notes,
  };

  if (write.examDate) {
    await prisma.examOutcomeReport.upsert({
      where: {
        userId_fieldId_examDate: {
          userId: input.userId,
          fieldId: write.fieldId,
          examDate: write.examDate,
        },
      },
      create: {
        userId: input.userId,
        fieldId: write.fieldId,
        ...data,
      },
      update: data,
    });
  } else {
    await prisma.examOutcomeReport.create({
      data: {
        userId: input.userId,
        fieldId: write.fieldId,
        ...data,
      },
    });
  }

  if (write.outcome === "RESCHEDULED" && write.newExamDate) {
    await setUserExamTestDate(input.userId, current.examSlug, write.newExamDate);
  }

  return write;
}

/** Admin aggregate. Null when the table is not migrated. Counts only. */
export async function loadExamOutcomeAggregate(): Promise<ExamOutcomeBoardSummary[] | null> {
  try {
    const rows = await prisma.examOutcomeReport.groupBy({
      by: ["fieldId", "outcome"],
      _count: { _all: true },
    });
    return summarizeOutcomeCounts(
      rows.map((row) => ({
        fieldId: row.fieldId,
        outcome: row.outcome,
        count: row._count._all,
      }))
    );
  } catch (error) {
    if (isExamOutcomeSchemaGap(error)) return null;
    throw error;
  }
}
