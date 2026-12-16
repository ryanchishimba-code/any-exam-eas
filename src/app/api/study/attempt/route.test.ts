import { beforeEach, describe, expect, it, vi } from "vitest";
import { serializeStudySelectedAnswer } from "@/lib/learning/attempt-selection";

type ScheduleRow = {
  id: string;
  userId: string;
  fieldId: string;
  itemId: string;
  servedItemId: string | null;
  servedSessionId: string | null;
  servedAt: Date | null;
  topicKey: string | null;
  stage: number;
  nextDue: Date;
  lastSessionId: string | null;
  lastMissAt: Date | null;
  lastReviewAt: Date | null;
  clearedAt: Date | null;
};

const { rows } = vi.hoisted(() => ({
  rows: [] as ScheduleRow[],
}));

function matches(where: Record<string, unknown> | undefined, row: ScheduleRow): boolean {
  if (!where) return true;
  if (typeof where.userId === "string" && row.userId !== where.userId) return false;
  if (typeof where.id === "string" && row.id !== where.id) return false;
  const fieldId = where.fieldId as { in?: string[] } | string | undefined;
  if (typeof fieldId === "string" && row.fieldId !== fieldId) return false;
  if (fieldId && typeof fieldId === "object" && fieldId.in && !fieldId.in.includes(row.fieldId)) {
    return false;
  }
  const itemId = where.itemId as { notIn?: string[] } | string | undefined;
  if (typeof itemId === "string" && row.itemId !== itemId) return false;
  if (itemId && typeof itemId === "object" && itemId.notIn?.includes(row.itemId)) return false;
  if ("servedItemId" in where) {
    const served = where.servedItemId as { not?: null } | string | null;
    if (served && typeof served === "object" && "not" in served) {
      if (row.servedItemId == null) return false;
    } else if (row.servedItemId !== served) return false;
  }
  if (where.clearedAt === null && row.clearedAt != null) return false;
  if (typeof where.stage === "number" && row.stage !== where.stage) return false;
  if (where.nextDue instanceof Date && row.nextDue.getTime() !== where.nextDue.getTime()) return false;
  const servedAt = where.servedAt as { lt?: Date } | undefined;
  if (servedAt?.lt instanceof Date) {
    if (!row.servedAt || row.servedAt.getTime() >= servedAt.lt.getTime()) return false;
  }
  const not = where.NOT as { itemId?: string } | undefined;
  if (not?.itemId && row.itemId === not.itemId) return false;
  return true;
}

const api = {
  findFirst: async ({ where }: { where: Record<string, unknown> }) =>
    rows.find((row) => matches(where, row)) ?? null,
  updateMany: async ({
    where,
    data,
  }: {
    where: Record<string, unknown>;
    data: Partial<ScheduleRow>;
  }) => {
    let count = 0;
    for (const row of rows) {
      if (!matches(where, row)) continue;
      Object.assign(row, data);
      count += 1;
    }
    return { count };
  },
  update: async ({ where, data }: { where: { id: string }; data: Partial<ScheduleRow> }) => {
    const row = rows.find((item) => item.id === where.id);
    if (!row) throw new Error("missing row");
    Object.assign(row, data);
    return row;
  },
  createMany: async ({
    data,
    skipDuplicates,
  }: {
    data: Array<Omit<ScheduleRow, "id">>;
    skipDuplicates?: boolean;
  }) => {
    let count = 0;
    for (const item of data) {
      const exists = rows.some(
        (row) =>
          row.userId === item.userId && row.fieldId === item.fieldId && row.itemId === item.itemId
      );
      if (exists && skipDuplicates) continue;
      rows.push({ ...item, id: `row-${rows.length + 1}` });
      count += 1;
    }
    return { count };
  },
};

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (run: (tx: { missedItemReview: typeof api }) => Promise<void>) =>
      run({ missedItemReview: api }),
    missedItemReview: api,
  },
}));

vi.mock("@/lib/api-access", () => ({
  requireStudyApi: async () => ({
    ok: true,
    userId: "user-1",
    access: { hasStudyAccess: true, hasPremiumAccess: true },
  }),
}));

vi.mock("@/lib/learning/profile-service", () => ({
  recordAttemptWithMastery: async () => ({ attemptId: "att-1", alreadySaved: false }),
  getLearningProfileSnapshot: async () => ({
    readinessScore: 0,
    studyStreakDays: 0,
    lastStudiedAt: null,
    weakestConcepts: [],
    strongestConcepts: [],
    fieldReadiness: [],
  }),
}));

vi.mock("@/lib/learning/today-set-preference", () => ({
  readStoredStudyTimeZone: async () => "America/Chicago",
}));

vi.mock("@/lib/learning/invalidate-read-caches", () => ({
  invalidateStudentReadCaches: async () => undefined,
}));

vi.mock("@/lib/analytics/event-writer", () => ({
  scheduleAnalyticsWrite: () => undefined,
}));

vi.mock("@/lib/analytics/record-once", () => ({
  recordConversionOnce: async () => undefined,
}));

vi.mock("@/lib/engine/mastery/uniform-engine", () => ({
  recordUniformCellAttempt: async () => ({ ok: true }),
}));

const question = {
  id: "q1",
  sourceIndex: 0,
  type: "multiple_choice",
  stem: "What comes first?",
  options: ["Hold the dose", "Give the dose"],
  correctAnswers: ["Hold the dose"],
  explanation: "Airway first.",
  bankItemId: "sibling",
  field: "nursing",
};

function dueRow(overrides: Partial<ScheduleRow> = {}): ScheduleRow {
  return {
    id: "retired-row",
    userId: "user-1",
    fieldId: "nursing",
    itemId: "retired",
    servedItemId: "sibling",
    servedSessionId: "review-2",
    servedAt: new Date(),
    topicKey: "sepsis",
    stage: 0,
    nextDue: new Date("2026-12-01T06:00:00.000Z"),
    lastSessionId: "review-1",
    lastMissAt: new Date("2026-11-30T15:00:00.000Z"),
    lastReviewAt: null,
    clearedAt: null,
    ...overrides,
  };
}

describe("sibling answer through /api/study/attempt", () => {
  beforeEach(() => {
    rows.length = 0;
  });

  it("advances the retired row and does not open a row for the sibling", async () => {
    rows.push(dueRow());
    const { POST } = await import("./route");
    const response = await POST(
      new Request("https://example.test/api/study/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          correct: true,
          selectedAnswer: serializeStudySelectedAnswer(question, ["Hold the dose"]),
          sessionId: "review-2",
          timeZone: "America/Chicago",
        }),
      })
    );
    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemId: "retired",
      servedItemId: null,
      servedSessionId: null,
      stage: 1,
      lastSessionId: "review-2",
      clearedAt: null,
    });
    expect(rows.some((row) => row.itemId === "sibling")).toBe(false);
  });

  it("leaves the retired row in place when the answer does not count", async () => {
    const { recordMissedReviewFromAttempt } = await import("@/lib/learning/missed-item-review");
    const row = dueRow({
      nextDue: new Date("2026-12-20T06:00:00.000Z"),
      servedSessionId: "review-1",
      servedAt: new Date("2026-12-20T05:00:00.000Z"),
    });
    rows.push(row);
    await recordMissedReviewFromAttempt({
      userId: "user-1",
      fieldId: "nursing",
      itemId: "sibling",
      topicKey: "sepsis",
      correct: true,
      sessionId: "review-1",
      at: row.nextDue,
      timeZone: "America/Chicago",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemId: "retired",
      servedItemId: "sibling",
      stage: 0,
      clearedAt: null,
    });
  });

  it("resumes a held review session and saves a sibling answer on the retired row", async () => {
    rows.push(
      dueRow({
        servedSessionId: "held-sitting",
        servedAt: new Date(),
        lastSessionId: "earlier-miss",
        nextDue: new Date(Date.now() - 60_000),
      })
    );
    const { POST } = await import("./route");
    const response = await POST(
      new Request("https://example.test/api/study/attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          correct: true,
          selectedAnswer: serializeStudySelectedAnswer(question, ["Hold the dose"]),
          sessionId: "held-sitting",
          timeZone: "America/Chicago",
        }),
      })
    );
    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemId: "retired",
      stage: 1,
      lastSessionId: "held-sitting",
      servedItemId: null,
    });
  });

  it("prunes expired sibling links when a review set launches", async () => {
    const { rememberServedLinks } = await import("@/lib/learning/missed-item-review");
    const now = new Date("2026-12-16T18:00:00.000Z");
    rows.push(
      dueRow({
        id: "expired",
        itemId: "old-retired",
        servedItemId: "old-sibling",
        servedSessionId: "old-sitting",
        servedAt: new Date(now.getTime() - 25 * 60 * 60 * 1000),
      }),
      dueRow({
        id: "fresh",
        itemId: "fresh-retired",
        servedItemId: "fresh-sibling",
        servedSessionId: "fresh-sitting",
        servedAt: new Date(now.getTime() - 60 * 60 * 1000),
      })
    );
    await rememberServedLinks({
      userId: "user-1",
      fieldId: "nursing",
      sessionId: "held-sitting",
      at: now,
      picks: [],
    });
    expect(rows.find((row) => row.id === "expired")).toMatchObject({
      servedItemId: null,
      servedSessionId: null,
      servedAt: null,
      stage: 0,
    });
    expect(rows.find((row) => row.id === "fresh")).toMatchObject({
      servedItemId: "fresh-sibling",
      servedSessionId: "fresh-sitting",
    });
  });

  it("gives a later miss on the sibling its own row and leaves the retired row", async () => {
    const { recordMissedReviewFromAttempt } = await import("@/lib/learning/missed-item-review");
    rows.push(dueRow({ stage: 1, nextDue: new Date(Date.now() - 60_000) }));
    await recordMissedReviewFromAttempt({
      userId: "user-1",
      fieldId: "nursing",
      itemId: "sibling",
      topicKey: "sepsis",
      correct: false,
      sessionId: "practice-9",
      at: new Date(),
      timeZone: "America/Chicago",
    });
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.itemId === "retired")).toMatchObject({
      stage: 1,
      servedItemId: "sibling",
      servedSessionId: "review-2",
    });
    expect(rows.find((row) => row.itemId === "sibling")).toMatchObject({
      stage: 0,
      servedItemId: null,
    });
  });

  it("does not apply a correct answer on the sibling outside the review sitting", async () => {
    const { recordMissedReviewFromAttempt } = await import("@/lib/learning/missed-item-review");
    rows.push(dueRow({ nextDue: new Date(Date.now() + 86_400_000) }));
    await recordMissedReviewFromAttempt({
      userId: "user-1",
      fieldId: "nursing",
      itemId: "sibling",
      topicKey: "sepsis",
      correct: true,
      sessionId: "practice-9",
      at: new Date(),
      timeZone: "America/Chicago",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemId: "retired",
      stage: 0,
      servedItemId: "sibling",
      servedSessionId: "review-2",
    });
  });

  it("stores no link when a launch has no picks", async () => {
    const { rememberServedLinks } = await import("@/lib/learning/missed-item-review");
    rows.push(dueRow({ servedItemId: null, servedSessionId: null, servedAt: null }));
    await rememberServedLinks({
      userId: "user-1",
      fieldId: "nursing",
      sessionId: "review-2",
      picks: [],
    });
    expect(rows[0]).toMatchObject({ servedItemId: null, servedSessionId: null });
  });

  it("records a miss on the answered item when no sibling link is stored", async () => {
    const { recordMissedReviewFromAttempt } = await import("@/lib/learning/missed-item-review");
    await recordMissedReviewFromAttempt({
      userId: "user-1",
      fieldId: "nursing",
      itemId: "sibling",
      topicKey: "sepsis",
      correct: false,
      sessionId: "practice-1",
      at: new Date("2026-12-16T15:00:00.000Z"),
      timeZone: "America/Chicago",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemId: "sibling",
      servedItemId: null,
      stage: 0,
      topicKey: "sepsis",
    });
  });
});
